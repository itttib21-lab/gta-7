import { gamepushSdk } from './gamepushSdk';
import { SaveData } from './types';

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

/**
 * Full Yandex Games SDK v2 bridge with zero-crash standalone fallback.
 * Handles: LoadingAPI.ready(), GameplayAPI.start/stop(), Fullscreen & Rewarded Ads,
 * Cloud Saves (without forced login popup), Leaderboards, Review Prompt,
 * Device Detection & mandatory system/tab audio pause compliance.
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
  private lastFullscreenAdMs = 0;
  private lastCloudSaveMs = 0;
  private lastLeaderboardScore = -1;
  private reviewRequestedThisSession = false;

  public lang = 'ru';
  public isYandexPlatform = false;
  public isGamePushPlatform = false;
  public isMobileOrTablet = false;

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

    // 1. Primary multi-platform SDK: GamePush (supports Yandex Games, VK, OK, CrazyGames, Poki, Telegram, etc.)
    const hasGpBootstrap =
      typeof window !== 'undefined' &&
      (Boolean(window.__gpInstance) || Boolean(window.GP_PROJECT_ID) || typeof window.onGPInit === 'function');
    if (hasGpBootstrap) {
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
        return;
      }
    }

    // 2. Direct Yandex Games SDK v2 fallback (used in standalone Yandex-only builds without GamePush)
    if (typeof window === 'undefined' || !window.YaGames || typeof window.YaGames.init !== 'function') {
      return;
    }

    try {
      const sdk = await window.YaGames.init();
      this.ysdk = sdk;
      this.isYandexPlatform = true;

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
          if (!this.adOpen) {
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
      this.isYandexPlatform = false;
    }
  }

  private applyGamePushMeta(): void {
    this.isGamePushPlatform = true;
    this.lang = gamepushSdk.lang || this.lang;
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
    if (this.isGamePushPlatform || gamepushSdk.isReady) {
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
    if (this.isGamePushPlatform || gamepushSdk.isReady) {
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

  public async loadCloudSave(): Promise<SaveData | null> {
    if (this.isGamePushPlatform || gamepushSdk.isReady) {
      return gamepushSdk.loadCloudSave();
    }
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

  public saveCloudSave(data: SaveData, force = false): void {
    if (this.isGamePushPlatform || gamepushSdk.isReady) {
      gamepushSdk.saveCloudSave(data, force);
      return;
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
    if (this.isGamePushPlatform || gamepushSdk.isReady) {
      gamepushSdk.submitScore(score);
      return;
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

  public async maybeRequestReview(): Promise<void> {
    if (this.isGamePushPlatform || gamepushSdk.isReady) {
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
