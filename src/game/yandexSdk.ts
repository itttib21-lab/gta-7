import {
  GAMEPUSH_PROJECT_ID,
  GAMEPUSH_PUBLIC_TOKEN,
  GamePushBridge,
  gamepushSdk,
} from './gamepushSdk';
import {
  GP_MP_CHANNEL_TEMPLATE,
  GP_MP_MAX_ROOM_PLAYERS,
  GP_MP_ROOM_TAG_PREFIX,
  GamePushMultiplayerTransport,
} from './gamepushMultiplayer';
import { SaveData } from './types';

export {
  GAMEPUSH_PROJECT_ID,
  GAMEPUSH_PUBLIC_TOKEN,
  GamePushBridge,
  gamepushSdk,
  GP_MP_CHANNEL_TEMPLATE,
  GP_MP_MAX_ROOM_PLAYERS,
  GP_MP_ROOM_TAG_PREFIX,
  GamePushMultiplayerTransport,
};

// Official Yandex Games SDK v2 runtime declarations (loaded via <script src="/sdk.js"></script> on Yandex Games)
export interface YandexSDKInstance {
  environment?: {
    i18n?: { lang?: string; tld?: string };
    app?: { id?: string };
    browser?: { lang?: string };
    payload?: string;
  };
  deviceInfo?: {
    type?: string;
    isDesktop?: () => boolean;
    isMobile?: () => boolean;
    isTablet?: () => boolean;
    isTV?: () => boolean;
  };
  features?: {
    LoadingAPI?: { ready?: () => void };
    GameplayAPI?: { start?: () => void; stop?: () => void };
  };
  adv?: {
    showFullscreenAdv?: (opts: {
      callbacks?: {
        onOpen?: () => void;
        onClose?: (wasShown: boolean) => void;
        onError?: (error: unknown) => void;
        onOffline?: () => void;
      };
    }) => void;
    showRewardedVideo?: (opts: {
      callbacks?: {
        onOpen?: () => void;
        onRewarded?: () => void;
        onClose?: () => void;
        onError?: (error: unknown) => void;
      };
    }) => void;
  };
  getPlayer?: (opts?: { scopes?: boolean }) => Promise<YandexPlayer>;
  getLeaderboards?: () => Promise<YandexLeaderboards>;
  feedback?: {
    canReview?: () => Promise<{ value: boolean; reason?: string }>;
    requestReview?: () => Promise<{ feedbackSent: boolean }>;
  };
  on?: (event: string, cb: () => void) => void;
  EVENTS?: {
    GAME_API_PAUSE?: string;
    GAME_API_RESUME?: string;
  };
}

export interface YandexPlayer {
  getMode?: () => string;
  getName?: () => string;
  getUniqueID?: () => string;
  setData?: (data: Record<string, unknown>, flush?: boolean) => Promise<void>;
  getData?: (keys?: string[]) => Promise<Record<string, unknown>>;
}

export interface YandexLeaderboards {
  setLeaderboardScore?: (name: string, score: number, extraData?: string) => Promise<void>;
}

declare global {
  interface Window {
    YaGames?: {
      init: () => Promise<YandexSDKInstance>;
    };
  }
}

export interface YandexPlatformHooks {
  onPauseRequired: () => void;
  onResumeAllowed: () => void;
  onLanguageChanged?: (lang: string) => void;
  onLatePlatformReady?: () => void;
}

const LEADERBOARD_NAME = 'santavera_score';
const CLOUD_DATA_KEY = 'vera_noir_save_v1';

function scoreSaveData(data: SaveData | null): number {
  if (!data) return -1;
  const missions = Array.isArray(data.completedMissions) ? data.completedMissions.length : 0;
  const side = Array.isArray(data.completedSideMissions) ? data.completedSideMissions.length : 0;
  return missions * 100 + side * 50 + (data.cash ?? 0) * 0.001;
}

/**
 * Full Yandex Games SDK v2 + GamePush SDK + GamePush Multiplayer bridge with zero-crash fallback.
 * Supports three runtime modes cleanly without double-init conflicts:
 *  1. GamePush-managed Yandex Games (`gp.platform.type === 'YANDEX'`): GamePush proxies YaGames + provides Multiplayer.
 *  2. Hybrid Yandex Games + GamePush (`window.YaGames` + GamePush loader with `platform.type !== 'YANDEX'`):
 *     direct `ysdk` handles Yandex moderation APIs (LoadingAPI, GameplayAPI, ads, cloud, leaderboards)
 *     while GamePush stays active for GamePush Multiplayer (`gp.channels` + `gp.multiplayer`), achievements & sync.
 *  3. Pure GamePush / standalone fallback (GamePush Sandbox, VK, CrazyGames, local dev, offline HTML).
 */
