import { SaveData } from './types';

export const GAMEPUSH_PROJECT_ID = '34135';
export const GAMEPUSH_PUBLIC_TOKEN = 'j5LGw1rKAxRzlb8jBJCmshyTbjdxRpNr';

// Official GamePush HTML5/JS SDK runtime declarations (https://docs.gamepush.com/)
export interface GamePushPlayer {
  ready: Promise<void>;
  id?: number | string;
  name?: string;
  score?: number;
  location?: string;
  get?: (key: string) => unknown;
  set?: (key: string, value: unknown) => void;
  add?: (key: string, value: number) => void;
  has?: (key: string) => boolean;
  sync?: (options?: { override?: boolean }) => Promise<void>;
  load?: () => Promise<void>;
}

export interface GamePushAds {
  isAdblockEnabled?: boolean;
  isFullscreenAvailable?: boolean;
  isRewardedAvailable?: boolean;
  isPreloaderAvailable?: boolean;
  isStickyAvailable?: boolean;
  isFullscreenPlaying?: boolean;
  isRewardedPlaying?: boolean;
  showPreloader?: () => Promise<boolean>;
  showFullscreen?: (opts?: { showCountdownOverlay?: boolean }) => Promise<boolean>;
  showRewardedVideo?: (opts?: { showFailedOverlay?: boolean }) => Promise<boolean>;
  showSticky?: () => void;
  closeSticky?: () => void;
  on?: (event: string, cb: (...args: unknown[]) => void) => void;
}

export interface GamePushPlatform {
  type?: string; // 'YANDEX' | 'VK' | 'OK' | 'CRAZY_GAMES' | 'POKI' | 'TELEGRAM' | 'NONE' | ...
  hasIntegratedAuth?: boolean;
  isExternalLinksAllowed?: boolean;
}

export interface GamePushAchievements {
  unlock?: (opts: { id?: number; tag?: string }) => Promise<unknown>;
  has?: (tagOrId: string | number) => boolean;
  open?: () => Promise<void>;
}

export interface GamePushApp {
  canRequestReview?: boolean;
  requestReview?: () => Promise<{ rating?: number; error?: string }>;
}

export interface GamePushAnalytics {
  hit?: (url: string) => void;
  goal?: (event: string, value?: string | number) => void;
}

// Official GamePush Channels API (https://docs.gamepush.com/docs/channels/)
export interface GamePushChannelInfo {
  id: number;
  name?: string;
  description?: string;
  location?: string;
  tags?: string[];
  capacity?: number;
  membersCount?: number;
  private?: boolean;
  visible?: boolean;
  hasPassword?: boolean;
  isJoined?: boolean;
  ownerId?: number;
}

export interface GamePushChannelsAPI {
  isMainChatEnabled?: boolean;
  mainChatId?: number;
  fetchChannel?: (query: { channelId?: number; id?: number }) => Promise<GamePushChannelInfo | { channel?: GamePushChannelInfo }>;
  fetchChannels?: (filter?: {
    ids?: number[];
    tags?: string[];
    search?: string;
    location?: string;
    onlyJoined?: boolean;
    onlyOwned?: boolean;
    limit?: number;
    offset?: number;
  }) => Promise<{ items?: GamePushChannelInfo[]; canLoadMore?: boolean } | GamePushChannelInfo[]>;
  createChannel?: (opts: {
    template?: string | number;
    tags?: string[];
    capacity?: number;
    name?: string;
    description?: string;
    private?: boolean;
    visible?: boolean;
    password?: string;
  }) => Promise<GamePushChannelInfo | { channel?: GamePushChannelInfo }>;
  join?: (opts: { channelId: number; password?: string }) => Promise<unknown>;
  leave?: (opts: { channelId: number }) => Promise<unknown>;
  on?: (event: string, cb: (...args: unknown[]) => void) => void;
  off?: (event: string, cb: (...args: unknown[]) => void) => void;
}

// Official GamePush Multiplayer API (https://docs.gamepush.com/docs/multiplayer/)
export interface GamePushMultiplayerMessage {
  eventName: string;
  senderId: number | string;
  data: unknown;
  timestamp?: number;
}