export class YandexGamesBridge {
  private ysdk: YandexSDKInstance | null = null;
  private player: YandexPlayer | null = null;
  private leaderboards: YandexLeaderboards | null = null;
  private hooks: YandexPlatformHooks | null = null;

  private initialized = false;
  private readySignaled = false;
  private gameplayActive = false;
  private adOpen = false;
  private useDirectYandexSdk = false;
  private lastFullscreenAdMs = 0;
  private lastCloudSaveMs = 0;
  private lastLeaderboardScore = -1;
  private reviewRequestedThisSession = false;

  public lang = 'ru';
  public isYandexPlatform = false;
  public isGamePushPlatform = false;
  public hasGamePushBootstrap = false;
  public isMobileOrTablet = false;

  public isUsingDirectYandexSdk(): boolean {
    return this.useDirectYandexSdk;
  }

  public isHybridYandexGamePush(): boolean {
    return this.useDirectYandexSdk && (this.isGamePushPlatform || gamepushSdk.isReady);
  }

  public async init(hooks: YandexPlatformHooks): Promise<void> {
    this.hooks = hooks;
    if (this.initialized) return;
    this.initialized = true;

    // Baseline touch/mobile detection even before SDK resolves
    if (typeof window !== 'undefined') {
      const coarse =
        typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches;
      const touchCapable = 'ontouchstart' in window || (navigator?.maxTouchPoints ?? 0) > 0;
      const smallScreen = window.innerWidth <= 1024 && touchCapable;
      this.isMobileOrTablet = Boolean(coarse || smallScreen);
    }

    const hasDirectYaGames =
      typeof window !== 'undefined' && typeof window.YaGames?.init === 'function';

    // 1. Initialize GamePush SDK when its loader is embedded (powers GamePush SDK + GamePush Multiplayer)
    this.hasGamePushBootstrap =
      typeof window !== 'undefined' &&
      (Boolean(window.__gpInstance) || Boolean(window.GP_PROJECT_ID) || typeof window.onGPInit === 'function');
    if (this.hasGamePushBootstrap) {
      const gpOk = await gamepushSdk.init(
        {
          onPauseRequired: () => {
            this.setGameplayActive(false);
            this.hooks?.onPauseRequired();
          },
          onResumeAllowed: () => {
            if (!this.isAdShowing()) {
              this.hooks?.onResumeAllowed();
            }
          },
          onLanguageChanged: (nextLang) => {
            this.lang = nextLang;
            this.hooks?.onLanguageChanged?.(nextLang);
          },
          onLateReady: () => {
            this.applyGamePushMeta();
            this.hooks?.onLatePlatformReady?.();
          },
        },
        2800
      );
      if (gpOk) {
        this.applyGamePushMeta();
        // If GamePush is bound to Yandex Games (or we're not running inside Yandex /sdk.js),
        // GamePush owns platform APIs completely — avoid calling window.YaGames.init() a second time.
        if (gamepushSdk.platformType === 'YANDEX' || !hasDirectYaGames) {
          return;
        }
        // Otherwise we are inside Yandex Games with /sdk.js while GamePush runs alongside for
        // GamePush Multiplayer & achievements: fall through to initialize direct YaGames as well.
      }
    }

    // 2. Direct Yandex Games SDK v2 initialization (standalone OR hybrid alongside GamePush Multiplayer)
    if (!hasDirectYaGames || !window.YaGames) {
      return;
    }

    try {
      const sdk = await window.YaGames.init();
      this.ysdk = sdk;
      this.isYandexPlatform = true;
      this.useDirectYandexSdk = true;

      // Detect language from Yandex Games environment
      const envLang = sdk.environment?.i18n?.lang || sdk.environment?.browser?.lang || 'ru';
      this.lang = envLang.toLowerCase().slice(0, 2);
      if (typeof document !== 'undefined' && document.documentElement) {
        document.documentElement.lang = this.lang;
      }

      // Accurate device detection from SDK
      if (sdk.deviceInfo) {
        const mob = sdk.deviceInfo.isMobile?.() ?? false;
        const tab = sdk.deviceInfo.isTablet?.() ?? false;
        if (mob || tab) this.isMobileOrTablet = true;
      }

      // Mandatory Yandex Games pause/resume platform events (minimizing, overlays, account switches)
      if (typeof sdk.on === 'function') {
        const pauseEv = sdk.EVENTS?.GAME_API_PAUSE ?? 'game_api_pause';
        const resumeEv = sdk.EVENTS?.GAME_API_RESUME ?? 'game_api_resume';
        sdk.on(pauseEv, () => {
          this.setGameplayActive(false);
          this.hooks?.onPauseRequired();
        });
        sdk.on(resumeEv, () => {
          if (!this.isAdShowing()) {
            this.hooks?.onResumeAllowed();
          }
        });
      }

      // Fetch player silently (scopes: false -> NEVER forces login popup on launch!)
      if (typeof sdk.getPlayer === 'function') {
        try {
          this.player = await sdk.getPlayer({ scopes: false });
        } catch {
          this.player = null;
        }
      }

      // Optional Leaderboards client
      if (typeof sdk.getLeaderboards === 'function') {
        try {
          this.leaderboards = await sdk.getLeaderboards();
        } catch {
          this.leaderboards = null;
        }
      }
    } catch {
      this.ysdk = null;
      this.useDirectYandexSdk = false;
      if (gamepushSdk.platformType !== 'YANDEX') {
        this.isYandexPlatform = false;
      }
    }
  }

  private applyGamePushMeta(): void {
    this.isGamePushPlatform = true;
    // In hybrid mode where direct Yandex SDK already resolved environment lang, keep Yandex lang as primary
    if (!this.useDirectYandexSdk && gamepushSdk.lang) {
      this.lang = gamepushSdk.lang;
    }
    if (gamepushSdk.isMobile) this.isMobileOrTablet = true;
    if (gamepushSdk.platformType === 'YANDEX') {
      this.isYandexPlatform = true;
    }
    if (typeof document !== 'undefined' && document.documentElement) {
      document.documentElement.lang = this.lang;
    }
  }

  public isAdShowing(): boolean {
    return this.adOpen || gamepushSdk.isAdShowing();
  }

  /** Must be called ONCE right when the game has loaded and is interactive. */
  public signalGameReady(): void {
    if (this.readySignaled) return;
    this.readySignaled = true;
    if (this.useDirectYandexSdk) {
      try {
        this.ysdk?.features?.LoadingAPI?.ready?.();
      } catch {
        // ignore outside platform
      }
      if ((this.isGamePushPlatform || gamepushSdk.isReady) && gamepushSdk.platformType !== 'YANDEX') {
        gamepushSdk.signalGameReady();
      }
      return;
    }
    if (this.isGamePushPlatform || gamepushSdk.isReady) {
      gamepushSdk.signalGameReady();
      return;
    }
    try {
      this.ysdk?.features?.LoadingAPI?.ready?.();
    } catch {
      // ignore outside platform
    }
  }

  /** Tracks active gameplay strictly for GamePush / Yandex Games GameplayAPI moderation checks. */
  public setGameplayActive(active: boolean): void {
    if (this.isAdShowing() && active) return;
    if (this.gameplayActive === active) return;
    this.gameplayActive = active;
    if (this.useDirectYandexSdk) {
      try {
        if (active) {
          this.ysdk?.features?.GameplayAPI?.start?.();
        } else {
          this.ysdk?.features?.GameplayAPI?.stop?.();
        }
      } catch {
        // ignore outside platform
      }
      if ((this.isGamePushPlatform || gamepushSdk.isReady) && gamepushSdk.platformType !== 'YANDEX') {
        gamepushSdk.setGameplayActive(active);
      }
      return;
    }
    if (this.isGamePushPlatform || gamepushSdk.isReady) {
      gamepushSdk.setGameplayActive(active);
      return;
    }
    try {
      if (active) {
        this.ysdk?.features?.GameplayAPI?.start?.();
      } else {
        this.ysdk?.features?.GameplayAPI?.stop?.();
      }
    } catch {
      // ignore outside platform
    }
  }