export interface GamePushMultiplayerAPI {
  isConnected?: boolean;
  isHost?: boolean;
  connectedPlayers?: Array<{ id?: number | string; playerId?: number | string; name?: string; ping?: number }>;
  networkStats?: { ping?: number; rtt?: number; latency?: number };
  connect?: (opts: { channelId: number }) => Promise<unknown>;
  disconnect?: (opts?: { channelId?: number }) => Promise<unknown>;
  setMode?: (mode: 'smooth' | 'fast') => void;
  sendMessage?: (
    eventName: string,
    data: unknown,
    targetOrOpts?: 'all' | number | string | { target?: 'all' | number | string; echo?: boolean }
  ) => void;
  onMessage?: (cb: (msg: GamePushMultiplayerMessage) => void) => void;
  offMessage?: (cb: (msg: GamePushMultiplayerMessage) => void) => void;
  on?: (event: string, cb: (...args: unknown[]) => void) => void;
  off?: (event: string, cb: (...args: unknown[]) => void) => void;
}

export interface GamePushSDK {
  language?: string;
  isMobile?: boolean;
  isPaused?: boolean;
  platform?: GamePushPlatform;
  player: GamePushPlayer;
  ads: GamePushAds;
  channels?: GamePushChannelsAPI;
  multiplayer?: GamePushMultiplayerAPI;
  achievements?: GamePushAchievements;
  app?: GamePushApp;
  analytics?: GamePushAnalytics;
  changeLanguage?: (lang: string) => Promise<void> | void;
  gameStart?: () => void;
  gameplayStart?: () => void;
  gameplayStop?: () => void;
  pause?: () => void;
  resume?: () => void;
  on?: (event: string, cb: (...args: unknown[]) => void) => void;
}

declare global {
  interface Window {
    onGPInit?: (gp: GamePushSDK) => void;
    __gpInstance?: GamePushSDK;
    __gpInitListeners?: Array<(gp: GamePushSDK) => void>;
    GP_PROJECT_ID?: string;
    GP_PUBLIC_TOKEN?: string;
  }
}

export interface GamePushHooks {
  onPauseRequired: () => void;
  onResumeAllowed: () => void;
  onLanguageChanged?: (lang: string) => void;
  onLateReady?: () => void;
}

const GP_SAVE_FIELD = 'save';
const GP_SCORE_FIELD = 'score';

/**
 * Typed GamePush SDK runtime wrapper.
 * Supports early/late async CDN initialization, cloud saves, fullscreen & rewarded ads,
 * lifecycle hooks (gameStart, gameplayStart/Stop, pause/resume), language sync,
 * review requests & achievements with zero-crash local fallback.
 */
export class GamePushBridge {
  private gp: GamePushSDK | null = null;
  private hooks: GamePushHooks | null = null;
  private initStarted = false;
  private attached = false;
  private readySignaled = false;
  private gameplayActive = false;
  private adOpen = false;
  private lastFullscreenAdMs = 0;
  private lastCloudSaveMs = 0;
  private lastScore = -1;
  private reviewRequested = false;
  private readyWaiters: Array<(sdk: GamePushSDK) => void> = [];

  public isReady = false;
  public lang = 'ru';
  public isMobile = false;
  public platformType = 'NONE';

  public async init(hooks: GamePushHooks, waitTimeoutMs = 3500): Promise<boolean> {
    this.hooks = hooks;
    if (this.attached && this.gp) return true;
    if (typeof window === 'undefined') return false;

    if (window.__gpInstance) {
      await this.attach(window.__gpInstance);
      return true;
    }

    if (this.initStarted) return this.isReady;
    this.initStarted = true;

    return new Promise<boolean>((resolve) => {
      let settled = false;
      const done = (ok: boolean) => {
        if (settled) return;
        settled = true;
        resolve(ok);
      };

      const onGpArrived = async (gp: GamePushSDK) => {
        const wasLate = settled;
        await this.attach(gp);
        done(true);
        if (wasLate) {
          this.hooks?.onLateReady?.();
        }
      };

      // Subscribe to the bootstrap listener array prepared in index.html
      if (!Array.isArray(window.__gpInitListeners)) {
        window.__gpInitListeners = [];
      }
      window.__gpInitListeners.push((gp) => {
        void onGpArrived(gp);
      });

      // Also wrap window.onGPInit directly in case index.html hasn't set up the queue
      const prevHandler = window.onGPInit;
      window.onGPInit = (gp: GamePushSDK) => {
        window.__gpInstance = gp;
        try {
          prevHandler?.(gp);
        } catch {
          // ignore
        }
        if (!this.attached) {
          void onGpArrived(gp);
        }
      };

      // Never stall game boot if offline, sandboxed, or blocked by AdBlock
      window.setTimeout(() => done(false), waitTimeoutMs);
    });
  }