  /**
   * Shows a polite Fullscreen Interstitial Ad at natural breaks (mission complete / respawn),
   * respecting a minimum 95-second cooldown and strictly muting/pausing audio & physics during display.
   */
  public showFullscreenAd(onComplete?: () => void, minCooldownMs = 95000): void {
    if (!this.useDirectYandexSdk && (this.isGamePushPlatform || gamepushSdk.isReady)) {
      gamepushSdk.showFullscreenAd(onComplete, minCooldownMs);
      return;
    }
    const now = Date.now();
    if (!this.ysdk?.adv?.showFullscreenAdv || this.adOpen || now - this.lastFullscreenAdMs < minCooldownMs) {
      onComplete?.();
      return;
    }
    this.lastFullscreenAdMs = now;
    let finished = false;
    const finish = () => {
      if (finished) return;
      finished = true;
      this.adOpen = false;
      this.hooks?.onResumeAllowed();
      onComplete?.();
    };
    try {
      this.ysdk.adv.showFullscreenAdv({
        callbacks: {
          onOpen: () => {
            this.adOpen = true;
            this.setGameplayActive(false);
            this.hooks?.onPauseRequired();
          },
          onClose: () => finish(),
          onError: () => finish(),
          onOffline: () => finish(),
        },
      });
    } catch {
      finish();
    }
  }

  /**
   * Shows a Rewarded Video Ad and grants reward STRICTLY on successful view.
   * Outside ad platforms (local dev/offline), grants the bonus gracefully so players can test it.
   */
  public showRewardedAd(onRewarded: () => void, onDone?: (rewarded: boolean) => void): void {
    if (this.isAdShowing()) return;
    if (!this.useDirectYandexSdk && (this.isGamePushPlatform || gamepushSdk.isReady)) {
      if (gamepushSdk.showRewardedAd(onRewarded, onDone)) {
        return;
      }
    }
    if (!this.ysdk?.adv?.showRewardedVideo) {
      // Standalone / preview fallback so the bonus button still works cleanly locally
      onRewarded();
      onDone?.(true);
      return;
    }
    let rewarded = false;
    let finished = false;
    const finish = () => {
      if (finished) return;
      finished = true;
      this.adOpen = false;
      this.hooks?.onResumeAllowed();
      onDone?.(rewarded);
    };
    try {
      this.ysdk.adv.showRewardedVideo({
        callbacks: {
          onOpen: () => {
            this.adOpen = true;
            this.setGameplayActive(false);
            this.hooks?.onPauseRequired();
          },
          onRewarded: () => {
            rewarded = true;
            onRewarded();
          },
          onClose: () => finish(),
          onError: () => finish(),
        },
      });
    } catch {
      finish();
    }
  }

  private async loadDirectYandexCloudSave(): Promise<SaveData | null> {
    if (!this.player?.getData) return null;
    try {
      const res = await this.player.getData([CLOUD_DATA_KEY]);
      const raw = res?.[CLOUD_DATA_KEY];
      if (!raw) return null;
      if (typeof raw === 'string') {
        return JSON.parse(raw) as SaveData;
      }
      if (typeof raw === 'object') {
        return raw as SaveData;
      }
    } catch {
      // ignore cloud read failures
    }
    return null;
  }

  public async loadCloudSave(): Promise<SaveData | null> {
    if (this.useDirectYandexSdk) {
      const yaSave = await this.loadDirectYandexCloudSave();
      const gpSave =
        this.isGamePushPlatform || gamepushSdk.isReady ? await gamepushSdk.loadCloudSave() : null;
      return scoreSaveData(gpSave) > scoreSaveData(yaSave) ? gpSave : yaSave;
    }
    if (this.isGamePushPlatform || gamepushSdk.isReady) {
      return gamepushSdk.loadCloudSave();
    }
    return this.loadDirectYandexCloudSave();
  }

  public saveCloudSave(data: SaveData, force = false): void {
    const canGp = this.isGamePushPlatform || gamepushSdk.isReady;
    if (!this.useDirectYandexSdk && canGp) {
      gamepushSdk.saveCloudSave(data, force);
      return;
    }
    if (canGp) {
      gamepushSdk.saveCloudSave(data, force);
    }
    if (!this.player?.setData) return;
    const now = Date.now();
    if (!force && now - this.lastCloudSaveMs < 6000) return;
    this.lastCloudSaveMs = now;
    try {
      void this.player.setData({ [CLOUD_DATA_KEY]: JSON.stringify(data) }, force).catch(() => {});
    } catch {
      // ignore cloud write failures
    }
  }