  private async attach(gp: GamePushSDK): Promise<void> {
    if (this.attached) return;
    this.attached = true;
    this.gp = gp;

    try {
      if (gp.player?.ready) {
        await gp.player.ready;
      }
    } catch {
      // Continue safely even if cloud sync failed on first connect
    }

    this.isReady = true;
    this.isMobile = Boolean(gp.isMobile);
    this.platformType = String(gp.platform?.type || 'NONE').toUpperCase();
    if (gp.language) {
      this.lang = gp.language.toLowerCase().slice(0, 2);
    }

    if (this.readyWaiters.length > 0) {
      const waiters = this.readyWaiters.splice(0, this.readyWaiters.length);
      for (const fn of waiters) {
        try {
          fn(gp);
        } catch {
          // ignore
        }
      }
    }

    // Bind mandatory pause/resume & ad lifecycle listeners
    gp.on?.('pause', () => {
      this.setGameplayActive(false);
      this.hooks?.onPauseRequired();
    });
    gp.on?.('resume', () => {
      if (!this.adOpen) {
        this.hooks?.onResumeAllowed();
      }
    });
    gp.on?.('change:language', (nextLang: unknown) => {
      if (typeof nextLang === 'string' && nextLang) {
        this.lang = nextLang.toLowerCase().slice(0, 2);
        this.hooks?.onLanguageChanged?.(this.lang);
      }
    });

    gp.ads?.on?.('start', () => {
      this.adOpen = true;
      this.setGameplayActive(false);
      this.hooks?.onPauseRequired();
    });
    gp.ads?.on?.('close', () => {
      this.adOpen = false;
      this.hooks?.onResumeAllowed();
    });

    // If game already requested ready/gameplay before CDN arrived, replay now!
    if (this.readySignaled) {
      try {
        gp.gameStart?.();
      } catch {
        // ignore
      }
    }
    if (this.gameplayActive && !this.adOpen) {
      try {
        gp.gameplayStart?.();
      } catch {
        // ignore
      }
    }
  }

  public isAdShowing(): boolean {
    return this.adOpen || Boolean(this.gp?.ads?.isFullscreenPlaying || this.gp?.ads?.isRewardedPlaying);
  }

  public signalGameReady(): void {
    this.readySignaled = true;
    if (!this.gp) return;
    try {
      this.gp.gameStart?.();
    } catch {
      // ignore
    }
  }

  public setGameplayActive(active: boolean): void {
    if (this.adOpen && active) return;
    if (this.gameplayActive === active) return;
    this.gameplayActive = active;
    if (!this.gp) return;
    try {
      if (active) {
        this.gp.gameplayStart?.();
      } else {
        this.gp.gameplayStop?.();
      }
    } catch {
      // ignore
    }
  }

  public showFullscreenAd(onComplete?: () => void, minCooldownMs = 95000): void {
    const now = Date.now();
    if (!this.gp?.ads?.showFullscreen || this.adOpen || now - this.lastFullscreenAdMs < minCooldownMs) {
      onComplete?.();
      return;
    }
    if (this.gp.ads.isFullscreenAvailable === false) {
      onComplete?.();
      return;
    }
    this.lastFullscreenAdMs = now;
    this.adOpen = true;
    this.setGameplayActive(false);
    this.hooks?.onPauseRequired();

    let finished = false;
    const finish = () => {
      if (finished) return;
      finished = true;
      this.adOpen = false;
      this.hooks?.onResumeAllowed();
      onComplete?.();
    };

    try {
      Promise.resolve(this.gp.ads.showFullscreen())
        .then(() => finish())
        .catch(() => finish());
    } catch {
      finish();
    }
  }

  public showRewardedAd(onRewarded: () => void, onDone?: (rewarded: boolean) => void): boolean {
    if (!this.gp?.ads?.showRewardedVideo) return false;
    if (this.adOpen) return true;

    this.adOpen = true;
    this.setGameplayActive(false);
    this.hooks?.onPauseRequired();

    let rewarded = false;
    let finished = false;
    const finish = (ok: boolean) => {
      if (finished) return;
      finished = true;
      if (ok && !rewarded) {
        rewarded = true;
        onRewarded();
      }
      this.adOpen = false;
      this.hooks?.onResumeAllowed();
      onDone?.(rewarded);
    };

    try {
      Promise.resolve(this.gp.ads.showRewardedVideo({ showFailedOverlay: true }))
        .then((success) => finish(Boolean(success)))
        .catch(() => finish(false));
    } catch {
      finish(false);
    }
    return true;
  }