  public submitLeaderboardScore(score: number): void {
    const canGp = this.isGamePushPlatform || gamepushSdk.isReady;
    if (!this.useDirectYandexSdk && canGp) {
      gamepushSdk.submitScore(score);
      return;
    }
    if (canGp) {
      gamepushSdk.submitScore(score);
    }
    const clean = Math.max(0, Math.floor(score));
    if (!this.leaderboards?.setLeaderboardScore || clean <= this.lastLeaderboardScore) return;
    this.lastLeaderboardScore = clean;
    try {
      void this.leaderboards.setLeaderboardScore(LEADERBOARD_NAME, clean).catch(() => {});
    } catch {
      // ignore when leaderboard isn't configured or guest is unauthenticated
    }
  }

  public unlockAchievement(tag: string): void {
    if (this.isGamePushPlatform || gamepushSdk.isReady) {
      gamepushSdk.unlockAchievement(tag);
    }
  }

  public syncLanguage(lang: 'ru' | 'en'): void {
    this.lang = lang;
    if (this.isGamePushPlatform || gamepushSdk.isReady) {
      gamepushSdk.syncLanguage(lang);
    }
  }

  public getPlayerName(): string | null {
    try {
      const yaName = this.player?.getName?.();
      if (yaName && typeof yaName === 'string' && yaName.trim()) {
        return yaName.trim().slice(0, 18);
      }
    } catch {
      // ignore
    }
    try {
      const gpName = gamepushSdk.getPlayerName();
      if (gpName && gpName.trim()) {
        return gpName.trim().slice(0, 18);
      }
    } catch {
      // ignore
    }
    return null;
  }

  /** Extracts optional multiplayer invite room code from Yandex Games `environment.payload` or URL `?payload=room=CODE`. */
  public getInviteRoomFromPayload(): string | null {
    try {
      const candidates: (string | null | undefined)[] = [this.ysdk?.environment?.payload];
      const gpInst = gamepushSdk.getRawSdk() as
        | { platform?: { getNativeSDK?: () => YandexSDKInstance | undefined } }
        | null;
      const nativeYa = gpInst?.platform?.getNativeSDK?.();
      if (nativeYa?.environment?.payload) {
        candidates.push(nativeYa.environment.payload);
      }
      if (typeof window !== 'undefined' && window.location?.search) {
        const params = new URLSearchParams(window.location.search);
        candidates.push(params.get('payload'));
      }
      for (const payload of candidates) {
        if (!payload || typeof payload !== 'string') continue;
        const m = payload.match(/room=([A-Za-z0-9_-]{2,16})/i);
        if (m && m[1]) return m[1].toUpperCase();
      }
    } catch {
      // ignore
    }
    return null;
  }

  public async purchaseYandexProduct(productId: string): Promise<boolean> {
    try {
      const ysdkAny = this.ysdk as unknown as {
        getPayments?: (opts?: { signed?: boolean }) => Promise<{
          purchase: (opts: { id: string }) => Promise<{ productID: string; purchaseToken?: string }>;
          consumePurchase?: (token: string) => Promise<void>;
        }>;
      } | null;
      if (ysdkAny?.getPayments) {
        const payments = await ysdkAny.getPayments({ signed: false });
        const purchase = await payments.purchase({ id: productId });
        if (purchase?.purchaseToken && payments.consumePurchase) {
          await payments.consumePurchase(purchase.purchaseToken);
        }
        return true;
      }
    } catch {
      return false;
    }
    return false;
  }

  public async maybeRequestReview(): Promise<void> {
    if (!this.useDirectYandexSdk && (this.isGamePushPlatform || gamepushSdk.isReady)) {
      await gamepushSdk.maybeRequestReview();
      return;
    }
    if (this.reviewRequestedThisSession || !this.ysdk?.feedback?.canReview) return;
    this.reviewRequestedThisSession = true;
    try {
      const check = await this.ysdk.feedback.canReview();
      if (check?.value && this.ysdk.feedback.requestReview) {
        await this.ysdk.feedback.requestReview();
      }
    } catch {
      // ignore review prompt rejections
    }
  }
}

export const yandexSdk = new YandexGamesBridge();