  public loadCloudSave(): SaveData | null {
    if (!this.gp?.player?.get) return null;
    try {
      const raw = this.gp.player.get(GP_SAVE_FIELD);
      if (!raw) return null;
      if (typeof raw === 'string' && raw.trim().startsWith('{')) {
        return JSON.parse(raw) as SaveData;
      }
      if (typeof raw === 'object') {
        return raw as SaveData;
      }
    } catch {
      // ignore invalid cloud payload
    }
    return null;
  }

  public saveCloudSave(data: SaveData, force = false): void {
    if (!this.gp?.player?.set || !this.gp?.player?.sync) return;
    const now = Date.now();
    if (!force && now - this.lastCloudSaveMs < 6000) return;
    this.lastCloudSaveMs = now;
    try {
      this.gp.player.set(GP_SAVE_FIELD, JSON.stringify(data));
      void this.gp.player.sync().catch(() => {});
    } catch {
      // ignore sync errors
    }
  }

  public submitScore(score: number): void {
    const clean = Math.max(0, Math.floor(score));
    if (!this.gp?.player?.set || !this.gp?.player?.sync || clean <= this.lastScore) return;
    this.lastScore = clean;
    try {
      this.gp.player.set(GP_SCORE_FIELD, clean);
      void this.gp.player.sync().catch(() => {});
    } catch {
      // ignore
    }
  }

  public unlockAchievement(tag: string): void {
    if (!this.gp?.achievements?.unlock) return;
    try {
      if (this.gp.achievements.has?.(tag)) return;
      void this.gp.achievements.unlock({ tag }).catch(() => {});
    } catch {
      // ignore when achievement tag is not configured in GamePush dashboard
    }
  }

  public syncLanguage(lang: 'ru' | 'en'): void {
    this.lang = lang;
    if (!this.gp?.changeLanguage) return;
    try {
      void Promise.resolve(this.gp.changeLanguage(lang)).catch(() => {});
    } catch {
      // ignore
    }
  }

  public async maybeRequestReview(): Promise<void> {
    if (this.reviewRequested || !this.gp?.app?.canRequestReview || !this.gp.app.requestReview) return;
    this.reviewRequested = true;
    try {
      await this.gp.app.requestReview();
    } catch {
      // ignore
    }
  }

  /** Returns the live GamePush SDK instance when initialized (used by GamePush Multiplayer). */
  public getRawSdk(): GamePushSDK | null {
    return this.gp;
  }

  /** True when GamePush SDK is active and exposes both `gp.multiplayer` and `gp.channels`. */
  public hasMultiplayerSupport(): boolean {
    return Boolean(this.gp?.multiplayer?.connect && this.gp?.channels);
  }

  public getPlayerId(): number | string | null {
    return this.gp?.player?.id ?? null;
  }

  public getPlayerName(): string | null {
    const raw = this.gp?.player?.name;
    if (typeof raw === 'string' && raw.trim()) return raw.trim().slice(0, 18);
    return null;
  }

  /** Waits briefly for GamePush SDK to finish loading if still booting, then returns `gp` or null. */
  public async ensureSdkReady(timeoutMs = 4500): Promise<GamePushSDK | null> {
    if (this.gp && this.isReady) return this.gp;
    if (typeof window !== 'undefined' && window.__gpInstance && !this.attached) {
      await this.attach(window.__gpInstance);
      return this.gp;
    }
    if (this.gp) return this.gp;

    return new Promise((resolve) => {
      let settled = false;
      const done = (sdk: GamePushSDK | null) => {
        if (settled) return;
        settled = true;
        resolve(sdk);
      };
      const timer = setTimeout(() => {
        const idx = this.readyWaiters.indexOf(onReady);
        if (idx >= 0) this.readyWaiters.splice(idx, 1);
        done(this.gp);
      }, timeoutMs);
      const onReady = (sdk: GamePushSDK) => {
        clearTimeout(timer);
        done(sdk);
      };
      this.readyWaiters.push(onReady);
    });
  }
}

export const gamepushSdk = new GamePushBridge();
