import {
  ACHIEVEMENTS,
  BUSINESSES,
  DIFFICULTY_CONFIGS,
  HIDDEN_BRIEFCASES,
  MISSIONS,
  OUTFIT_ORDER,
  OUTFIT_STYLES,
  POST_STORY_MISSIONS,
  PROTAGONIST_ORDER,
  PROTAGONISTS,
  RADIO_STATIONS,
  WEAPON_ORDER,
  WEAPONS,
} from './constants';
import { CutsceneHudSnapshot } from './cutscenes';
import { getLanguage, installDomTranslator, onLanguageChange } from './i18n';
import { MissionHudState } from './missions';
import {
  AchievementDef,
  AchievementId,
  CameraDistancePreset,
  CharacterId,
  CompletionBreakdown,
  DEFAULT_SETTINGS,
  DialogueLine,
  DifficultyLevel,
  GameLanguage,
  GameMode,
  GameSettings,
  GraphicsQuality,
  InteractiveBuildingDef,
  MissionDef,
  MpChatMessage,
  MpHudSnapshot,
  MpTransportMode,
  OutfitStyleId,
  PostStoryMissionId,
  ProtagonistId,
  TimePreset,
  VehicleType,
  WantedHudState,
  WeaponId,
  WeatherType,
} from './types';

export interface HudCallbacks {
  onStartNewGame: () => void;
  onContinueGame: () => void;
  onStartFreeRoam: () => void;
  onResumeGame: () => void;
  onOpenPhone: () => void;
  onOpenSettings: () => void;
  onCloseSettings: () => void;
  onUpdateSettings: (partial: Partial<GameSettings>) => void;
  onResetSettings: () => void;
  onResetSaveData: () => void;
  onSelectRadioStation: (index: number) => void;
  onTestSound: (channel: 'sfx' | 'music' | 'engine') => void;
  onStartMission: (id: number) => void;
  onAbortMission: () => void;
  onStartSideMission: (id: PostStoryMissionId) => void;
  onAbortSideMission: () => void;
  onSelectProtagonist: (id: ProtagonistId) => void;
  onBuyItem: (item: 'heal' | 'armor' | 'ammo' | 'sports_car' | 'hovercar' | WeaponId) => void;
  onBuyBusiness: (businessId: string) => void;
  onAdoptDog: () => void;
  onToggleFreeRoamSquad: () => void;
  onToggleMask: () => void;
  onChangeTrunkOutfit: () => void;
  onDropHotWeapon: () => void;
  onWipeCctv: () => void;
  onWatchRewardedBonus: () => void;
  onTouchMove: (x: number, y: number) => void;
  onTouchLook: (dx: number, dy: number) => void;
  onTouchFire: (down: boolean) => void;
  onTouchJump: () => void;
  onTouchCycleWeapon: () => void;
  onTouchNitro: (down: boolean) => void;
  onStartStreetRace: () => void;
  onStartTaxiJob: () => void;
  onCasinoBet: (bet: 'red' | 'black' | 'zero', stake: number) => string;
  onPlaySlots: (stake: number) => string;
  onSetTimePreset: (preset: TimePreset) => void;
  onAdvanceTime: (hours: number) => void;
  onSetWeather: (weather: WeatherType) => void;
  onToggleMute: () => void;
  onCycleRadio: () => void;
  onTriggerCheat: (code: 'HESOYAM' | 'AEZAKMI' | 'TURBO' | 'ARSENAL' | 'CLASSIC' | 'HURRICANE') => void;
  onReturnToMenu: () => void;
  // Cutscene controls
  onCutsceneNext: () => void;
  onCutsceneSkip: () => void;
  // Interactive Building actions
  onCloseInterior: () => void;
  onExitInteriorRoom: () => void;
  onInteriorAction: (action: string, payload?: string) => string | void;
  onInteractButtonClick: () => void;
  // Interactive Gym Workout controls
  onGymPump: () => void;
  onGymCycleWeight: () => void;
  onGymExit: () => void;
  // Multiplayer Lobby & Chat
  onOpenMultiplayer: () => void;
  onCloseMultiplayer: () => void;
  onMpConnect: (opts: { mode: MpTransportMode; roomCode: string; playerName: string; customUrl?: string }) => void;
  onMpDisconnect: () => void;
  onMpTogglePvp: (enabled: boolean) => void;
  onMpTeleportToPlayer: (playerId: string) => void;
  onMpStartRoomRace: () => void;
  onMpStartCoopMission: (missionId: number) => void;
  onMpSendChat: (text: string) => void;
  // Bartender Story Book («Хроники Санта-Веры»)
  onOpenStoryBook: () => void;
  onCloseStoryBook: () => void;
  onSpeakStoryPage: (text: string) => void;
  // Difficulty & Achievements
  onSelectDifficulty: (diff: DifficultyLevel) => void;
  onOpenAchievements: () => void;
  onCloseAchievements: () => void;
  // Language switcher (RU <-> EN)
  onSetLanguage: (lang: GameLanguage) => void;
}

export interface GymWorkoutHudSnapshot {
  active: boolean;
  exercise: 'bench' | 'dumbbells' | 'treadmill' | 'boxing';
  title: string;
  actionLabel: string;
  metricLabel: string;
  metricValue: string;
  progress: number;
  stamina: number;
  exhausted: boolean;
  combo: number;
  weightLabel: string;
  muscle: number;
  fat: number;
  muscleGained: number;
  fatBurned: number;
  feedback: string;
  feedbackColor: string;
}

const PORTRAITS: Record<CharacterId, { bg: string; accent: string; svg: string }> = {
  max: {
    bg: 'linear-gradient(135deg,#0f172a,#0e7490)',
    accent: '#22d3ee',
    svg: `<svg viewBox="0 0 64 64"><defs><linearGradient id="mxS" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f5d0ab"/><stop offset="1" stop-color="#dca678"/></linearGradient></defs><path d="M12 62c2-15 10-20 20-20s18 5 20 20z" fill="#18202c"/><path d="M25 42l7 20 7-20z" fill="#06b6d4"/><rect x="27" y="34" width="10" height="10" rx="3" fill="#d9a176"/><ellipse cx="32" cy="24" rx="11.5" ry="13.5" fill="url(#mxS)"/><path d="M20 22c1-11 23-12 24 0-3-5-19-6-24 0z" fill="#18181b"/><rect x="22" y="21" width="8.5" height="4.5" rx="1.5" fill="#09090b"/><rect x="33.5" y="21" width="8.5" height="4.5" rx="1.5" fill="#09090b"/><path d="M30.5 22.5h3" stroke="#94a3b8" stroke-width="1.2"/><path d="M28 31q4 2 8 0" stroke="#9e6250" stroke-width="1.4" fill="none" stroke-linecap="round"/></svg>`,
  },
  mateo: {
    bg: 'linear-gradient(135deg,#2b1506,#d97706)',
    accent: '#f59e0b',
    svg: `<svg viewBox="0 0 64 64"><defs><linearGradient id="mtS" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#eab88e"/><stop offset="1" stop-color="#ce9468"/></linearGradient></defs><path d="M11 62c2-15 10-20 21-20s19 5 21 20z" fill="#232730"/><path d="M24 42l8 20 8-20z" fill="#e89b2d"/><path d="M24 42l5 18M40 42l-5 18" stroke="#f4bc3a" stroke-width="1.3"/><rect x="27" y="34" width="10" height="10" rx="3" fill="#cc9368"/><ellipse cx="32" cy="24.5" rx="11.5" ry="13.5" fill="url(#mtS)"/><path d="M22.5 29c2 6 17 6 19 0-2 8-17 8-19 0z" fill="#2b1e16" opacity="0.34"/><path d="M20 23c0-11 6-15 13-14 7-1 12 4 11 14-2-6-6-7-11-6-5-1-10 1-13 6z" fill="#1f1612"/><circle cx="27" cy="23.5" r="2.1" fill="#f8fafc"/><circle cx="37" cy="23.5" r="2.1" fill="#f8fafc"/><circle cx="27.2" cy="23.5" r="1.2" fill="#4f2d14"/><circle cx="37.2" cy="23.5" r="1.2" fill="#4f2d14"/><path d="M24 20.5l6 1M40 20.5l-6 1" stroke="#1f1612" stroke-width="1.6" stroke-linecap="round"/><path d="M28.5 31q3.5 1.8 7 0" stroke="#995b49" stroke-width="1.5" fill="none" stroke-linecap="round"/></svg>`,
  },
  viki: {
    bg: 'linear-gradient(135deg,#2e1065,#0891b2)',
    accent: '#05d9e8',
    svg: `<svg viewBox="0 0 64 64"><defs><linearGradient id="vkS" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f9dcc2"/><stop offset="1" stop-color="#e5ba96"/></linearGradient></defs><path d="M17 42c0-25 30-25 30 0l-3 4H20z" fill="#151529"/><path d="M13 62c2-14 9-19 19-19s17 5 19 19z" fill="#301a54"/><path d="M26 43h12l-2 19h-8z" fill="#16d2e4"/><path d="M25 43l2 19M39 43l-2 19" stroke="#05d9e8" stroke-width="1.4"/><rect x="28" y="34" width="8" height="10" rx="3" fill="#e2b793"/><ellipse cx="32" cy="24.5" rx="10.8" ry="13" fill="url(#vkS)"/><path d="M20 25c1-13 23-14 24-1-4-6-13-7-24 1z" fill="#151529"/><path d="M40.5 18c3 5 3.5 13 1.5 21" stroke="#05d9e8" stroke-width="2.6" fill="none" stroke-linecap="round"/><circle cx="27.2" cy="24" r="2.2" fill="#f8fafc"/><circle cx="36.8" cy="24" r="2.2" fill="#f8fafc"/><circle cx="27.3" cy="24" r="1.35" fill="#169eb8"/><circle cx="36.9" cy="24" r="1.35" fill="#169eb8"/><path d="M24.2 21q3-1.2 5.6 0.4M34.2 21.4q2.6-1.6 5.6-0.4" stroke="#151529" stroke-width="1.3" fill="none" stroke-linecap="round"/><path d="M28.5 31q3.5 2.4 7 0" stroke="#c45473" stroke-width="1.8" fill="none" stroke-linecap="round"/></svg>`,
  },
  danny: {
    bg: 'linear-gradient(135deg,#4c0519,#be123c)',
    accent: '#ff2a6d',
    svg: `<svg viewBox="0 0 64 64"><defs><linearGradient id="dnS" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f3cb9f"/><stop offset="1" stop-color="#d7a679"/></linearGradient></defs><path d="M10 62c2-15 10-20 22-20s20 5 22 20z" fill="#69142b"/><path d="M24 42l8 20 8-20z" fill="#f4efe6"/><path d="M30 43h4l1.5 15-3.5 4-3.5-4z" fill="#f4b938"/><rect x="27" y="34" width="10" height="10" rx="3" fill="#d5a375"/><ellipse cx="32" cy="24" rx="11.5" ry="13.5" fill="url(#dnS)"/><path d="M20 22c1-11 23-12 24 0-3-5-18-6-24 0z" fill="#322117"/><path d="M21 21h9.5v4.8c0 2-2.2 3.2-4.8 3.2s-4.7-1.4-4.7-3.2zM33.5 21H43v4.8c0 2-2.2 3.2-4.7 3.2s-4.8-1.4-4.8-3.2z" fill="#1c140e" fill-opacity="0.82" stroke="#f4bc3a" stroke-width="1.1"/><path d="M30.5 22h3" stroke="#f4bc3a" stroke-width="1.3"/><path d="M28.5 31.5q3.5 1.5 7 0" stroke="#9e6250" stroke-width="1.4" fill="none" stroke-linecap="round"/></svg>`,
  },
  dima: {
    bg: 'linear-gradient(135deg,#451a03,#b45309)',
    accent: '#fbbf24',
    svg: `<svg viewBox="0 0 64 64"><circle cx="32" cy="25" r="13" fill="#edc095"/><path d="M18 22c0-10 28-10 28 0z" fill="#78350f"/><path d="M22 31c4 5 16 5 20 0v5c-4 4-16 4-20 0z" fill="#451a03"/><path d="M14 58c2-13 34-13 36 0z" fill="#334155"/><rect x="26" y="44" width="12" height="14" fill="#f59e0b"/></svg>`,
  },
  elena: {
    bg: 'linear-gradient(135deg,#4a044e,#be185d)',
    accent: '#ff2a6d',
    svg: `<svg viewBox="0 0 64 64"><path d="M15 44c0-26 34-26 34 0z" fill="#1e1b4b"/><circle cx="32" cy="25" r="12" fill="#f7d3b2"/><path d="M20 22c4-8 20-8 24 0-5-2-19-2-24 0z" fill="#db2777"/><circle cx="27" cy="25" r="1.8" fill="#0f172a"/><circle cx="37" cy="25" r="1.8" fill="#0f172a"/><path d="M28 31q4 3 8 0" stroke="#e11d48" stroke-width="2" fill="none"/><path d="M16 58c3-13 29-13 32 0z" fill="#be185d"/></svg>`,
  },
  gromov: {
    bg: 'linear-gradient(135deg,#0f172a,#1d4ed8)',
    accent: '#60a5fa',
    svg: `<svg viewBox="0 0 64 64"><circle cx="32" cy="27" r="12" fill="#e5b88f"/><rect x="17" y="12" width="30" height="8" rx="2" fill="#1e3a8a"/><rect x="21" y="18" width="22" height="3" fill="#09090b"/><circle cx="32" cy="15" r="2.2" fill="#fbbf24"/><path d="M14 58c2-13 34-13 36 0z" fill="#1e3a8a"/><rect x="29" y="45" width="6" height="13" fill="#f8fafc"/></svg>`,
  },
  krass: {
    bg: 'linear-gradient(135deg,#270909,#991b1b)',
    accent: '#ef4444',
    svg: `<svg viewBox="0 0 64 64"><circle cx="32" cy="25" r="13" fill="#e8c8ad"/><path d="M19 20c2-10 24-10 26 0z" fill="#d4d4d8"/><rect x="21" y="22" width="9" height="4.5" fill="#991b1b"/><rect x="34" y="22" width="9" height="4.5" fill="#991b1b"/><path d="M13 58c2-14 36-14 38 0z" fill="#f8fafc"/><path d="M27 42l5 16 5-16z" fill="#b91c1c"/></svg>`,
  },
  police: {
    bg: 'linear-gradient(135deg,#172554,#2563eb)',
    accent: '#38bdf8',
    svg: `<svg viewBox="0 0 64 64"><circle cx="32" cy="26" r="12" fill="#f2c9a0"/><rect x="18" y="12" width="28" height="8" rx="2" fill="#1d4ed8"/><path d="M14 58c2-13 34-13 36 0z" fill="#1e40af"/></svg>`,
  },
};

export class HudManager {
  public minimapCanvas!: HTMLCanvasElement;

  private root: HTMLElement;
  private cb: HudCallbacks;

  private hudLayer!: HTMLElement;
  private cashEl!: HTMLElement;
  private starsEl!: HTMLElement;
  private wantedStatusEl!: HTMLElement;
  private wantedPhaseBadgeEl!: HTMLElement;
  private wantedForcesEl!: HTMLElement;
  private evadeTrackEl!: HTMLElement;
  private evadeFillEl!: HTMLElement;
  private policeDispatchEl!: HTMLElement;
  private policeDispatchCodeEl!: HTMLElement;
  private policeDispatchTextEl!: HTMLElement;
  private arrestAlertEl!: HTMLElement;
  private arrestFillEl!: HTMLElement;
  private heatPanelEl!: HTMLElement;
  private heatLabelEl!: HTMLElement;
  private heatFillEl!: HTMLElement;
  private heatCluesEl!: HTMLElement;
  private witnessAlertEl!: HTMLElement;
  private physiqueHudEl!: HTMLElement;
  private lastWantedInfo: WantedHudState | null = null;
  private lastFat = 12;
  private lastMuscle = 18;
  private lastGymTank = false;
  private lastPhysiqueLabel = '⚖️ НОРМА';
  private lastPhysiqueBuffs: string[] = [];
  private lastPhysiqueDebuffs: string[] = [];
  // Interactive Gym Workout HUD DOM
  private gymWorkoutEl!: HTMLElement;
  private gymTitleEl!: HTMLElement;
  private gymMetricEl!: HTMLElement;
  private gymComboEl!: HTMLElement;
  private gymFeedbackEl!: HTMLElement;
  private gymProgressFillEl!: HTMLElement;
  private gymStaminaFillEl!: HTMLElement;
  private gymMuscleValEl!: HTMLElement;
  private gymMuscleFillEl!: HTMLElement;
  private gymFatValEl!: HTMLElement;
  private gymFatFillEl!: HTMLElement;
  private gymPumpBtnEl!: HTMLButtonElement;
  private gymWeightBtnEl!: HTMLButtonElement;
  private gymExitBtnEl!: HTMLButtonElement;
  private clockEl!: HTMLElement;
  private timePhaseEl!: HTMLElement;
  private districtEl!: HTMLElement;
  private veraIdEl!: HTMLElement;
  private weaponNameEl!: HTMLElement;
  private weaponAmmoEl!: HTMLElement;
  private weaponSlotsEl!: HTMLElement;
  private hpFillEl!: HTMLElement;
  private armorFillEl!: HTMLElement;
  private specialFillEl!: HTMLElement;
  private specialLabelEl!: HTMLElement;
  private heroSwitchEl!: HTMLElement;
  private objectiveBoxEl!: HTMLElement;
  private objectiveMainEl!: HTMLElement;
  private objectiveSubEl!: HTMLElement;
  private timerEl!: HTMLElement;
  private bossBarBoxEl!: HTMLElement;
  private bossNameEl!: HTMLElement;
  private bossFillEl!: HTMLElement;
  private vehiclePanelEl!: HTMLElement;
  private speedValEl!: HTMLElement;
  private vehicleNameEl!: HTMLElement;
  private vehicleExtraEl!: HTMLElement;
  private nitroFillEl!: HTMLElement;
  private radioBannerEl!: HTMLElement;
  private interactPromptEl!: HTMLElement;
  private dialogueBoxEl!: HTMLElement;
  private toastContainerEl!: HTMLElement;
  private damageVignetteEl!: HTMLElement;
  private abilityVignetteEl!: HTMLElement;
  private crosshairEl!: HTMLElement;

  // Cinema Cutscene DOM
  private cutsceneLayerEl!: HTMLElement;
  private csChapterEl!: HTMLElement;
  private csShotEl!: HTMLElement;
  private csTitleWrapEl!: HTMLElement;
  private csTitleMainEl!: HTMLElement;
  private csTitleSubEl!: HTMLElement;
  private csSubWrapEl!: HTMLElement;
  private csProgFillEl!: HTMLElement;

  // Interactive Building Interior Modal DOM
  private interiorModalEl!: HTMLElement;
  private interiorHeaderEl!: HTMLElement;
  private interiorBodyEl!: HTMLElement;
  private doorFadeEl!: HTMLElement;
  private indoorBannerEl!: HTMLElement;
  private indoorTitleEl!: HTMLElement;
  private activeInteriorBuilding: InteractiveBuildingDef | null = null;
  private interiorMessage = '';

  private mainMenuEl!: HTMLElement;
  private continueBtnEl!: HTMLButtonElement;
  private pauseMenuEl!: HTMLElement;
  private phoneModalEl!: HTMLElement;
  private phoneBodyEl!: HTMLElement;
  private bannerOverlayEl!: HTMLElement;
  private mobileControlsEl!: HTMLElement;
  private touchControlsEnabled = false;
  private currentMode: GameMode = 'menu';
  private fpsBadgeEl!: HTMLElement;
  private hudKeyHintsEl!: HTMLElement;
  private minimapShellEl!: HTMLElement;
  private settingsModalEl!: HTMLElement;
  private settingsBodyEl!: HTMLElement;
  private mpModalEl!: HTMLElement;
  private mpBodyEl!: HTMLElement;
  private mpHudBtnEl!: HTMLElement;
  private mpChatBoxEl!: HTMLElement;
  private mpChatLogEl!: HTMLElement;
  private mpChatFormEl!: HTMLElement;
  private mpChatInputEl!: HTMLInputElement;
  private storyBookModalEl!: HTMLElement;
  private storyBookBodyEl!: HTMLElement;
  private storyBookHudBtnEl!: HTMLElement;
  private achievementsModalEl!: HTMLElement;
  private achievementsBodyEl!: HTMLElement;
  private achHudBtnEl!: HTMLElement;
  private diffBadgeEl!: HTMLElement;
  private menuDiffDescEl!: HTMLElement;

  private activePhoneTab: 'missions' | 'empire' | 'shop' | 'city' | 'cheats' = 'missions';
  private activeSettingsTab: 'audio' | 'graphics' | 'controls' | 'gameplay' = 'audio';
  private currentSettings: GameSettings = { ...DEFAULT_SETTINGS };
  private currentRadioIndex = 1;
  private settingsOpen = false;
  private mpOpen = false;
  private storyBookOpen = false;
  private achievementsOpen = false;
  private storyBookPage = 0;
  private lastHasStoryBook = false;
  private unlockedAchievements: Set<AchievementId> = new Set();
  private chatInputOpen = false;
  private mpDraftMode: MpTransportMode = 'gamepush';
  private mpDraftRoom = 'SANTA-VERA';
  private mpDraftName = '';
  private mpDraftCustomUrl = '';
  private mpLastSnapshot: MpHudSnapshot | null = null;
  private mpChatMessages: MpChatMessage[] = [];
  private confirmResetSave = false;

  // Lightweight HUD DOM diff cache -> prevents 60Hz redundant innerHTML & layout thrashing!
  private domCache = {
    cash: '',
    stars: '',
    veraStatus: '',
    district: '',
    clock: '',
    phase: '',
    weaponKey: '',
    heroKey: '',
    interact: '',
  };
  private lastCash = 0;
  private lastCompleted: Set<number> = new Set();
  private lastCompletedSideMissions: Set<PostStoryMissionId> = new Set();
  private lastActiveSideMissionId: PostStoryMissionId | null = null;
  private lastCollectedBriefcases: Set<number> = new Set();
  private lastFreeRoamMode = false;
  private lastUnlocked: Set<WeaponId> = new Set();
  private lastOwnedBusinesses: Set<string> = new Set();
  private lastOwnedOutfits: Set<OutfitStyleId> = new Set(['default']);
  private lastActiveOutfit: OutfitStyleId = 'default';
  private lastHasDog = false;
  private lastSquadCount = 0;
  private lastTimePreset: TimePreset = 'dynamic';
  private lastWeather: WeatherType = 'clear';
  private lastActiveMissionId: number | null = null;
  private lastMuted = false;
  private lastInVehicle = false;
  private lastWantedLevel = 0;
  private lastCasinoResult = 'Выбери цвет и сделай ставку ($500)';

  constructor(container: HTMLElement, callbacks: HudCallbacks) {
    this.root = container;
    this.cb = callbacks;
    this.buildDom();
  }

  private buildDom(): void {
    this.root.innerHTML = `
      <div id="door-fade" class="door-fade"></div>
      <div id="damage-vignette"></div>
      <div id="ability-vignette"></div>
      <div id="crosshair"><span class="ch-dot"></span></div>

      <!-- CINEMATIC WIDESCREEN CUTSCENE LAYER -->
      <div id="cutscene-layer" class="cutscene-layer hidden">
        <div class="cs-bar cs-bar-top">
          <div class="cs-meta">
            <span id="cs-chapter" class="cs-chapter">АКТ I</span>
            <span id="cs-shot" class="cs-shot">КАДР 1 / 5</span>
          </div>
          <div class="cs-controls">
            <button id="btn-cs-next" class="cs-btn">Далее [Пробел]</button>
            <button id="btn-cs-skip" class="cs-btn cs-btn-skip">Пропустить [Enter]</button>
          </div>
        </div>

        <div id="cs-title-wrap" class="cs-title-wrap hidden">
          <div id="cs-title-main" class="cs-title-main"></div>
          <div id="cs-title-sub" class="cs-title-sub"></div>
        </div>

        <div class="cs-bar cs-bar-bottom">
          <div id="cs-sub-wrap" class="cs-sub-wrap"></div>
          <div class="cs-prog-track"><div id="cs-prog-fill" class="cs-prog-fill"></div></div>
        </div>
      </div>

      <!-- IN-GAME HUD -->
      <div id="hud-layer" class="hidden">
        <div class="hud-top-left">
          <div class="hud-top-bar-row">
            <div class="hud-brand-pill">
              <span class="pill-tag">VERA NOIR</span>
              <span class="pill-city">САНТА-ВЕРА</span>
            </div>
            <span id="hud-diff-badge" class="hud-diff-badge diff-classic" title="Текущий уровень сложности">🟢 КЛАССИКА</span>
            <button id="btn-hud-ach" class="hud-ach-btn" type="button" title="Достижения и прогресс 100% [J]">🏆 0/8</button>
            <button id="btn-hud-mp" class="hud-mp-btn" type="button" title="Мультиплеер / Онлайн-комнаты [M]">⚡ Онлайн [M]</button>
            <button id="btn-hud-book" class="hud-book-btn hidden" type="button" title="Сюжетная книга бармена «Хроники Санта-Веры» [B]">📖 Книга [B]</button>
            <button id="btn-hud-settings" class="hud-gear-btn" type="button" title="Настройки звука, графики и управления [O]">⚙ [O]</button>
            <div id="fps-counter" class="fps-badge hidden">60 FPS</div>
          </div>
          <div id="hud-key-hints" class="hud-key-hints">
            <span><b>Tab</b> Смартфон</span>
            <span><b>M / Y</b> Онлайн / Чат</span>
            <span><b>O</b> Настройки</span>
            <span><b>E</b> Войти / Действие</span>
            <span><b>F</b> Угон / Авто</span>
            <span><b>H / L / C</b> Такси / Фары / Камера</span>
          </div>
        </div>

        <div class="hud-top-center">
          <div id="indoor-banner" class="indoor-banner hidden">
            <div class="indoor-banner-text">
              <span class="indoor-dot"></span>
              <span id="indoor-title">Внутри помещения</span>
            </div>
            <button id="btn-exit-indoor" class="indoor-exit-btn">🚪 Выйти [Backspace]</button>
          </div>

          <div id="objective-box" class="objective-box hidden">
            <div class="obj-header">
              <span class="obj-badge">ЦЕЛЬ</span>
              <span id="mission-timer" class="mission-timer hidden">01:30</span>
            </div>
            <div id="objective-main" class="obj-main"></div>
            <div id="objective-sub" class="obj-sub"></div>
          </div>

          <div id="boss-bar-box" class="boss-bar-box hidden">
            <div id="boss-name" class="boss-name"></div>
            <div class="boss-track"><div id="boss-fill" class="boss-fill"></div></div>
          </div>
        </div>

        <div class="hud-top-right">
          <div class="hud-meta-row">
            <span id="hud-vera-id" class="hud-vera-id clean">СТАТУС: ЧИСТ</span>
            <span id="hud-district" class="hud-district">Склоны Морро-Сол</span>
            <span id="hud-time-phase" class="hud-time-phase">☀ День</span>
            <span id="hud-clock" class="hud-clock">08:45</span>
          </div>
          <div id="hud-stars" class="hud-stars"></div>
          <div id="wanted-status-panel" class="wanted-status-panel hidden">
            <div class="wanted-phase-row">
              <span id="wanted-phase-badge" class="wanted-phase-badge pursuit">ПОГОНЯ</span>
              <span id="wanted-forces" class="wanted-forces"></span>
            </div>
            <div id="evade-track" class="evade-track hidden">
              <div id="evade-fill" class="evade-fill"></div>
            </div>
          </div>
          <div id="witness-alert" class="witness-alert hidden"></div>
          <div id="heat-status-panel" class="heat-status-panel hidden">
            <div class="heat-top-row">
              <span id="heat-label" class="heat-label">🔥 ЖАРА: 0%</span>
              <div class="heat-track"><div id="heat-fill" class="heat-fill"></div></div>
            </div>
            <div id="heat-clues" class="heat-clues"></div>
          </div>
          <div id="hud-cash" class="hud-cash">$000,900</div>
          <div id="police-dispatch" class="police-dispatch hidden">
            <span id="police-dispatch-code" class="dispatch-code">10-80</span>
            <span id="police-dispatch-text" class="dispatch-text"></span>
          </div>
          <div class="hud-weapon-card">
            <div class="hud-weapon-top">
              <span id="hud-weapon-name">СОКОЛ-9</span>
              <span id="hud-weapon-ammo">90</span>
            </div>
            <div id="hud-weapon-slots" class="hud-weapon-slots"></div>
          </div>
        </div>

        <div class="hud-bottom-left">
          <div id="mp-chat-box" class="mp-chat-box hidden">
            <div id="mp-chat-log" class="mp-chat-log"></div>
            <div id="mp-chat-form" class="mp-chat-form hidden">
              <div class="mp-quick-emotes">
                <button type="button" class="mp-emote-btn" data-emote="👋 Привет!">👋</button>
                <button type="button" class="mp-emote-btn" data-emote="🏎 Го на гонку!">🏎</button>
                <button type="button" class="mp-emote-btn" data-emote="📍 Еду к тебе!">📍</button>
                <button type="button" class="mp-emote-btn" data-emote="🔥 Красава!">🔥</button>
              </div>
              <div class="mp-chat-input-row">
                <input id="mp-chat-input" class="mp-chat-input" type="text" maxlength="160" placeholder="Сообщение в чат [Enter — отправить, Esc — закрыть]..." />
                <button id="btn-mp-chat-send" class="btn-mini btn-accent" type="button">➤</button>
              </div>
            </div>
          </div>
          <div id="hero-switch-bar" class="hero-switch-bar"></div>
          <div class="minimap-shell">
            <canvas id="minimap-canvas" width="204" height="204"></canvas>
          </div>
          <div class="vitals-bars">
            <div class="vital-track hp-track"><div id="hp-fill" class="vital-fill hp-fill"></div></div>
            <div class="vital-track armor-track"><div id="armor-fill" class="vital-fill armor-fill"></div></div>
          </div>
          <div class="special-row">
            <div class="vital-track special-track"><div id="special-fill" class="vital-fill special-fill"></div></div>
            <span id="special-label" class="special-label">[V] Адреналин</span>
          </div>
          <div id="physique-hud-row" class="physique-hud-row"></div>
        </div>

        <div class="hud-bottom-center">
          <div id="arrest-alert" class="arrest-alert hidden">
            <div class="arrest-title">🚨 ПОЛИЦИЯ ПРОВОДИТ ЗАДЕРЖАНИЕ — БЕГИТЕ!</div>
            <div class="arrest-track"><div id="arrest-fill" class="arrest-fill"></div></div>
          </div>
          <button id="interact-prompt" class="interact-prompt hidden" type="button"></button>
          <div id="gym-workout-hud" class="gym-workout-hud hidden">
            <div class="gym-hud-top">
              <div id="gym-hud-title" class="gym-hud-title">🏋️ ЖИМ ШТАНГИ ЛЁЖА</div>
              <div class="gym-hud-badges">
                <span id="gym-hud-metric" class="gym-hud-metric">ПОВТОРЫ: 0</span>
                <span id="gym-hud-combo" class="gym-hud-combo">ПАМП ×1</span>
              </div>
            </div>
            <div id="gym-hud-feedback" class="gym-hud-feedback">Жми [ПРОБЕЛ] или [ЛКМ] чтобы выжать штангу!</div>
            <div class="gym-hud-bars">
              <div class="gym-hud-bar-row">
                <span class="gym-bar-k">УСИЛИЕ</span>
                <div class="gym-bar-track"><div id="gym-prog-fill" class="gym-bar-fill effort"></div></div>
              </div>
              <div class="gym-hud-bar-row">
                <span class="gym-bar-k">СИЛЫ</span>
                <div class="gym-bar-track"><div id="gym-stam-fill" class="gym-bar-fill stamina"></div></div>
              </div>
            </div>
            <div class="gym-hud-phys">
              <div class="gym-phys-item">
                <div class="gym-phys-lbl"><span>💪 Мышцы</span><b id="gym-muscle-val">18%</b></div>
                <div class="phys-track"><div id="gym-muscle-fill" class="phys-fill muscle" style="width:18%"></div></div>
              </div>
              <div class="gym-phys-item">
                <div class="gym-phys-lbl"><span>🍔 Живот</span><b id="gym-fat-val">12%</b></div>
                <div class="phys-track"><div id="gym-fat-fill" class="phys-fill fat" style="width:12%"></div></div>
              </div>
            </div>
            <div class="gym-hud-actions">
              <button id="gym-btn-pump" class="gym-btn-pump" type="button">💪 ЖАТЬ! [ПРОБЕЛ / ЛКМ]</button>
              <button id="gym-btn-weight" class="gym-btn-sub" type="button">⚖️ 100 кг [Q]</button>
              <button id="gym-btn-exit" class="gym-btn-exit" type="button">🚪 Закончить [F]</button>
            </div>
          </div>
          <div id="dialogue-box" class="dialogue-box hidden"></div>
        </div>

        <div id="vehicle-panel" class="hud-bottom-right hidden">
          <div id="radio-banner" class="radio-banner">RADIO VERA 104.7</div>
          <div class="speedo-card">
            <div class="speedo-top">
              <span id="speed-val" class="speed-val">0</span>
              <span class="speed-unit">КМ/Ч</span>
            </div>
            <div id="vehicle-name" class="vehicle-name">Аврора GT Turbo</div>
            <div id="vehicle-extra" class="vehicle-extra hidden"></div>
            <div class="nitro-row">
              <span>NITRO [Shift]</span>
              <div class="nitro-track"><div id="nitro-fill" class="nitro-fill"></div></div>
            </div>
          </div>
        </div>

        <div id="toast-container" class="toast-container"></div>
      </div>

      <!-- INTERACTIVE BUILDING INTERIOR MODAL -->
      <div id="interior-modal" class="overlay-screen hidden">
        <div class="interior-shell">
          <div id="interior-header" class="interior-header"></div>
          <div id="interior-body" class="interior-body"></div>
        </div>
      </div>

      <!-- MAIN MENU -->
      <div id="main-menu" class="overlay-screen">
        <div class="menu-backdrop-grad"></div>
        <div class="menu-card">
          <div class="menu-top-row">
            <div class="logo-kicker">OPEN-WORLD 3D ACTION • THREE.JS • MEGA-MAP 7×7</div>
            <div class="lang-switcher" data-no-translate="true" role="group" aria-label="Language">
              <button class="lang-pill" data-lang-pick="ru" type="button">🇷🇺 Русский</button>
              <button class="lang-pill" data-lang-pick="en" type="button">🇬🇧 English</button>
            </div>
          </div>
          <h1 class="game-logo">VERA <span>NOIR</span></h1>
          <div class="game-subtitle">САНТА-ВЕРА • БОЛЬШАЯ КАРТА, КАТСЦЕНЫ И МЕДЛЕННЫЙ СЮЖЕТ</div>
          <p class="menu-story-lead">
            Огромный мегаполис на 49 кварталов с широким пляжем <b>Сол-Бич</b>, колесом обозрения, яхт-мариной и
            островом с маяком. <b>Кинематографичные 3D-катсцены</b>, живая смена дня и ночи (солнце, луна и звёзды),
            <b>13 интерактивных зданий и магазинов</b> (убежище, оружейная, супермаркет с ограблением, бутик 3D-одежды,
            автосалон, казино, кафе, банк) и <b>неспешный 10-миссионный сюжет</b> в трёх актах!
          </p>
          <div class="menu-diff-box">
            <div class="menu-diff-label">УРОВЕНЬ СЛОЖНОСТИ</div>
            <div class="menu-diff-grid">
              <button class="menu-diff-card active" data-menudiff="classic" type="button">
                <span class="md-head">🟢 Классика</span>
                <span class="md-sub">135 HP • Стандарт • Лёгкий отрыв</span>
              </button>
              <button class="menu-diff-card" data-menudiff="hard" type="button">
                <span class="md-head">🟠 Сложно</span>
                <span class="md-sub">75 HP • Элита • Сильный босс</span>
              </button>
              <button class="menu-diff-card" data-menudiff="expert" type="button">
                <span class="md-head">🔴 Эксперт</span>
                <span class="md-sub">75 HP • Всевидящие копы • 100% Элита • Пулемёт босса</span>
              </button>
            </div>
            <div id="menu-diff-desc" class="menu-diff-desc"></div>
          </div>
          <div class="menu-actions">
            <button id="btn-continue" class="btn-action btn-primary hidden">ПРОДОЛЖИТЬ СЮЖЕТ</button>
            <button id="btn-new-game" class="btn-action btn-primary">НАЧАТЬ СЮЖЕТ (С КАТСЦЕНОЙ)</button>
            <button id="btn-free-roam" class="btn-action btn-secondary">СВОБОДНАЯ ИГРА</button>
            <button id="btn-menu-ach" class="btn-action btn-ach">🏆 АЧИВКИ И 100%</button>
            <button id="btn-menu-mp" class="btn-action btn-mp">🌐 МУЛЬТИПЛЕЕР (ОНЛАЙН)</button>
            <button id="btn-menu-shop" class="btn-action" style="background:linear-gradient(135deg,#7c3aed,#db2777);color:#fff;margin-top:6px;">💎 МАГАЗИН (ЯНЫ И РЕКЛАМА)</button>
            <button id="btn-menu-settings" class="btn-action btn-ghost">⚙ НАСТРОЙКИ / FPS</button>
          </div>
          <div class="menu-controls-grid">
            <div><b>WASD</b> — Ходьба и вождение</div>
            <div><b>Мышь / Q E</b> — Камера и прицел</div>
            <div><b>E / G</b> — Здания (19), NPC, банкоматы, автоматы, скамейки</div>
            <div><b>H / L / C</b> — Гудок (Такси) • Фары/Неон • Смена камеры</div>
            <div><b>M / Y</b> — Мультиплеер (Комнаты / PvP) • Онлайн-чат</div>
            <div><b>F / Пробел</b> — Угон / Авто • Перекат • Дрифт</div>
            <div><b>1 – 5 / ЛКМ / R</b> — Комбо • Стрельба • Перезарядка / Радио</div>
            <div><b>Tab / O</b> — Смартфон • Настройки графики и FPS</div>
          </div>
        </div>
      </div>

      <!-- PAUSE MENU -->
      <div id="pause-menu" class="overlay-screen hidden">
        <div class="modal-panel">
          <div class="modal-kicker">САНТА-ВЕРА • VERA-OS</div>
          <h2 class="modal-title">ПАУЗА</h2>
          <div class="lang-bar-pause">
            <div class="lang-switcher" data-no-translate="true" role="group" aria-label="Language">
              <button class="lang-pill" data-lang-pick="ru" type="button">🇷🇺 Русский</button>
              <button class="lang-pill" data-lang-pick="en" type="button">🇬🇧 English</button>
            </div>
          </div>
          <div class="modal-buttons">
            <button id="btn-resume" class="btn-action btn-primary">ПРОДОЛЖИТЬ</button>
            <button id="btn-pause-ach" class="btn-action btn-ach">🏆 ДОСТИЖЕНИЯ И ПРОГРЕСС 100%</button>
            <button id="btn-pause-mp" class="btn-action btn-mp">🌐 МУЛЬТИПЛЕЕР (ОНЛАЙН-КОМНАТЫ И ЧАТ)</button>
            <button id="btn-pause-settings" class="btn-action btn-secondary">⚙ НАСТРОЙКИ (ЗВУК / ГРАФИКА / FPS)</button>
            <button id="btn-open-phone" class="btn-action btn-secondary">СМАРТФОН (СЮЖЕТ / БИЗНЕС / ПОГОДА / ЧИТЫ)</button>
            <button id="btn-to-menu" class="btn-action btn-ghost">ГЛАВНОЕ МЕНЮ</button>
          </div>
          <div class="pause-tips">
            Подсказка: <b>M</b> — онлайн-комнаты и телепорт к друзьям, <b>Y</b> — чат, <b>O</b> — настройки FPS и графики!
          </div>
        </div>
      </div>

      <!-- MULTIPLAYER LOBBY MODAL -->
      <div id="mp-modal" class="overlay-screen settings-modal hidden">
        <div class="settings-shell mp-shell">
          <div class="settings-header">
            <div>
              <div class="settings-kicker">VERA-NET • МУЛЬТИПЛЕЕР САНТА-ВЕРЫ</div>
              <h2 class="settings-title">🌐 ОНЛАЙН-КОМНАТЫ</h2>
            </div>
            <button id="btn-close-mp" class="phone-close" type="button">✕</button>
          </div>
          <div id="mp-body" class="settings-body"></div>
        </div>
      </div>

      <!-- SETTINGS MODAL (AUDIO, GRAPHICS, CONTROLS, GAMEPLAY) -->
      <div id="settings-modal" class="overlay-screen settings-modal hidden">
        <div class="settings-shell">
          <div class="settings-header">
            <div>
              <div class="settings-kicker">VERA-OS • СИСТЕМНАЯ ПАНЕЛЬ</div>
              <h2 class="settings-title">⚙ НАСТРОЙКИ ИГРЫ</h2>
            </div>
            <div class="settings-header-right">
              <div class="lang-switcher" data-no-translate="true" role="group" aria-label="Language">
                <button class="lang-pill" data-lang-pick="ru" type="button">🇷🇺 RU</button>
                <button class="lang-pill" data-lang-pick="en" type="button">🇬🇧 EN</button>
              </div>
              <button id="btn-close-settings" class="phone-close" type="button">✕</button>
            </div>
          </div>
          <div class="settings-tabs">
            <button class="settings-tab active" data-stab="audio" type="button">🔊 Звук</button>
            <button class="settings-tab" data-stab="graphics" type="button">🖥 Графика</button>
            <button class="settings-tab" data-stab="controls" type="button">🎮 Камера</button>
            <button class="settings-tab" data-stab="gameplay" type="button">⚡ Игра</button>
          </div>
          <div id="settings-body" class="settings-body"></div>
          <div class="settings-footer">
            <button id="btn-settings-reset" class="btn-mini btn-muted" type="button">↺ Сбросить настройки</button>
            <button id="btn-settings-done" class="btn-mini btn-accent" type="button">✓ Готово [Esc]</button>
          </div>
        </div>
      </div>

      <!-- IN-GAME SMARTPHONE -->
      <div id="phone-modal" class="overlay-screen hidden">
        <div class="phone-shell">
          <div class="phone-top-bar">
            <div class="phone-brand">VERA-OS 7.0 • СМАРТФОН САНТА-ВЕРЫ</div>
            <button id="btn-close-phone" class="phone-close">✕</button>
          </div>
          <div class="phone-tabs phone-tabs-5">
            <button class="phone-tab active" data-tab="missions">Сюжет (10)</button>
            <button class="phone-tab" data-tab="empire">Империя</button>
            <button class="phone-tab" data-tab="shop">Рынок</button>
            <button class="phone-tab" data-tab="city">Город</button>
            <button class="phone-tab" data-tab="cheats">Читы</button>
          </div>
          <div id="phone-body" class="phone-body"></div>
        </div>
      </div>

      <!-- BARTENDER STORY BOOK MODAL («ХРОНИКИ САНТА-ВЕРЫ») -->
      <div id="story-book-modal" class="overlay-screen story-book-modal hidden">
        <div class="book-shell">
          <div class="book-top-bar">
            <div>
              <div class="book-kicker">📖 ПОДШИВКА БАРМЕНА • КЛУБ «МИРАЖ»</div>
              <h2 class="book-title">ХРОНИКИ САНТА-ВЕРЫ: ЭКЛИПС</h2>
            </div>
            <button id="btn-close-book" class="phone-close" type="button">✕</button>
          </div>
          <div id="story-book-body" class="book-body"></div>
        </div>
      </div>

      <!-- ACHIEVEMENTS & 100% COMPLETION MODAL -->
      <div id="achievements-modal" class="overlay-screen achievements-modal hidden">
        <div class="ach-shell">
          <div class="ach-top-bar">
            <div>
              <div class="ach-kicker">VERA NOIR • ЗАЛ СЛАВЫ САНТА-ВЕРЫ</div>
              <h2 class="ach-title">🏆 ДОСТИЖЕНИЯ И ПРОХОЖДЕНИЕ НА 100%</h2>
            </div>
            <button id="btn-close-ach" class="phone-close" type="button">✕</button>
          </div>
          <div id="achievements-body" class="ach-body"></div>
        </div>
      </div>

      <!-- CINEMATIC BANNERS -->
      <div id="banner-overlay" class="banner-overlay hidden"></div>

      <!-- YANDEX GAMES MOBILE / TABLET TOUCH CONTROLS -->
      <div id="mobile-controls" class="hidden">
        <div class="mob-joy-zone" id="mob-joy-zone">
          <div class="mob-joy-knob" id="mob-joy-knob"></div>
        </div>
        <div class="mob-look-zone" id="mob-look-zone"></div>
        <div class="mob-actions">
          <button class="mob-btn" id="mob-btn-crew" title="Друзья">👥<span style="font-size:9px">Отряд</span></button>
          <button class="mob-btn" id="mob-btn-weap" title="Оружие">🔫<span style="font-size:9px">Оруж</span></button>
          <button class="mob-btn" id="mob-btn-phone" title="Смартфон">📱<span style="font-size:9px">Меню</span></button>
          <button class="mob-btn mob-btn-jump" id="mob-btn-jump" title="Прыжок / Нитро">⚡<span style="font-size:9px">Прыж/N</span></button>
          <button class="mob-btn mob-btn-use" id="mob-btn-use" title="Вход / Авто">🚪<span style="font-size:9px">Авто/E</span></button>
          <button class="mob-btn mob-btn-fire" id="mob-btn-fire" title="Огонь">🔥<span style="font-size:9px">Огонь</span></button>
        </div>
      </div>
    `;

    this.minimapCanvas = this.root.querySelector('#minimap-canvas')!;
    this.hudLayer = this.root.querySelector('#hud-layer')!;
    this.cashEl = this.root.querySelector('#hud-cash')!;
    this.starsEl = this.root.querySelector('#hud-stars')!;
    this.wantedStatusEl = this.root.querySelector('#wanted-status-panel')!;
    this.wantedPhaseBadgeEl = this.root.querySelector('#wanted-phase-badge')!;
    this.wantedForcesEl = this.root.querySelector('#wanted-forces')!;
    this.evadeTrackEl = this.root.querySelector('#evade-track')!;
    this.evadeFillEl = this.root.querySelector('#evade-fill')!;
    this.policeDispatchEl = this.root.querySelector('#police-dispatch')!;
    this.policeDispatchCodeEl = this.root.querySelector('#police-dispatch-code')!;
    this.policeDispatchTextEl = this.root.querySelector('#police-dispatch-text')!;
    this.arrestAlertEl = this.root.querySelector('#arrest-alert')!;
    this.arrestFillEl = this.root.querySelector('#arrest-fill')!;
    this.heatPanelEl = this.root.querySelector('#heat-status-panel')!;
    this.heatLabelEl = this.root.querySelector('#heat-label')!;
    this.heatFillEl = this.root.querySelector('#heat-fill')!;
    this.heatCluesEl = this.root.querySelector('#heat-clues')!;
    this.witnessAlertEl = this.root.querySelector('#witness-alert')!;
    this.physiqueHudEl = this.root.querySelector('#physique-hud-row')!;
    this.clockEl = this.root.querySelector('#hud-clock')!;
    this.timePhaseEl = this.root.querySelector('#hud-time-phase')!;
    this.districtEl = this.root.querySelector('#hud-district')!;
    this.veraIdEl = this.root.querySelector('#hud-vera-id')!;
    this.weaponNameEl = this.root.querySelector('#hud-weapon-name')!;
    this.weaponAmmoEl = this.root.querySelector('#hud-weapon-ammo')!;
    this.weaponSlotsEl = this.root.querySelector('#hud-weapon-slots')!;
    this.hpFillEl = this.root.querySelector('#hp-fill')!;
    this.armorFillEl = this.root.querySelector('#armor-fill')!;
    this.specialFillEl = this.root.querySelector('#special-fill')!;
    this.specialLabelEl = this.root.querySelector('#special-label')!;
    this.heroSwitchEl = this.root.querySelector('#hero-switch-bar')!;
    this.objectiveBoxEl = this.root.querySelector('#objective-box')!;
    this.objectiveMainEl = this.root.querySelector('#objective-main')!;
    this.objectiveSubEl = this.root.querySelector('#objective-sub')!;
    this.timerEl = this.root.querySelector('#mission-timer')!;
    this.bossBarBoxEl = this.root.querySelector('#boss-bar-box')!;
    this.bossNameEl = this.root.querySelector('#boss-name')!;
    this.bossFillEl = this.root.querySelector('#boss-fill')!;
    this.vehiclePanelEl = this.root.querySelector('#vehicle-panel')!;
    this.speedValEl = this.root.querySelector('#speed-val')!;
    this.vehicleNameEl = this.root.querySelector('#vehicle-name')!;
    this.vehicleExtraEl = this.root.querySelector('#vehicle-extra')!;
    this.nitroFillEl = this.root.querySelector('#nitro-fill')!;
    this.radioBannerEl = this.root.querySelector('#radio-banner')!;
    this.interactPromptEl = this.root.querySelector('#interact-prompt')!;
    this.gymWorkoutEl = this.root.querySelector('#gym-workout-hud')!;
    this.gymTitleEl = this.root.querySelector('#gym-hud-title')!;
    this.gymMetricEl = this.root.querySelector('#gym-hud-metric')!;
    this.gymComboEl = this.root.querySelector('#gym-hud-combo')!;
    this.gymFeedbackEl = this.root.querySelector('#gym-hud-feedback')!;
    this.gymProgressFillEl = this.root.querySelector('#gym-prog-fill')!;
    this.gymStaminaFillEl = this.root.querySelector('#gym-stam-fill')!;
    this.gymMuscleValEl = this.root.querySelector('#gym-muscle-val')!;
    this.gymMuscleFillEl = this.root.querySelector('#gym-muscle-fill')!;
    this.gymFatValEl = this.root.querySelector('#gym-fat-val')!;
    this.gymFatFillEl = this.root.querySelector('#gym-fat-fill')!;
    this.gymPumpBtnEl = this.root.querySelector('#gym-btn-pump') as HTMLButtonElement;
    this.gymWeightBtnEl = this.root.querySelector('#gym-btn-weight') as HTMLButtonElement;
    this.gymExitBtnEl = this.root.querySelector('#gym-btn-exit') as HTMLButtonElement;

    this.gymPumpBtnEl.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      this.cb.onGymPump();
    });
    this.gymWeightBtnEl.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      this.cb.onGymCycleWeight();
    });
    this.gymExitBtnEl.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      this.cb.onGymExit();
    });

    this.dialogueBoxEl = this.root.querySelector('#dialogue-box')!;
    this.toastContainerEl = this.root.querySelector('#toast-container')!;
    this.damageVignetteEl = this.root.querySelector('#damage-vignette')!;
    this.abilityVignetteEl = this.root.querySelector('#ability-vignette')!;
    this.crosshairEl = this.root.querySelector('#crosshair')!;

    this.cutsceneLayerEl = this.root.querySelector('#cutscene-layer')!;
    this.csChapterEl = this.root.querySelector('#cs-chapter')!;
    this.csShotEl = this.root.querySelector('#cs-shot')!;
    this.csTitleWrapEl = this.root.querySelector('#cs-title-wrap')!;
    this.csTitleMainEl = this.root.querySelector('#cs-title-main')!;
    this.csTitleSubEl = this.root.querySelector('#cs-title-sub')!;
    this.csSubWrapEl = this.root.querySelector('#cs-sub-wrap')!;
    this.csProgFillEl = this.root.querySelector('#cs-prog-fill')!;

    this.interiorModalEl = this.root.querySelector('#interior-modal')!;
    this.interiorHeaderEl = this.root.querySelector('#interior-header')!;
    this.interiorBodyEl = this.root.querySelector('#interior-body')!;
    this.doorFadeEl = this.root.querySelector('#door-fade')!;
    this.indoorBannerEl = this.root.querySelector('#indoor-banner')!;
    this.indoorTitleEl = this.root.querySelector('#indoor-title')!;

    this.mainMenuEl = this.root.querySelector('#main-menu')!;
    this.continueBtnEl = this.root.querySelector('#btn-continue')!;
    this.pauseMenuEl = this.root.querySelector('#pause-menu')!;
    this.phoneModalEl = this.root.querySelector('#phone-modal')!;
    this.phoneBodyEl = this.root.querySelector('#phone-body')!;
    this.bannerOverlayEl = this.root.querySelector('#banner-overlay')!;
    this.mobileControlsEl = this.root.querySelector('#mobile-controls')!;
    this.bindMobileTouchControls();
    this.fpsBadgeEl = this.root.querySelector('#fps-counter')!;
    this.hudKeyHintsEl = this.root.querySelector('#hud-key-hints')!;
    this.minimapShellEl = this.root.querySelector('.minimap-shell')!;
    this.settingsModalEl = this.root.querySelector('#settings-modal')!;
    this.settingsBodyEl = this.root.querySelector('#settings-body')!;
    this.mpModalEl = this.root.querySelector('#mp-modal')!;
    this.mpBodyEl = this.root.querySelector('#mp-body')!;
    this.mpHudBtnEl = this.root.querySelector('#btn-hud-mp')!;
    this.mpChatBoxEl = this.root.querySelector('#mp-chat-box')!;
    this.mpChatLogEl = this.root.querySelector('#mp-chat-log')!;
    this.mpChatFormEl = this.root.querySelector('#mp-chat-form')!;
    this.mpChatInputEl = this.root.querySelector('#mp-chat-input')!;
    this.storyBookModalEl = this.root.querySelector('#story-book-modal')!;
    this.storyBookBodyEl = this.root.querySelector('#story-book-body')!;
    this.storyBookHudBtnEl = this.root.querySelector('#btn-hud-book')!;
    this.achievementsModalEl = this.root.querySelector('#achievements-modal')!;
    this.achievementsBodyEl = this.root.querySelector('#achievements-body')!;
    this.achHudBtnEl = this.root.querySelector('#btn-hud-ach')!;
    this.diffBadgeEl = this.root.querySelector('#hud-diff-badge')!;
    this.menuDiffDescEl = this.root.querySelector('#menu-diff-desc')!;

    this.storyBookHudBtnEl.addEventListener('click', () => this.cb.onOpenStoryBook());
    this.root.querySelector('#btn-close-book')!.addEventListener('click', () => this.cb.onCloseStoryBook());
    this.achHudBtnEl.addEventListener('click', () => this.cb.onOpenAchievements());
    this.root.querySelector('#btn-menu-ach')!.addEventListener('click', () => this.cb.onOpenAchievements());
    this.root.querySelector('#btn-pause-ach')!.addEventListener('click', () => this.cb.onOpenAchievements());
    this.root.querySelector('#btn-close-ach')!.addEventListener('click', () => this.cb.onCloseAchievements());
    this.root.querySelectorAll<HTMLButtonElement>('[data-menudiff]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const diff = btn.dataset.menudiff as DifficultyLevel;
        this.cb.onSelectDifficulty(diff);
      });
    });

    this.root.querySelector('#btn-new-game')!.addEventListener('click', () => this.cb.onStartNewGame());
    this.continueBtnEl.addEventListener('click', () => this.cb.onContinueGame());
    this.root.querySelector('#btn-free-roam')!.addEventListener('click', () => this.cb.onStartFreeRoam());
    this.root.querySelector('#btn-resume')!.addEventListener('click', () => this.cb.onResumeGame());
    this.root.querySelector('#btn-open-phone')!.addEventListener('click', () => this.cb.onOpenPhone());
    this.root.querySelector('#btn-to-menu')!.addEventListener('click', () => this.cb.onReturnToMenu());
    this.root.querySelector('#btn-close-phone')!.addEventListener('click', () => this.cb.onResumeGame());

    this.root.querySelector('#btn-menu-mp')!.addEventListener('click', () => this.cb.onOpenMultiplayer());
    this.root.querySelector('#btn-menu-shop')?.addEventListener('click', () => this.openShopModal());
    this.root.querySelector('#btn-pause-mp')!.addEventListener('click', () => this.cb.onOpenMultiplayer());
    this.mpHudBtnEl.addEventListener('click', () => this.cb.onOpenMultiplayer());
    this.root.querySelector('#btn-close-mp')!.addEventListener('click', () => this.cb.onCloseMultiplayer());

    const submitChat = () => {
      const txt = this.mpChatInputEl.value.trim();
      if (txt) this.cb.onMpSendChat(txt);
      this.mpChatInputEl.value = '';
      this.closeChatInput();
    };
    this.root.querySelector('#btn-mp-chat-send')!.addEventListener('click', submitChat);
    this.mpChatInputEl.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Enter') {
        e.preventDefault();
        submitChat();
      } else if (e.key === 'Escape') {
        e.preventDefault();
        this.closeChatInput();
      }
    });
    this.root.querySelectorAll('.mp-emote-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const em = (btn as HTMLElement).dataset.emote || '';
        if (em) this.cb.onMpSendChat(em);
        this.closeChatInput();
      });
    });

    this.root.querySelector('#btn-menu-settings')!.addEventListener('click', () => this.cb.onOpenSettings());
    this.root.querySelector('#btn-pause-settings')!.addEventListener('click', () => this.cb.onOpenSettings());
    this.root.querySelector('#btn-hud-settings')!.addEventListener('click', () => this.cb.onOpenSettings());
    this.root.querySelector('#btn-close-settings')!.addEventListener('click', () => this.cb.onCloseSettings());
    this.root.querySelector('#btn-settings-done')!.addEventListener('click', () => this.cb.onCloseSettings());
    this.root.querySelector('#btn-settings-reset')!.addEventListener('click', () => {
      this.confirmResetSave = false;
      this.cb.onResetSettings();
    });

    this.root.querySelectorAll('.settings-tab').forEach((btn) => {
      btn.addEventListener('click', () => {
        const tab = (btn as HTMLElement).dataset.stab as 'audio' | 'graphics' | 'controls' | 'gameplay';
        this.activeSettingsTab = tab;
        this.confirmResetSave = false;
        this.root.querySelectorAll('.settings-tab').forEach((b) => b.classList.toggle('active', b === btn));
        this.renderSettingsContent();
      });
    });

    this.root.querySelector('#btn-cs-next')!.addEventListener('click', () => this.cb.onCutsceneNext());
    this.root.querySelector('#btn-cs-skip')!.addEventListener('click', () => this.cb.onCutsceneSkip());
    this.root.querySelector('#btn-exit-indoor')!.addEventListener('click', () => this.cb.onExitInteriorRoom());
    this.interactPromptEl.addEventListener('click', () => this.cb.onInteractButtonClick());

    this.root.querySelectorAll('.phone-tab').forEach((btn) => {
      btn.addEventListener('click', () => {
        const tab = (btn as HTMLElement).dataset.tab as 'missions' | 'empire' | 'shop' | 'city' | 'cheats';
        this.activePhoneTab = tab;
        this.root.querySelectorAll('.phone-tab').forEach((b) => b.classList.toggle('active', b === btn));
        this.renderPhoneContent();
      });
    });

    this.heroSwitchEl.innerHTML = PROTAGONIST_ORDER.map((pid) => {
      const p = PROTAGONISTS[pid];
      return `<button class="hero-chip" data-hero="${pid}" style="--hero-col:${p.accent}">${p.shortName}</button>`;
    }).join('');
    this.heroSwitchEl.querySelectorAll('[data-hero]').forEach((el) => {
      el.addEventListener('click', () => {
        const pid = (el as HTMLElement).dataset.hero as ProtagonistId;
        this.cb.onSelectProtagonist(pid);
      });
    });

    // Global delegated handler for all RU / EN language switcher pills (Menu, Pause, Settings)
    this.root.addEventListener('click', (e) => {
      const target = (e.target as HTMLElement | null)?.closest<HTMLButtonElement>('[data-lang-pick]');
      if (!target) return;
      const lang = target.dataset.langPick as GameLanguage | undefined;
      if (lang === 'ru' || lang === 'en') {
        this.cb.onSetLanguage(lang);
      }
    });

    // Install live DOM translator & keep all RU/EN buttons highlighted in sync
    installDomTranslator(this.root);
    onLanguageChange(() => this.syncLanguageButtons());
    this.syncLanguageButtons();
  }

  public syncLanguageButtons(): void {
    const lang = getLanguage();
    this.root.querySelectorAll<HTMLButtonElement>('[data-lang-pick]').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.langPick === lang);
    });
  }

  public setHasSave(hasSave: boolean): void {
    this.continueBtnEl.classList.toggle('hidden', !hasSave);
  }

  public setTouchControlsEnabled(enabled: boolean): void {
    this.touchControlsEnabled = enabled;
    this.mobileControlsEl.classList.toggle('hidden', !enabled || this.currentMode !== 'playing');
  }

  public setYandexPlatformMode(hideMultiplayer: boolean): void {
    this.mpHudBtnEl.classList.toggle('hidden', hideMultiplayer);
    const menuMpBtn = this.root.querySelector('#btn-menu-mp');
    if (menuMpBtn) menuMpBtn.classList.toggle('hidden', hideMultiplayer);
  }

  private bindMobileTouchControls(): void {
    const joyZone = this.root.querySelector('#mob-joy-zone') as HTMLElement | null;
    const joyKnob = this.root.querySelector('#mob-joy-knob') as HTMLElement | null;
    const lookZone = this.root.querySelector('#mob-look-zone') as HTMLElement | null;
    if (joyZone && joyKnob) {
      let joyPointerId: number | null = null;
      const maxR = 46;
      const updateJoy = (clientX: number, clientY: number) => {
        const rect = joyZone.getBoundingClientRect();
        const cx = rect.left + rect.width * 0.5;
        const cy = rect.top + rect.height * 0.5;
        let dx = clientX - cx;
        let dy = clientY - cy;
        const dist = Math.hypot(dx, dy);
        if (dist > maxR) {
          dx = (dx / dist) * maxR;
          dy = (dy / dist) * maxR;
        }
        joyKnob.style.transform = `translate(${dx}px, ${dy}px)`;
        this.cb.onTouchMove(dx / maxR, dy / maxR);
      };
      const resetJoy = () => {
        joyPointerId = null;
        joyKnob.style.transform = 'translate(0px, 0px)';
        this.cb.onTouchMove(0, 0);
      };
      joyZone.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        joyPointerId = e.pointerId;
        try { joyZone.setPointerCapture(e.pointerId); } catch {}
        updateJoy(e.clientX, e.clientY);
      });
      joyZone.addEventListener('pointermove', (e) => {
        if (e.pointerId !== joyPointerId) return;
        e.preventDefault();
        updateJoy(e.clientX, e.clientY);
      });
      joyZone.addEventListener('pointerup', (e) => { if (e.pointerId === joyPointerId) resetJoy(); });
      joyZone.addEventListener('pointercancel', (e) => { if (e.pointerId === joyPointerId) resetJoy(); });
    }

    if (lookZone) {
      let lookPointerId: number | null = null;
      let lastX = 0;
      let lastY = 0;
      lookZone.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        lookPointerId = e.pointerId;
        lastX = e.clientX;
        lastY = e.clientY;
        try { lookZone.setPointerCapture(e.pointerId); } catch {}
      });
      lookZone.addEventListener('pointermove', (e) => {
        if (e.pointerId !== lookPointerId) return;
        e.preventDefault();
        this.cb.onTouchLook(e.clientX - lastX, e.clientY - lastY);
        lastX = e.clientX;
        lastY = e.clientY;
      });
      const endLook = (e: PointerEvent) => { if (e.pointerId === lookPointerId) lookPointerId = null; };
      lookZone.addEventListener('pointerup', endLook);
      lookZone.addEventListener('pointercancel', endLook);
    }

    const bindHoldBtn = (sel: string, onChange: (down: boolean) => void) => {
      const btn = this.root.querySelector(sel) as HTMLElement | null;
      if (!btn) return;
      const down = (e: Event) => { e.preventDefault(); btn.classList.add('pressed'); onChange(true); };
      const up = (e: Event) => { e.preventDefault(); btn.classList.remove('pressed'); onChange(false); };
      btn.addEventListener('pointerdown', down);
      btn.addEventListener('pointerup', up);
      btn.addEventListener('pointercancel', up);
      btn.addEventListener('pointerleave', up);
    };
    const bindTapBtn = (sel: string, onTap: () => void) => {
      const btn = this.root.querySelector(sel) as HTMLElement | null;
      if (!btn) return;
      btn.addEventListener('pointerdown', (e) => { e.preventDefault(); onTap(); });
    };

    bindHoldBtn('#mob-btn-fire', (d) => this.cb.onTouchFire(d));
    bindHoldBtn('#mob-btn-jump', (d) => {
      this.cb.onTouchNitro(d);
      if (d) this.cb.onTouchJump();
    });
    bindTapBtn('#mob-btn-use', () => this.cb.onInteractButtonClick());
    bindTapBtn('#mob-btn-weap', () => this.cb.onTouchCycleWeapon());
    bindTapBtn('#mob-btn-crew', () => this.cb.onToggleFreeRoamSquad());
    bindTapBtn('#mob-btn-phone', () => this.cb.onOpenPhone());
  }

  public setMode(mode: GameMode): void {
    this.currentMode = mode;
    this.mainMenuEl.classList.toggle('hidden', mode !== 'menu');
    this.pauseMenuEl.classList.toggle('hidden', mode !== 'paused');
    this.phoneModalEl.classList.toggle('hidden', mode !== 'phone');
    this.cutsceneLayerEl.classList.toggle('hidden', mode !== 'cutscene');
    this.interiorModalEl.classList.toggle('hidden', mode !== 'interior');
    this.hudLayer.classList.toggle('hidden', mode === 'menu' || mode === 'cutscene');
    this.mobileControlsEl.classList.toggle('hidden', !this.touchControlsEnabled || mode !== 'playing');

    if (mode === 'phone') {
      this.renderPhoneContent();
    }
    if (mode === 'playing') {
      this.bannerOverlayEl.classList.add('hidden');
    }
  }

  public updateCutscene(snap: CutsceneHudSnapshot): void {
    if (!snap.active) return;
    this.csChapterEl.textContent = snap.chapterLabel || 'САНТА-ВЕРА';
    this.csShotEl.textContent = `КАДР ${snap.shotIndex} / ${snap.totalShots}`;
    this.csProgFillEl.style.width = `${Math.round(snap.progress * 100)}%`;

    if (snap.titleCard) {
      this.csTitleWrapEl.classList.remove('hidden');
      this.csTitleMainEl.textContent = snap.titleCard;
      this.csTitleSubEl.textContent = snap.titleSub;
    } else {
      this.csTitleWrapEl.classList.add('hidden');
    }

    if (snap.subtitle) {
      const p = snap.speaker ? PORTRAITS[snap.speaker] ?? PORTRAITS.mateo : null;
      this.csSubWrapEl.innerHTML = `
        ${p ? `<div class="cs-avatar" style="background:${p.bg}; border-color:${p.accent}">${p.svg}</div>` : ''}
        <div class="cs-sub-text-col">
          ${
            snap.speakerName
              ? `<div class="cs-speaker" style="color:${p?.accent ?? '#fbbf24'}">${snap.speakerName} <span>• ${snap.speakerRole}</span> <span class="voice-eq" title="Озвучка персонажа"><i></i><i></i><i></i></span></div>`
              : ''
          }
          <div class="cs-line">${snap.subtitle}</div>
        </div>
      `;
    } else {
      this.csSubWrapEl.innerHTML = '';
    }
  }

  public triggerDoorFade(onMidpoint: () => void): void {
    this.doorFadeEl.classList.add('active');
    setTimeout(() => {
      onMidpoint();
      setTimeout(() => {
        this.doorFadeEl.classList.remove('active');
      }, 90);
    }, 170);
  }

  public setIndoorBanner(building: InteractiveBuildingDef | null): void {
    if (!building) {
      this.indoorBannerEl.classList.add('hidden');
      return;
    }
    this.indoorBannerEl.classList.remove('hidden');
    this.indoorTitleEl.textContent = `${building.icon} ${building.name} — подходи к маркерам [E] или иди к зелёной двери ВЫХОД`;
  }

  public openInterior(
    building: InteractiveBuildingDef,
    state: {
      cash: number;
      unlockedWeapons: Set<WeaponId>;
      ownedBusinesses: Set<string>;
      ownedOutfits: Set<OutfitStyleId>;
      activeOutfit: OutfitStyleId;
      hasPetDog: boolean;
      hasStoryBook?: boolean;
      inVehicle: boolean;
      wantedLevel: number;
      fat?: number;
      muscle?: number;
      gymTank?: boolean;
      physiqueLabel?: string;
      physiqueBuffs?: string[];
      physiqueDebuffs?: string[];
    }
  ): void {
    this.activeInteriorBuilding = building;
    this.interiorMessage = '';
    this.lastCash = state.cash;
    this.lastUnlocked = state.unlockedWeapons;
    this.lastOwnedBusinesses = state.ownedBusinesses;
    this.lastOwnedOutfits = state.ownedOutfits;
    this.lastActiveOutfit = state.activeOutfit;
    this.lastHasDog = state.hasPetDog;
    if (state.hasStoryBook !== undefined) this.lastHasStoryBook = state.hasStoryBook;
    this.lastInVehicle = state.inVehicle;
    this.lastWantedLevel = state.wantedLevel;
    if (state.fat !== undefined) this.lastFat = state.fat;
    if (state.muscle !== undefined) this.lastMuscle = state.muscle;
    if (state.gymTank !== undefined) this.lastGymTank = state.gymTank;
    if (state.physiqueLabel !== undefined) this.lastPhysiqueLabel = state.physiqueLabel;
    if (state.physiqueBuffs !== undefined) this.lastPhysiqueBuffs = state.physiqueBuffs;
    if (state.physiqueDebuffs !== undefined) this.lastPhysiqueDebuffs = state.physiqueDebuffs;
    this.renderInterior();
  }

  public closeInterior(): void {
    this.activeInteriorBuilding = null;
    this.interiorModalEl.classList.add('hidden');
  }

  public refreshInteriorState(state: {
    cash: number;
    unlockedWeapons: Set<WeaponId>;
    ownedBusinesses: Set<string>;
    ownedOutfits: Set<OutfitStyleId>;
    activeOutfit: OutfitStyleId;
    hasPetDog: boolean;
    hasStoryBook?: boolean;
    inVehicle: boolean;
    wantedLevel: number;
    fat?: number;
    muscle?: number;
    gymTank?: boolean;
    physiqueLabel?: string;
    physiqueBuffs?: string[];
    physiqueDebuffs?: string[];
  }): void {
    this.lastCash = state.cash;
    this.lastUnlocked = state.unlockedWeapons;
    this.lastOwnedBusinesses = state.ownedBusinesses;
    this.lastOwnedOutfits = state.ownedOutfits;
    this.lastActiveOutfit = state.activeOutfit;
    this.lastHasDog = state.hasPetDog;
    if (state.hasStoryBook !== undefined) this.lastHasStoryBook = state.hasStoryBook;
    this.lastInVehicle = state.inVehicle;
    this.lastWantedLevel = state.wantedLevel;
    if (state.fat !== undefined) this.lastFat = state.fat;
    if (state.muscle !== undefined) this.lastMuscle = state.muscle;
    if (state.gymTank !== undefined) this.lastGymTank = state.gymTank;
    if (state.physiqueLabel !== undefined) this.lastPhysiqueLabel = state.physiqueLabel;
    if (state.physiqueBuffs !== undefined) this.lastPhysiqueBuffs = state.physiqueBuffs;
    if (state.physiqueDebuffs !== undefined) this.lastPhysiqueDebuffs = state.physiqueDebuffs;
    if (this.activeInteriorBuilding) this.renderInterior();
  }

  private renderInterior(): void {
    const b = this.activeInteriorBuilding;
    if (!b) return;

    this.interiorHeaderEl.innerHTML = `
      <div class="int-head-left">
        <span class="int-icon" style="border-color:${b.color}; color:${b.color}">${b.icon}</span>
        <div>
          <div class="int-district" style="color:${b.color}">${b.district}</div>
          <div class="int-title">${b.name}</div>
          <div class="int-sub">${b.subtitle}</div>
        </div>
      </div>
      <div class="int-head-right">
        <div class="int-cash">$${Math.floor(this.lastCash).toLocaleString('en-US')}</div>
        <button id="btn-close-interior" class="phone-close">✕ Выйти</button>
      </div>
    `;
    this.interiorHeaderEl.querySelector('#btn-close-interior')!.addEventListener('click', () => this.cb.onCloseInterior());

    let content = '';
    const msgBanner = this.interiorMessage
      ? `<div class="int-feedback">${this.interiorMessage}</div>`
      : '';

    if (b.type === 'safehouse') {
      content = `
        <div class="int-section-title">Отдых и время суток (Сохраняет игру и восстанавливает 100% HP)</div>
        <div class="phone-list">
          <div class="shop-row">
            <div><div class="shop-name">🛏 Поспать (+8 часов)</div><div class="shop-desc">Плавный переход ко следующему времени суток, полное лечение и автосохранение</div></div>
            <button class="btn-mini btn-accent" data-int-act="sleep_8h">Поспать</button>
          </div>
          <div class="shop-row">
            <div><div class="shop-name">🌅 Встать на рассвете (06:30) / 🌇 До заката (18:45) / 🌙 До ночи (22:30)</div><div class="shop-desc">Выбери атмосферу города перед следующей миссией</div></div>
            <div style="display:flex;gap:6px">
              <button class="btn-mini btn-muted" data-int-act="sleep_to" data-payload="6.5">Утро</button>
              <button class="btn-mini btn-muted" data-int-act="sleep_to" data-payload="18.75">Закат</button>
              <button class="btn-mini btn-muted" data-int-act="sleep_to" data-payload="22.5">Ночь</button>
            </div>
          </div>
          <div class="shop-row">
            <div><div class="shop-name">🐕 Пёс-компаньон «Рекс»</div><div class="shop-desc">Ваш верный охранник в Морро-Сол</div></div>
            <button class="btn-mini ${this.lastHasDog ? 'btn-muted' : 'btn-accent'}" data-int-act="adopt_dog">${this.lastHasDog ? '✓ Уже с вами' : 'Приютить $800'}</button>
          </div>
        </div>
        <div class="int-section-title" style="margin-top:14px">Быстрая смена протагониста</div>
        <div class="preset-grid">
          ${PROTAGONIST_ORDER.map(
            (pid) =>
              `<button class="btn-mini btn-muted" data-int-act="switch_hero" data-payload="${pid}">${PROTAGONISTS[pid].name}</button>`
          ).join('')}
        </div>
      `;
    } else if (b.type === 'gunshop') {
      const gunItems: { id: string; name: string; desc: string; price: number; owned?: boolean }[] = [
        { id: 'pistol', name: WEAPONS.pistol.name, desc: 'Надёжный 9мм пистолет (+90 патр.)', price: WEAPONS.pistol.price, owned: this.lastUnlocked.has('pistol') },
        { id: 'smg', name: WEAPONS.smg.name, desc: 'Скорострельный ПП (+160 патр.)', price: WEAPONS.smg.price, owned: this.lastUnlocked.has('smg') },
        { id: 'rifle', name: WEAPONS.rifle.name, desc: 'Штурмовая винтовка (+150 патр.)', price: WEAPONS.rifle.price, owned: this.lastUnlocked.has('rifle') },
        { id: 'grenade', name: WEAPONS.grenade.name, desc: 'Осколочные гранаты (+5 шт.)', price: WEAPONS.grenade.price },
        { id: 'ammo', name: 'Полный боекомплект (все слоты)', desc: 'Максимальный запас патронов для всего оружия', price: 350 },
        { id: 'armor', name: 'Тяжёлый кевларовый жилет (+100%)', desc: 'Поглощает 72% урона от пуль', price: 420 },
      ];
      content = `
        <div class="phone-list">
          ${gunItems
            .map(
              (it) => `
              <div class="shop-row">
                <div><div class="shop-name">${it.name}</div><div class="shop-desc">${it.desc}</div></div>
                <button class="btn-mini btn-accent" data-int-act="buy_shop" data-payload="${it.id}">${it.owned ? 'Докупить патр.' : `$${it.price}`}</button>
              </div>
            `
            )
            .join('')}
        </div>
      `;
    } else if (b.type === 'supermarket') {
      content = `
        <div class="phone-list">
          <div class="shop-row">
            <div><div class="shop-name">☕ Эспрессо «Санта-Вера»</div><div class="shop-desc">+50% к шкале способности героя и +15 HP</div></div>
            <button class="btn-mini btn-accent" data-int-act="buy_food" data-payload="coffee">$40</button>
          </div>
          <div class="shop-row">
            <div><div class="shop-name">⚡ Энергетик «Неон-Шок»</div><div class="shop-desc">100% шкала способности героя и +25 HP</div></div>
            <button class="btn-mini btn-accent" data-int-act="buy_food" data-payload="energy">$90</button>
          </div>
          <div class="shop-row">
            <div><div class="shop-name">🥪 Горячий ланч-бокс</div><div class="shop-desc">Восстанавливает +65 здоровья</div></div>
            <button class="btn-mini btn-accent" data-int-act="buy_food" data-payload="meal">$120</button>
          </div>
          <div class="shop-row">
            <div><div class="shop-name">🩹 Дорожная аптечка</div><div class="shop-desc">Полное восстановление 100% HP</div></div>
            <button class="btn-mini btn-accent" data-int-act="buy_food" data-payload="medkit">$220</button>
          </div>
          <div class="shop-row" style="border-color:rgba(239,68,68,0.45); background:rgba(239,68,68,0.08)">
            <div><div class="shop-name" style="color:#f87171">💥 ОГРАБИТЬ КАССУ МАГАЗИНА</div><div class="shop-desc">Быстрая наличка (+$550–$950), но мгновенно сработает тревога VERA-ID ★★!</div></div>
            <button class="btn-mini btn-danger" data-int-act="rob_store" data-payload="${b.id}">Ограбить!</button>
          </div>
        </div>
      `;
    } else if (b.type === 'boutique') {
      content = `
        <div class="int-section-title">Примерь и смени 3D-костюм своего героя в реальном времени:</div>
        <div class="phone-list">
          ${OUTFIT_ORDER.map((oid) => {
            const st = OUTFIT_STYLES[oid];
            const owned = this.lastOwnedOutfits.has(oid);
            const active = this.lastActiveOutfit === oid;
            return `
              <div class="shop-row" style="${active ? 'border-color:#e879f9;background:rgba(232,121,249,0.12)' : ''}">
                <div>
                  <div class="shop-name" style="color:${st.accent}">${st.name} ${active ? '✓ НАДЕТО' : ''}</div>
                  <div class="shop-desc">${st.desc}</div>
                </div>
                <button class="btn-mini ${active ? 'btn-muted' : 'btn-accent'}" data-int-act="buy_outfit" data-payload="${oid}">
                  ${active ? 'Надето' : owned ? 'Надеть' : `$${st.price}`}
                </button>
              </div>
            `;
          }).join('')}
        </div>
      `;
    } else if (b.type === 'dealership') {
      const cars: { type: VehicleType; name: string; desc: string; price: number }[] = [
        { type: 'sedan', name: 'Вера-Седан 24', desc: 'Комфортный городской седан — подача прямо к салону', price: 600 },
        { type: 'suv', name: 'Титан 4x4', desc: 'Тяжёлый внедорожник с усиленной броней кузова', price: 950 },
        { type: 'sports', name: 'Аврора GT Turbo', desc: 'Легендарное купе с нитро и неоновой подсветкой', price: 1400 },
        { type: 'van', name: 'Бронефургон «Гром»', desc: 'Максимальная прочность 460 HP для штурмов', price: 1800 },
        { type: 'sub', name: '🌊 Катер-субмарина «Нептун-7»', desc: 'Швартуется у Пирса Сол-Бич — ходи по океану к островам!', price: 2000 },
        { type: 'hovercar', name: '🏁 Классик-купе «Вера GT»', desc: 'Сбалансированный гран-турер с полосами, отличным держаком и тягой', price: 1900 },
        { type: 'muscle', name: '🔥 Маслкар «Валькирия V8»', desc: 'Хромированный нагнетатель, рёв V8 и дикий дрифт-характер', price: 1650 },
        { type: 'moto', name: '🏍️ Кибербайк «Вайпер-900»', desc: 'Сверхманевренный спортбайк с глубоким наклоном в поворотах', price: 1250 },
        { type: 'supercar', name: '⚡ Гиперкар «Солярис Apex»', desc: 'Рекордная максималка, активное антикрыло и неоновый V12', price: 3200 },
        { type: 'monster', name: '🛻 Монстр-трак «Голиаф 6x6»', desc: 'Шестиколёсный броневездеход — сносит баррикады на пути!', price: 2900 },
      ];
      content = `
        <div class="phone-list">
          ${cars
            .map(
              (c) => `
              <div class="shop-row">
                <div><div class="shop-name">${c.name}</div><div class="shop-desc">${c.desc}</div></div>
                <button class="btn-mini btn-accent" data-int-act="buy_car" data-payload="${c.type}">$${c.price.toLocaleString('en-US')}</button>
              </div>
            `
            )
            .join('')}
        </div>
      `;
    } else if (b.type === 'casino') {
      const owned = this.lastOwnedBusinesses.has('sol_casino');
      content = `
        <div class="phone-list">
          <div class="shop-row">
            <div>
              <div class="shop-name">🎡 Европейская рулетка (ставка $500)</div>
              <div class="shop-desc">Красное / Чёрное (x2) или Зелёный Zero (x8)!</div>
            </div>
            <div style="display:flex;gap:5px">
              <button class="btn-mini" style="background:#dc2626;color:#fff" data-int-act="casino_bet" data-payload="red:500">Красн.</button>
              <button class="btn-mini" style="background:#1e293b;color:#fff" data-int-act="casino_bet" data-payload="black:500">Чёрн.</button>
              <button class="btn-mini" style="background:#16a34a;color:#fff" data-int-act="casino_bet" data-payload="zero:500">0 (x8)</button>
            </div>
          </div>
          <div class="shop-row">
            <div>
              <div class="shop-name">💎 VIP-рулетка хайроллеров (ставка $1,500)</div>
              <div class="shop-desc">Большие ставки — до $12,000 за один спин!</div>
            </div>
            <div style="display:flex;gap:5px">
              <button class="btn-mini" style="background:#dc2626;color:#fff" data-int-act="casino_bet" data-payload="red:1500">Красн.</button>
              <button class="btn-mini" style="background:#1e293b;color:#fff" data-int-act="casino_bet" data-payload="black:1500">Чёрн.</button>
              <button class="btn-mini" style="background:#16a34a;color:#fff" data-int-act="casino_bet" data-payload="zero:1500">0 (x8)</button>
            </div>
          </div>
          <div class="shop-row">
            <div>
              <div class="shop-name">🎰 Автомат «Тройная семёрка 777» ($300)</div>
              <div class="shop-desc">Крути барабан — Джекпот 7-7-7 приносит $3,000!</div>
            </div>
            <button class="btn-mini btn-accent" data-int-act="play_slots" data-payload="300">Крутить ($300)</button>
          </div>
          <div class="shop-row">
            <div><div class="shop-name">🏛 Купить долю в Казино «Сол-Бич Палас»</div><div class="shop-desc">Пассивный доход +$1,850 каждые 20 сек</div></div>
            <button class="btn-mini ${owned ? 'btn-muted' : 'btn-accent'}" data-int-act="buy_biz" data-payload="sol_casino">${owned ? '✓ В собственности' : '$11,000'}</button>
          </div>
        </div>
      `;
    } else if (b.type === 'club') {
      const owned = this.lastOwnedBusinesses.has('club_mirage');
      const hasBook = this.lastHasStoryBook;
      content = `
        <div class="phone-list">
          <div class="shop-row" style="border-color:rgba(250,204,21,0.45); background:rgba(250,204,21,0.08)">
            <div>
              <div class="shop-name" style="color:#fde047">📖 Книга с сюжетом «Хроники Санта-Веры»</div>
              <div class="shop-desc">${hasBook ? 'Книга уже у тебя! Читай полный сюжет, досье героев и тайны города (или жми [B])' : 'Попросить у бармена тайную книгу с сюжетом всех 3 актов, досье и секретами (Бесплатно!)'}</div>
            </div>
            <button class="btn-mini btn-accent" style="background:linear-gradient(135deg,#f59e0b,#eab308);color:#0f172a" data-int-act="club_story_book">${hasBook ? '📖 Читать' : '📖 Взять книгу'}</button>
          </div>
          <div class="shop-row">
            <div><div class="shop-name">🍸 Неоновый коктейль «Мираж»</div><div class="shop-desc">+50 HP и +65% к способности героя</div></div>
            <button class="btn-mini btn-accent" data-int-act="buy_food" data-payload="cocktail">$80</button>
          </div>
          <div class="shop-row">
            <div><div class="shop-name">🗣 Поговорить с барменом (Слухи Санта-Веры)</div><div class="shop-desc">Узнать секреты карты, локации и советы по городу</div></div>
            <button class="btn-mini btn-muted" data-int-act="club_rumor">Узнать инсайд</button>
          </div>
          <div class="shop-row">
            <div><div class="shop-name">💎 Купить Ночной клуб «Мираж»</div><div class="shop-desc">Пассивный доход +$650 каждые 20 сек</div></div>
            <button class="btn-mini ${owned ? 'btn-muted' : 'btn-accent'}" data-int-act="buy_biz" data-payload="club_mirage">${owned ? '✓ В собственности' : '$4,500'}</button>
          </div>
        </div>
      `;
    } else if (b.type === 'cafe') {
      content = `
        <div class="phone-list">
          <div class="shop-row">
            <div><div class="shop-name">☕ Пляжный эспрессо</div><div class="shop-desc">+45% заряда способности и +20 HP</div></div>
            <button class="btn-mini btn-accent" data-int-act="buy_food" data-payload="coffee">$35</button>
          </div>
          <div class="shop-row">
            <div><div class="shop-name">🌮 Фирменные тако «Сол-Бич»</div><div class="shop-desc">Свежайший улов с пирса (+60 HP)</div></div>
            <button class="btn-mini btn-accent" data-int-act="buy_food" data-payload="taco">$75</button>
          </div>
          <div class="shop-row">
            <div><div class="shop-name">🍹 Смузи «Золотой закат»</div><div class="shop-desc">Полное восстановление 100% HP и +50% способности</div></div>
            <button class="btn-mini btn-accent" data-int-act="buy_food" data-payload="smoothie">$110</button>
          </div>
        </div>
      `;
    } else if (b.type === 'fastfood') {
      const fatPct = Math.round(this.lastFat);
      const musPct = Math.round(this.lastMuscle);
      const modsHtml = [
        ...this.lastPhysiqueBuffs.map((t) => `<span class="phys-tag buff">${t}</span>`),
        ...this.lastPhysiqueDebuffs.map((t) => `<span class="phys-tag debuff">${t}</span>`),
      ].join('');
      content = `
        <div class="physique-card">
          <div class="phys-head">
            <span class="phys-title">Телосложение: <b>${this.lastPhysiqueLabel}</b></span>
            <span class="phys-hint">${fatPct >= 45 ? '⚠️ Живот вырос — действуют дебафы! Иди в качалку!' : 'Переедание увеличивает 3D-живот и даёт дебафы'}</span>
          </div>
          <div class="phys-bars">
            <div class="phys-bar-item">
              <div class="phys-bar-label"><span>🍔 Живот (Жир)</span><b>${fatPct}%</b></div>
              <div class="phys-track"><div class="phys-fill fat" style="width:${fatPct}%"></div></div>
            </div>
            <div class="phys-bar-item">
              <div class="phys-bar-label"><span>💪 Мышцы</span><b>${musPct}%</b></div>
              <div class="phys-track"><div class="phys-fill muscle" style="width:${musPct}%"></div></div>
            </div>
          </div>
          ${modsHtml ? `<div class="phys-tags">${modsHtml}</div>` : ''}
        </div>
        <div class="phone-list">
          <div class="shop-row">
            <div><div class="shop-name">🥗 Фитнес-салат «Санта-Вера»</div><div class="shop-desc">+30 HP • -3% жира, +1% мышц (лёгкий перекус без вреда фигуре)</div></div>
            <button class="btn-mini btn-accent" data-int-act="fastfood_eat" data-payload="salad">$25</button>
          </div>
          <div class="shop-row">
            <div><div class="shop-name">🌯 Стрит-ролл с курицей</div><div class="shop-desc">+55 HP • +7% к животу (сытно и умеренно)</div></div>
            <button class="btn-mini btn-accent" data-int-act="fastfood_eat" data-payload="wrap">$30</button>
          </div>
          <div class="shop-row">
            <div><div class="shop-name">🍔 Двойной Мега-Бургер Комбо</div><div class="shop-desc">+85 HP • +16% к животу (быстро растёт пузо!)</div></div>
            <button class="btn-mini btn-accent" data-int-act="fastfood_eat" data-payload="burger_combo">$35</button>
          </div>
          <div class="shop-row" style="border-color:rgba(249,115,22,0.55)">
            <div><div class="shop-name">🍗 Ведро «Монстр-Чикен XXL» + Фри</div><div class="shop-desc">100% HP • +26% к животу! (Осторожно: жёсткое переедание и дебафы!)</div></div>
            <button class="btn-mini btn-accent" data-int-act="fastfood_eat" data-payload="xxl_bucket">$50</button>
          </div>
          <div class="shop-row">
            <div><div class="shop-name">🥤 Мега-Шейк + Пончики</div><div class="shop-desc">+40 HP, +35% Адреналина • +14% к животу</div></div>
            <button class="btn-mini btn-accent" data-int-act="fastfood_eat" data-payload="shake_donuts">$25</button>
          </div>
        </div>
      `;
    } else if (b.type === 'gym') {
      const fatPct = Math.round(this.lastFat);
      const musPct = Math.round(this.lastMuscle);
      const modsHtml = [
        ...this.lastPhysiqueBuffs.map((t) => `<span class="phys-tag buff">${t}</span>`),
        ...this.lastPhysiqueDebuffs.map((t) => `<span class="phys-tag debuff">${t}</span>`),
      ].join('');
      content = `
        <div class="physique-card gym">
          <div class="phys-head">
            <span class="phys-title">Форма бойца: <b>${this.lastPhysiqueLabel}</b></span>
            <span class="phys-hint">Тренируйся сам на тренажёрах БЕСПЛАТНО — растут 3D-мышцы (грудь, плечи, бицепсы, пресс, V-спина), сила удара (+115%) и HP (+50)!</span>
          </div>
          <div class="phys-bars">
            <div class="phys-bar-item">
              <div class="phys-bar-label"><span>💪 Мышцы (Бафы)</span><b>${musPct}%</b></div>
              <div class="phys-track"><div class="phys-fill muscle" style="width:${musPct}%"></div></div>
            </div>
            <div class="phys-bar-item">
              <div class="phys-bar-label"><span>🍔 Живот (Дебафы)</span><b>${fatPct}%</b></div>
              <div class="phys-track"><div class="phys-fill fat" style="width:${fatPct}%"></div></div>
            </div>
          </div>
          ${modsHtml ? `<div class="phys-tags">${modsHtml}</div>` : '<div class="phys-tags"><span class="phys-tag">Нет активных бафов/дебафов — выбирай тренажёр и качайся!</span></div>'}
        </div>
        <div class="phone-list">
          <div class="shop-row" style="border-color:rgba(16,185,129,0.55)">
            <div><div class="shop-name">🏋️ Жим штанги лёжа (Масса и Сила)</div><div class="shop-desc">Ложишься на скамью и сам жмёшь 3D-штангу • +Мышцы за каждый повтор, растёт грудь и плечи!</div></div>
            <button class="btn-mini btn-accent" data-int-act="gym_train" data-payload="bench">Тренироваться</button>
          </div>
          <div class="shop-row">
            <div><div class="shop-name">💪 Тяжёлые гантели на бицепс</div><div class="shop-desc">Поднимаешь парные 3D-гантели перед зеркалом • Качает бицепсы, предплечья и силу удара!</div></div>
            <button class="btn-mini btn-accent" data-int-act="gym_train" data-payload="dumbbells">Тренироваться</button>
          </div>
          <div class="shop-row">
            <div><div class="shop-name">🏃 Беговая дорожка (Кардио)</div><div class="shop-desc">Реальный бег с контролем темпа • Быстро сжигает живот и заряжает адреналин!</div></div>
            <button class="btn-mini btn-accent" data-int-act="gym_train" data-payload="treadmill">Тренироваться</button>
          </div>
          <div class="shop-row">
            <div><div class="shop-name">🥊 Боксёрская груша (Комбо-серии)</div><div class="shop-desc">Надеваешь боксёрские перчатки и бьёшь 4-ударные серии по груше • Сила + Адреналин!</div></div>
            <button class="btn-mini btn-accent" data-int-act="gym_train" data-payload="boxing">Тренироваться</button>
          </div>
          <div class="shop-row" style="border-color:rgba(56,189,248,0.45)">
            <div><div class="shop-name">👕 Спортивная майка-борцовка (Показать мышцы в городе)</div><div class="shop-desc">${this.lastGymTank ? 'Надета — открыты накачанные плечи, бицепсы и трицепсы!' : 'Переодевает героя в спорт-майку без рукавов (бесплатно)'}</div></div>
            <button class="btn-mini ${this.lastGymTank ? 'btn-muted' : 'btn-accent'}" data-int-act="gym_tank_toggle">${this.lastGymTank ? 'Надеть куртку' : 'Надеть майку'}</button>
          </div>
        </div>
      `;
    } else if (b.type === 'tuning') {
      const colors = [
        { name: 'Алый неон', hex: '0xff2a6d', css: '#ff2a6d' },
        { name: 'Кибер-циан', hex: '0x05d9e8', css: '#05d9e8' },
        { name: 'Золото Сол-Бич', hex: '0xfbbf24', css: '#fbbf24' },
        { name: 'Ультрафиолет', hex: '0xa855f7', css: '#a855f7' },
        { name: 'Белый перламутр', hex: '0xf8fafc', css: '#f8fafc' },
        { name: 'Чёрный стелс', hex: '0x111827', css: '#1e293b' },
      ];
      content = `
        <div class="phone-list">
          <div class="shop-row">
            <div><div class="shop-name">🔧 Капитальный ремонт + сброс VERA-ID (0★)</div><div class="shop-desc">${this.lastInVehicle ? 'Восстанавливает 100% прочности авто и снимает розыск' : 'Заезжай внутрь прямо на машине!'}</div></div>
            <button class="btn-mini ${this.lastInVehicle ? 'btn-accent' : 'btn-muted'}" data-int-act="tune_repair">$300</button>
          </div>
        </div>
        <div class="int-section-title" style="margin-top:14px">Покрасочная камера ($150 — выбери цвет кузова):</div>
        <div class="paint-grid">
          ${colors
            .map(
              (c) =>
                `<button class="btn-mini paint-swatch" style="background:${c.css}; color:${c.hex === '0xf8fafc' || c.hex === '0xfbbf24' ? '#090d16' : '#fff'}" data-int-act="tune_paint" data-payload="${c.hex}">${c.name}</button>`
            )
            .join('')}
        </div>
      `;
    } else if (b.type === 'bank') {
      const owned = this.lastOwnedBusinesses.has('vera_exchange');
      const passive = BUSINESSES.filter((bz) => this.lastOwnedBusinesses.has(bz.id)).reduce(
        (s, bz) => s + bz.incomePerTick,
        0
      );
      content = `
        <div class="shop-balance">Пассивный доход империи: <b style="color:#38bdf8">+$${passive.toLocaleString('en-US')} / 20 сек</b></div>
        <div class="phone-list">
          <div class="shop-row">
            <div><div class="shop-name">⚖ Оплатить штрафы VERA-ID (-2★ розыска)</div><div class="shop-desc">Легальное закрытие протоколов «Центуриона» (сейчас розыск: ${this.lastWantedLevel}★)</div></div>
            <button class="btn-mini ${this.lastWantedLevel > 0 ? 'btn-accent' : 'btn-muted'}" data-int-act="bank_bribe">$600</button>
          </div>
          <div class="shop-row">
            <div><div class="shop-name">💹 Офшорный узел «VeraEx»</div><div class="shop-desc">Инвестиция в крипто-узел Даунтауна (+$1,150 каждые 20 сек)</div></div>
            <button class="btn-mini ${owned ? 'btn-muted' : 'btn-accent'}" data-int-act="buy_biz" data-payload="vera_exchange">${owned ? '✓ В собственности' : '$7,500'}</button>
          </div>
        </div>
      `;
    } else if (b.type === 'hospital') {
      content = `
        <div class="phone-list">
          <div class="shop-row">
            <div><div class="shop-name">🩺 Полное обследование и лечение</div><div class="shop-desc">Восстанавливает здоровье до 100%</div></div>
            <button class="btn-mini btn-accent" data-int-act="buy_food" data-payload="medkit">$150</button>
          </div>
          <div class="shop-row">
            <div><div class="shop-name">💉 Укол адреналина</div><div class="shop-desc">Полностью заряжает шкалу спецспособности героя (100%)</div></div>
            <button class="btn-mini btn-accent" data-int-act="buy_food" data-payload="energy">$180</button>
          </div>
        </div>
      `;
    }

    this.interiorBodyEl.innerHTML = msgBanner + content;
    this.interiorBodyEl.querySelectorAll('[data-int-act]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const el = btn as HTMLElement;
        const res = this.cb.onInteriorAction(el.dataset.intAct!, el.dataset.payload);
        if (typeof res === 'string' && res) {
          this.interiorMessage = res;
        }
        setTimeout(() => {
          if (this.activeInteriorBuilding) this.renderInterior();
        }, 30);
      });
    });
  }

  public updateGymWorkoutHud(snap: GymWorkoutHudSnapshot | null): void {
    if (!snap || !snap.active) {
      this.gymWorkoutEl.classList.add('hidden');
      return;
    }
    this.gymWorkoutEl.classList.remove('hidden');
    this.gymTitleEl.textContent = snap.title;
    this.gymMetricEl.textContent = `${snap.metricLabel}: ${snap.metricValue}`;
    this.gymComboEl.textContent = `ПАМП ×${snap.combo}`;
    this.gymComboEl.classList.toggle('hot', snap.combo >= 2);
    this.gymFeedbackEl.textContent = snap.feedback;
    this.gymFeedbackEl.style.color = snap.feedbackColor;

    const progPct = Math.round(Math.max(0, Math.min(1, snap.progress)) * 100);
    const stamPct = Math.round(Math.max(0, Math.min(100, snap.stamina)));
    this.gymProgressFillEl.style.width = `${progPct}%`;
    this.gymStaminaFillEl.style.width = `${stamPct}%`;
    this.gymStaminaFillEl.classList.toggle('exhausted', snap.exhausted);

    const mPct = Math.round(snap.muscle);
    const fPct = Math.round(snap.fat);
    this.gymMuscleValEl.textContent =
      snap.muscleGained >= 0.5 ? `${mPct}% (+${snap.muscleGained.toFixed(1)}%)` : `${mPct}%`;
    this.gymMuscleFillEl.style.width = `${mPct}%`;
    this.gymFatValEl.textContent =
      snap.fatBurned >= 0.5 ? `${fPct}% (-${snap.fatBurned.toFixed(1)}%)` : `${fPct}%`;
    this.gymFatFillEl.style.width = `${fPct}%`;

    this.gymPumpBtnEl.textContent = snap.exhausted ? '😮‍💨 ПЕРЕДЫШКА...' : snap.actionLabel;
    this.gymPumpBtnEl.disabled = snap.exhausted;
    this.gymWeightBtnEl.textContent = `⚖️ ${snap.weightLabel} [Q]`;
  }

  public updateHud(data: {
    cash: number;
    hp: number;
    maxHp: number;
    armor: number;
    maxArmor: number;
    protagonist: ProtagonistId;
    unlockedProtagonists?: Set<ProtagonistId>;
    specialMeter: number;
    specialActive: boolean;
    wantedLevel: number;
    wantedCooling: boolean;
    wantedInfo?: WantedHudState;
    physique?: {
      fat: number;
      muscle: number;
      gymTank?: boolean;
      statusLabel: string;
      buffs: string[];
      debuffs: string[];
    };
    clock: string;
    timePhaseLabel: string;
    districtName: string;
    districtAccent: string;
    weapon: WeaponId;
    unlockedWeapons: Set<WeaponId>;
    ammo: Record<WeaponId, number>;
    inVehicle: boolean;
    vehicleName: string;
    vehicleExtraHint: string;
    speedKmh: number;
    nitro: number;
    radioStationName: string;
    radioAccent: string;
    interactPrompt: string;
    damageFlash: number;
    missionHud: MissionHudState;
    sideActivityText: string;
    sideActivitySub: string;
    sideTimer: number | null;
    completedMissions: Set<number>;
    completedSideMissions: Set<PostStoryMissionId>;
    activeSideMissionId: PostStoryMissionId | null;
    collectedBriefcases: Set<number>;
    freeRoamMode: boolean;
    ownedBusinesses: Set<string>;
    hasPetDog: boolean;
    squadCount?: number;
    timePreset: TimePreset;
    weather: WeatherType;
    muted: boolean;
    showCrosshair: boolean;
  }): void {
    this.lastCash = data.cash;
    this.lastCompleted = data.completedMissions;
    this.lastCompletedSideMissions = data.completedSideMissions;
    this.lastActiveSideMissionId = data.activeSideMissionId;
    this.lastCollectedBriefcases = data.collectedBriefcases;
    this.lastFreeRoamMode = data.freeRoamMode;
    this.lastUnlocked = data.unlockedWeapons;
    this.lastOwnedBusinesses = data.ownedBusinesses;
    this.lastHasDog = data.hasPetDog;
    this.lastSquadCount = data.squadCount ?? 0;
    this.lastTimePreset = data.timePreset;
    this.lastWeather = data.weather;
    this.lastActiveMissionId = data.missionHud.activeMission?.id ?? null;
    this.lastMuted = data.muted;
    this.lastInVehicle = data.inVehicle;
    this.lastWantedLevel = data.wantedLevel;
    if (data.physique) {
      this.lastFat = data.physique.fat;
      this.lastMuscle = data.physique.muscle;
      if (data.physique.gymTank !== undefined) this.lastGymTank = data.physique.gymTank;
      this.lastPhysiqueLabel = data.physique.statusLabel;
      this.lastPhysiqueBuffs = data.physique.buffs;
      this.lastPhysiqueDebuffs = data.physique.debuffs;
      const pKey = `${Math.round(this.lastFat)}|${Math.round(this.lastMuscle)}|${this.lastPhysiqueBuffs.length}|${this.lastPhysiqueDebuffs.length}`;
      if (pKey !== (this.domCache as Record<string, string>).physique) {
        (this.domCache as Record<string, string>).physique = pKey;
        const f = Math.round(this.lastFat);
        const m = Math.round(this.lastMuscle);
        const fCls = f >= 50 ? 'debuff' : f >= 28 ? 'warn' : '';
        const mCls = m >= 35 ? 'buff' : '';
        const tagHtml = [
          ...this.lastPhysiqueBuffs.slice(0, 2).map((t) => `<span class="phys-mini buff">${t}</span>`),
          ...this.lastPhysiqueDebuffs.slice(0, 2).map((t) => `<span class="phys-mini debuff">${t}</span>`),
        ].join('');
        this.physiqueHudEl.innerHTML = `
          <div class="phys-mini-stats">
            <span class="phys-mini ${fCls}">🍔 ${f}%</span>
            <span class="phys-mini ${mCls}">💪 ${m}%</span>
            ${tagHtml}
          </div>
        `;
      }
    }

    const cashVal = Math.floor(data.cash);
    const cashKey = `${cashVal}`;
    if (cashKey !== this.domCache.cash) {
      this.domCache.cash = cashKey;
      this.cashEl.textContent = `$${cashVal.toLocaleString('en-US').padStart(6, '0')}`;
    }

    const veraKey = data.wantedLevel >= 4 ? 'd' : data.wantedLevel > 0 ? 'w' : 'c';
    if (veraKey !== this.domCache.veraStatus) {
      this.domCache.veraStatus = veraKey;
      if (veraKey === 'd') {
        this.veraIdEl.textContent = 'СТАТУС: ОБЛАВА';
        this.veraIdEl.className = 'hud-vera-id danger';
      } else if (veraKey === 'w') {
        this.veraIdEl.textContent = 'СТАТУС: РОЗЫСК';
        this.veraIdEl.className = 'hud-vera-id warn';
      } else {
        this.veraIdEl.textContent = 'СТАТУС: ЧИСТ';
        this.veraIdEl.className = 'hud-vera-id clean';
      }
    }

    const starsKey = `${data.wantedLevel}|${data.wantedCooling ? 1 : 0}`;
    if (starsKey !== this.domCache.stars) {
      this.domCache.stars = starsKey;
      let starsHtml = '';
      for (let i = 1; i <= 6; i++) {
        const lit = i <= data.wantedLevel;
        const cls = lit ? (data.wantedCooling ? 'star lit cooling' : 'star lit active') : 'star';
        starsHtml += `<span class="${cls}">★</span>`;
      }
      this.starsEl.innerHTML = starsHtml;
    }

    // Smart Police / Realistic Wanted HUD Status Panel (dirty-cached to eliminate 60fps DOM churn!)
    const wi = data.wantedInfo;
    this.lastWantedInfo = wi ?? null;
    const dc = this.domCache as Record<string, string>;

    if (wi && wi.stars > 0) {
      if (dc.wantedVis !== '1') {
        dc.wantedVis = '1';
        this.wantedStatusEl.classList.remove('hidden');
      }
      const evadePct = Math.round(Math.max(0, Math.min(1, wi.evadeProgress)) * 100);
      const badgeKey =
        wi.phase === 'searching'
          ? `s|${wi.hiddenBonus ? 1 : 0}|${wi.cordonLabel}`
          : `p|${wi.stars}|${wi.cordonLabel}`;
      if (dc.wantedBadge !== badgeKey) {
        dc.wantedBadge = badgeKey;
        if (wi.phase === 'searching') {
          this.wantedPhaseBadgeEl.textContent = wi.hiddenBonus
            ? `🕶️ СКРЫТ • ${wi.cordonLabel}`
            : `🟡 ПОИСК • ${wi.cordonLabel}`;
          this.wantedPhaseBadgeEl.className = 'wanted-phase-badge searching';
          this.evadeTrackEl.classList.remove('hidden');
        } else {
          this.wantedPhaseBadgeEl.textContent =
            wi.stars >= 6
              ? '🚨 6★ ОБЛАВА ПО ВСЕМУ ШТАТУ!'
              : wi.stars >= 3
              ? `🔴 ПОГОНЯ • ${wi.cordonLabel}`
              : wi.stars === 1
              ? '🔵 ПОГОНЯ • ПОПЫТКА АРЕСТА'
              : '🔴 ПОГОНЯ • В ПОЛЕ ЗРЕНИЯ';
          this.wantedPhaseBadgeEl.className = 'wanted-phase-badge pursuit';
          this.evadeTrackEl.classList.add('hidden');
        }
      }
      if (wi.phase === 'searching') {
        const ep = `${evadePct}`;
        if (dc.evadePct !== ep) {
          dc.evadePct = ep;
          this.evadeFillEl.style.width = `${evadePct}%`;
        }
      }

      const forcesKey = `${wi.chopperActive ? 1 : 0}|${wi.roadblocksActive}|${wi.stars >= 4 ? 1 : 0}`;
      if (dc.wantedForces !== forcesKey) {
        dc.wantedForces = forcesKey;
        const badges: string[] = [];
        if (wi.chopperActive) badges.push('🚁 ОРЁЛ-1');
        if (wi.roadblocksActive > 0) badges.push(`🚧 БЛОКПОСТЫ (${wi.roadblocksActive})`);
        if (wi.stars >= 4) badges.push('🛡️ СВАТ');
        badges.push('📵 БЕЗ РАДАРА');
        this.wantedForcesEl.textContent = badges.join(' • ');
      }

      const arrestPct = wi.arrestProgress > 0.02 ? Math.round(Math.min(1, wi.arrestProgress) * 100) : -1;
      const ak = `${arrestPct}`;
      if (dc.arrestKey !== ak) {
        dc.arrestKey = ak;
        if (arrestPct >= 0) {
          this.arrestAlertEl.classList.remove('hidden');
          this.arrestFillEl.style.width = `${arrestPct}%`;
        } else {
          this.arrestAlertEl.classList.add('hidden');
        }
      }
    } else if (dc.wantedVis !== '0') {
      dc.wantedVis = '0';
      dc.arrestKey = '-1';
      this.wantedStatusEl.classList.add('hidden');
      this.arrestAlertEl.classList.add('hidden');
    }

    // Witness phone call / GPS Car Tracker urgent alert banner (dirty-cached)
    const witnessKey =
      wi && wi.witnessCalling
        ? `w|${wi.witnessCallRemaining.toFixed(1)}`
        : wi && wi.vehicleTrackerTimer > 0
        ? `t|${wi.vehicleTrackerTimer.toFixed(1)}`
        : '';
    if (dc.witnessKey !== witnessKey) {
      dc.witnessKey = witnessKey;
      if (wi && wi.witnessCalling) {
        this.witnessAlertEl.classList.remove('hidden');
        this.witnessAlertEl.textContent = `📞 ОЧЕВИДЕЦ ЗВОНИТ В ПОЛИЦИЮ (${wi.witnessCallRemaining.toFixed(1)}с) — ОСТАНОВИ ИЛИ СКРОЙСЯ!`;
      } else if (wi && wi.vehicleTrackerTimer > 0) {
        this.witnessAlertEl.classList.remove('hidden');
        this.witnessAlertEl.textContent = `📡 GPS-ТРЕКЕР АВТО: ПЕРЕДАЧА УГОНА (${wi.vehicleTrackerTimer.toFixed(1)}с) — БРОСЬ ИЛИ ПЕРЕКРАСЬ!`;
      } else {
        this.witnessAlertEl.classList.add('hidden');
      }
    }

    // Persistent Heat & Police Evidence Dossier panel (dirty-cached — stops 60fps innerHTML rebuilds!)
    const hasClues =
      wi &&
      (wi.heat >= 1 ||
        wi.wearingMask ||
        wi.faceKnown ||
        wi.outfitKnown ||
        wi.vehicleFlagged ||
        wi.cctvFootageCount > 0 ||
        wi.armedExposed ||
        wi.squadExposed ||
        wi.activeCrimeZones > 0);
    if (wi && hasClues) {
      if (dc.heatVis !== '1') {
        dc.heatVis = '1';
        this.heatPanelEl.classList.remove('hidden');
      }
      const heatPct = Math.round(Math.max(0, Math.min(100, wi.heat)));
      const heatPctKey = `${heatPct}`;
      if (dc.heatPct !== heatPctKey) {
        dc.heatPct = heatPctKey;
        this.heatLabelEl.textContent = `🔥 ЖАРА: ${heatPct}%`;
        this.heatFillEl.style.width = `${heatPct}%`;
      }
      const clueKey = `${wi.wearingMask ? 1 : 0}${wi.faceKnown ? 1 : 0}${wi.outfitKnown ? 1 : 0}${wi.vehicleFlagged ? 1 : 0}|${wi.cctvFootageCount}|${wi.armedExposed ? 1 : 0}${wi.squadExposed ? 1 : 0}|${wi.activeCrimeZones}`;
      if (dc.heatClues !== clueKey) {
        dc.heatClues = clueKey;
        const chips: string[] = [];
        if (wi.wearingMask) chips.push('<span class="clue-chip safe">🎭 МАСКА</span>');
        if (wi.faceKnown) chips.push('<span class="clue-chip hot">👤 ЛИЦО</span>');
        if (wi.outfitKnown) chips.push('<span class="clue-chip hot">👔 ОДЕЖДА</span>');
        if (wi.vehicleFlagged) chips.push('<span class="clue-chip hot">🚗 АВТО</span>');
        if (wi.cctvFootageCount > 0) chips.push(`<span class="clue-chip hot">📹 CCTV×${wi.cctvFootageCount}</span>`);
        if (wi.armedExposed) chips.push('<span class="clue-chip warn">🔫 СТВОЛ</span>');
        if (wi.squadExposed) chips.push('<span class="clue-chip warn">👥 ГРУППА</span>');
        if (wi.activeCrimeZones > 0) chips.push(`<span class="clue-chip warn">⚠ ЗОНЫ×${wi.activeCrimeZones}</span>`);
        this.heatCluesEl.innerHTML = chips.join('');
      }
    } else if (dc.heatVis !== '0') {
      dc.heatVis = '0';
      this.heatPanelEl.classList.add('hidden');
    }

    // Live Russian Police Radio Dispatch ticker (dirty-cached)
    const dispatchKey = wi && wi.dispatchTimer > 0 && wi.dispatchText ? `${wi.dispatchCode}|${wi.dispatchText}` : '';
    if (dc.dispatchKey !== dispatchKey) {
      dc.dispatchKey = dispatchKey;
      if (dispatchKey && wi) {
        this.policeDispatchEl.classList.remove('hidden');
        this.policeDispatchCodeEl.textContent = `📻 ${wi.dispatchCode}`;
        this.policeDispatchTextEl.textContent = wi.dispatchText;
      } else {
        this.policeDispatchEl.classList.add('hidden');
      }
    }

    if (data.timePhaseLabel !== this.domCache.phase) {
      this.domCache.phase = data.timePhaseLabel;
      this.timePhaseEl.textContent = data.timePhaseLabel;
    }
    if (data.clock !== this.domCache.clock) {
      this.domCache.clock = data.clock;
      this.clockEl.textContent = data.clock;
    }
    const distKey = `${data.districtName}|${data.districtAccent}`;
    if (distKey !== this.domCache.district) {
      this.domCache.district = distKey;
      this.districtEl.textContent = data.districtName;
      this.districtEl.style.color = data.districtAccent;
    }

    const hpPct = `${Math.round(Math.max(0, Math.min(100, (data.hp / data.maxHp) * 100)))}`;
    if (dc.hpPct !== hpPct) {
      dc.hpPct = hpPct;
      this.hpFillEl.style.width = `${hpPct}%`;
    }
    const armorPct = `${Math.round(Math.max(0, Math.min(100, (data.armor / data.maxArmor) * 100)))}`;
    if (dc.armorPct !== armorPct) {
      dc.armorPct = armorPct;
      this.armorFillEl.style.width = `${armorPct}%`;
    }
    const specPct = `${Math.round(Math.max(0, Math.min(100, data.specialMeter)))}`;
    if (dc.specPct !== specPct) {
      dc.specPct = specPct;
      this.specialFillEl.style.width = `${specPct}%`;
    }

    const hero = PROTAGONISTS[data.protagonist];
    const unlockedSet = data.unlockedProtagonists ?? new Set<ProtagonistId>(['mateo', 'viki', 'danny']);
    const heroStateKey = `${data.protagonist}|${Array.from(unlockedSet).sort().join(',')}`;
    if (heroStateKey !== this.domCache.heroKey) {
      this.domCache.heroKey = heroStateKey;
      this.specialLabelEl.textContent = `[V] ${hero.abilityName}`;
      this.specialLabelEl.style.color = hero.accent;
      this.heroSwitchEl.querySelectorAll('.hero-chip').forEach((chip) => {
        const el = chip as HTMLElement;
        const pid = el.dataset.hero as ProtagonistId;
        const pSpec = PROTAGONISTS[pid];
        const isUnlocked = unlockedSet.has(pid);
        el.classList.toggle('active', pid === data.protagonist);
        el.classList.toggle('locked', !isUnlocked);
        el.style.opacity = isUnlocked ? '1' : '0.42';
        el.textContent = isUnlocked ? pSpec.shortName : `🔒 ${pSpec.shortName}`;
        el.title = isUnlocked
          ? `${pSpec.name} — ${pSpec.role}`
          : pid === 'viki'
          ? 'Откроется после миссии M3 «Сервер на причале»'
          : 'Откроется после миссии M6 «Архив Сталь-Сити»';
      });
    }

    const abilKey = data.specialActive ? hero.accent : '0';
    if (dc.abilKey !== abilKey) {
      dc.abilKey = abilKey;
      this.abilityVignetteEl.style.opacity = data.specialActive ? '0.65' : '0';
      this.abilityVignetteEl.style.boxShadow = data.specialActive ? `inset 0 0 90px ${hero.accent}` : 'none';
    }

    const ammoStr = data.weapon === 'fists' ? '∞' : `${data.ammo[data.weapon] ?? 0}`;
    const weaponKey = `${data.weapon}|${ammoStr}|${data.unlockedWeapons.size}`;
    if (weaponKey !== this.domCache.weaponKey) {
      this.domCache.weaponKey = weaponKey;
      const spec = WEAPONS[data.weapon];
      this.weaponNameEl.textContent = spec.shortName;
      this.weaponNameEl.style.color = spec.color;
      this.weaponAmmoEl.textContent = ammoStr;

      let slotsHtml = '';
      for (const w of WEAPON_ORDER) {
        const unlocked = data.unlockedWeapons.has(w);
        const selected = w === data.weapon;
        slotsHtml += `<span class="w-slot ${selected ? 'selected' : ''} ${unlocked ? '' : 'locked'}">${WEAPONS[w].slot}</span>`;
      }
      this.weaponSlotsEl.innerHTML = slotsHtml;
    }

    const chKey = data.showCrosshair ? '1' : '0';
    if (dc.crosshair !== chKey) {
      dc.crosshair = chKey;
      this.crosshairEl.classList.toggle('visible', data.showCrosshair);
    }
    const dmgOp = `${Math.round(Math.min(0.75, data.damageFlash * 1.4) * 50) / 50}`;
    if (dc.dmgOp !== dmgOp) {
      dc.dmgOp = dmgOp;
      this.damageVignetteEl.style.opacity = dmgOp;
    }

    const inVehKey = data.inVehicle ? '1' : '0';
    if (dc.inVeh !== inVehKey) {
      dc.inVeh = inVehKey;
      this.vehiclePanelEl.classList.toggle('hidden', !data.inVehicle);
    }
    if (data.inVehicle) {
      const spdStr = `${Math.round(data.speedKmh)}`;
      if (dc.spd !== spdStr) {
        dc.spd = spdStr;
        this.speedValEl.textContent = spdStr;
      }
      if (dc.vehName !== data.vehicleName) {
        dc.vehName = data.vehicleName;
        this.vehicleNameEl.textContent = data.vehicleName;
      }
      const nitroPct = `${Math.round(Math.max(0, Math.min(100, data.nitro)))}`;
      if (dc.nitroPct !== nitroPct) {
        dc.nitroPct = nitroPct;
        this.nitroFillEl.style.width = `${nitroPct}%`;
      }
      const radioKey = `${data.radioStationName}|${data.radioAccent}`;
      if (dc.radioKey !== radioKey) {
        dc.radioKey = radioKey;
        this.radioBannerEl.textContent = `♫ ${data.radioStationName}`;
        this.radioBannerEl.style.borderColor = data.radioAccent;
      }
      if (dc.vehExtra !== data.vehicleExtraHint) {
        dc.vehExtra = data.vehicleExtraHint;
        if (data.vehicleExtraHint) {
          this.vehicleExtraEl.textContent = data.vehicleExtraHint;
          this.vehicleExtraEl.classList.remove('hidden');
        } else {
          this.vehicleExtraEl.classList.add('hidden');
        }
      }
    }

    if (data.interactPrompt !== this.domCache.interact) {
      this.domCache.interact = data.interactPrompt;
      if (data.interactPrompt) {
        this.interactPromptEl.textContent = data.interactPrompt;
        this.interactPromptEl.classList.remove('hidden');
      } else {
        this.interactPromptEl.classList.add('hidden');
      }
    }

    let nextObjMain = '';
    let nextObjSub = '';
    let nextTimer: number | null = null;
    if (data.missionHud.activeMission) {
      nextObjMain = data.missionHud.objectiveText;
      nextObjSub = data.missionHud.subText;
      nextTimer = data.missionHud.timerSeconds;
    } else if (data.sideActivityText) {
      nextObjMain = data.sideActivityText;
      nextObjSub = data.sideActivitySub;
      nextTimer = data.sideTimer;
    } else {
      const next = MISSIONS.find((m) => !data.completedMissions.has(m.id));
      if (next) {
        nextObjMain = `${next.act} • Миссия ${next.id}: «${next.title}»`;
        nextObjSub = 'Езжай к жёлтому маркеру, исследуй город [E] или открой Смартфон [Tab]';
      } else {
        const nextSide = POST_STORY_MISSIONS.find((s) => !data.completedSideMissions.has(s.id));
        if (nextSide) {
          nextObjMain = `⭐ ПОСТ-СЮЖЕТ • ${nextSide.code}: «${nextSide.title}»`;
          nextObjSub = `Открой Смартфон [Tab] → Миссии или доберись до «${nextSide.district}» • Кейсы: ${data.collectedBriefcases.size}/${HIDDEN_BRIEFCASES.length}`;
        } else {
          nextObjMain = `👑 ЛЕГЕНДА САНТА-ВЕРЫ • Все контракты выполнены!`;
          nextObjSub = `Золотые кейсы: ${data.collectedBriefcases.size}/${HIDDEN_BRIEFCASES.length} • Такси [H], таксофоны и весь город открыты!`;
        }
      }
    }
    const objKey = `${nextObjMain}|${nextObjSub}`;
    if (dc.objKey !== objKey) {
      dc.objKey = objKey;
      this.objectiveBoxEl.classList.remove('hidden');
      this.objectiveMainEl.textContent = nextObjMain;
      this.objectiveSubEl.textContent = nextObjSub;
    }
    this.renderTimer(nextTimer);

    const bossKey =
      data.missionHud.bossName && data.missionHud.bossHpRatio !== null
        ? `${data.missionHud.bossName}|${Math.round(Math.max(0, Math.min(100, data.missionHud.bossHpRatio * 100)))}`
        : '';
    if (dc.bossKey !== bossKey) {
      dc.bossKey = bossKey;
      if (bossKey && data.missionHud.bossName && data.missionHud.bossHpRatio !== null) {
        this.bossBarBoxEl.classList.remove('hidden');
        this.bossNameEl.textContent = data.missionHud.bossName;
        this.bossFillEl.style.width = `${Math.round(Math.max(0, Math.min(100, data.missionHud.bossHpRatio * 100)))}%`;
      } else {
        this.bossBarBoxEl.classList.add('hidden');
      }
    }
  }

  private renderTimer(timerSeconds: number | null): void {
    const dc = this.domCache as Record<string, string>;
    const key = timerSeconds !== null ? `${Math.max(0, Math.ceil(timerSeconds))}` : '';
    if (dc.timerKey === key) return;
    dc.timerKey = key;
    if (timerSeconds !== null) {
      const secs = Math.max(0, Math.ceil(timerSeconds));
      const mm = Math.floor(secs / 60).toString().padStart(2, '0');
      const ss = (secs % 60).toString().padStart(2, '0');
      this.timerEl.textContent = `${mm}:${ss}`;
      this.timerEl.classList.remove('hidden');
      this.timerEl.classList.toggle('urgent', secs <= 15);
    } else {
      this.timerEl.classList.add('hidden');
    }
  }

  public showDialogue(line: DialogueLine | null): void {
    if (!line) {
      this.dialogueBoxEl.classList.add('hidden');
      return;
    }
    const p = PORTRAITS[line.speaker] ?? PORTRAITS.mateo;
    this.dialogueBoxEl.classList.remove('hidden');
    this.dialogueBoxEl.innerHTML = `
      <div class="dlg-avatar" style="background:${p.bg}; border-color:${p.accent}">${p.svg}</div>
      <div class="dlg-content">
        <div class="dlg-top">
          <span class="dlg-name" style="color:${p.accent}">${line.speakerName}</span>
          <span class="dlg-role">${line.isPhone ? '📞 ЗВОНОК • ' : ''}${line.role}</span>
          <span class="voice-eq" title="Озвучка персонажа"><i></i><i></i><i></i></span>
        </div>
        <div class="dlg-text">${line.text}</div>
      </div>
    `;
  }

  public openShopModal(): void {
    let modal = document.getElementById('vera-shop-modal');
    if (modal) {
      modal.style.display = 'flex';
      return;
    }
    modal = document.createElement('div');
    modal.id = 'vera-shop-modal';
    modal.style.cssText =
      'position:fixed;inset:0;z-index:9999;background:rgba(8,12,24,0.86);backdrop-filter:blur(8px);display:flex;align-items:center;justify-content:center;padding:16px;';
    modal.innerHTML = `
      <div style="width:min(540px,96vw);background:#0f172a;border:1px solid rgba(148,163,184,0.28);border-radius:16px;padding:20px;color:#f8fafc;font-family:system-ui,sans-serif;box-shadow:0 20px 50px rgba(0,0,0,0.6);">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:14px;">
          <div style="font-size:18px;font-weight:800;">💎 Магазин: Яны и Бонусы за рекламу</div>
          <button id="vera-shop-close" style="background:#1e293b;border:none;color:#cbd5e1;width:32px;height:32px;border-radius:8px;cursor:pointer;font-size:16px;">✕</button>
        </div>
        <div style="font-size:12px;color:#94a3b8;text-transform:uppercase;letter-spacing:0.08em;margin-bottom:8px;">Покупки за Яны (Яндекс Игры)</div>
        <div style="display:grid;gap:8px;margin-bottom:16px;">
          <button data-shop="yan_50k" style="display:flex;justify-content:space-between;align-items:center;padding:10px 14px;border-radius:10px;border:1px solid rgba(168,85,247,0.4);background:rgba(124,58,237,0.18);color:#fff;cursor:pointer;font-weight:700;">
            <span>💵 Пакет «Старт»: +50 000 $</span><span style="background:#7c3aed;padding:4px 10px;border-radius:8px;">15 Ян</span>
          </button>
          <button data-shop="yan_vip" style="display:flex;justify-content:space-between;align-items:center;padding:10px 14px;border-radius:10px;border:1px solid rgba(236,72,153,0.4);background:rgba(219,39,119,0.18);color:#fff;cursor:pointer;font-weight:700;">
            <span>🛡️ VIP-Арсенал: Броня 200 + Оружие</span><span style="background:#db2777;padding:4px 10px;border-radius:8px;">35 Ян</span>
          </button>
          <button data-shop="yan_250k" style="display:flex;justify-content:space-between;align-items:center;padding:10px 14px;border-radius:10px;border:1px solid rgba(250,204,21,0.45);background:rgba(234,179,8,0.16);color:#fff;cursor:pointer;font-weight:700;">
            <span>👑 Мега-пак: +250 000 $ + Полное HP</span><span style="background:#ca8a04;padding:4px 10px;border-radius:8px;">59 Ян</span>
          </button>
        </div>
        <div style="font-size:12px;color:#94a3b8;text-transform:uppercase;letter-spacing:0.08em;margin-bottom:8px;">Бесплатно за просмотр рекламы</div>
        <div style="display:grid;gap:8px;">
          <button data-shop="ad_10k" style="display:flex;justify-content:space-between;align-items:center;padding:10px 14px;border-radius:10px;border:1px solid rgba(34,197,94,0.4);background:rgba(22,163,74,0.18);color:#fff;cursor:pointer;font-weight:700;">
            <span>📺 +10 000 $ на счёт</span><span style="background:#16a34a;padding:4px 10px;border-radius:8px;">Реклама</span>
          </button>
          <button data-shop="ad_heal" style="display:flex;justify-content:space-between;align-items:center;padding:10px 14px;border-radius:10px;border:1px solid rgba(56,189,248,0.4);background:rgba(2,132,199,0.18);color:#fff;cursor:pointer;font-weight:700;">
            <span>❤️ Полное HP и Броня</span><span style="background:#0284c7;padding:4px 10px;border-radius:8px;">Реклама</span>
          </button>
          <button data-shop="ad_clear_wanted" style="display:flex;justify-content:space-between;align-items:center;padding:10px 14px;border-radius:10px;border:1px solid rgba(251,146,60,0.4);background:rgba(234,88,12,0.18);color:#fff;cursor:pointer;font-weight:700;">
            <span>🚔 Сбросить розыск полиции (0 ★)</span><span style="background:#ea580c;padding:4px 10px;border-radius:8px;">Реклама</span>
          </button>
        </div>
      </div>
    `;
    document.body.appendChild(modal);
    modal.querySelector('#vera-shop-close')?.addEventListener('click', () => {
      modal!.style.display = 'none';
    });
    modal.querySelectorAll<HTMLButtonElement>('[data-shop]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.shop;
        if (!id) return;
        window.dispatchEvent(new CustomEvent('vera-shop-action', { detail: { id } }));
      });
    });
  }

  public showToast(text: string, color = '#38bdf8'): void {
    const el = document.createElement('div');
    el.className = 'toast-item';
    el.style.borderLeftColor = color;
    el.textContent = text;
    this.toastContainerEl.appendChild(el);
    setTimeout(() => {
      el.classList.add('fade-out');
      setTimeout(() => el.remove(), 350);
    }, 3400);
  }

  public showBanner(
    kind: 'wasted' | 'busted' | 'mission_complete' | 'ending',
    mission?: MissionDef
  ): void {
    this.bannerOverlayEl.classList.remove('hidden');
    if (kind === 'wasted') {
      this.bannerOverlayEl.innerHTML = `
        <div class="banner-card wasted">
          <div class="banner-big">ПОТРАЧЕНО</div>
          <div class="banner-sub">Доставлен в клинику Св. Лазаря (-$100)</div>
        </div>
      `;
    } else if (kind === 'busted') {
      this.bannerOverlayEl.innerHTML = `
        <div class="banner-card busted">
          <div class="banner-big">АРЕСТОВАН</div>
          <div class="banner-sub">Задержан отрядом «Центурион» (-$200)</div>
        </div>
      `;
    } else if (kind === 'mission_complete' && mission) {
      this.bannerOverlayEl.innerHTML = `
        <div class="banner-card passed">
          <div class="banner-kicker">${mission.act} • МИССИЯ ${mission.id} / ${MISSIONS.length}</div>
          <div class="banner-big">МИССИЯ ВЫПОЛНЕНА!</div>
          <div class="banner-mission-name">«${mission.title}»</div>
          <div class="banner-reward">+$${mission.rewardCash.toLocaleString('en-US')}</div>
          <div class="banner-unlock">${mission.unlockText}</div>
        </div>
      `;
    } else if (kind === 'ending') {
      this.bannerOverlayEl.innerHTML = `
        <div class="banner-card ending">
          <div class="banner-kicker">ФИНАЛ СЮЖЕТА • VERA NOIR: САНТА-ВЕРА</div>
          <div class="banner-big">РАССВЕТ НАД САНТА-ВЕРОЙ!</div>
          <p class="banner-ending-text">
            Пройдены все 15 миссий и 3 акта истории. Синдикат Красса и продажная верхушка в доках сломлены — кварталы Санта-Веры дышат свободно.<br/>
            <b style="color:#fbbf24">⭐ ОТКРЫТО 10 ПОСТ-СЮЖЕТНЫХ КОНТРАКТОВ</b> (включая 4 командные операции S7–S10 с друзьями с новыми катсценами!), отряд друзей в свободном режиме [G], 16 золотых кейсов и живой город!
          </p>
          <div class="banner-reward">+$30,000 • 10 ДОП. КОНТРАКТОВ (4 С ДРУЗЬЯМИ!) ОТКРЫТЫ В СМАРТФОНЕ [TAB]</div>
          <button id="btn-continue-freeroam" class="btn-action btn-primary" style="margin-top:18px">ПРОДОЛЖИТЬ И ОТКРЫТЬ КОНТРАКТЫ</button>
        </div>
      `;
      this.bannerOverlayEl.querySelector('#btn-continue-freeroam')?.addEventListener('click', () => {
        this.bannerOverlayEl.classList.add('hidden');
        this.cb.onResumeGame();
      });
    }
  }

  public hideBanner(): void {
    this.bannerOverlayEl.classList.add('hidden');
  }

  private renderPhoneContent(): void {
    if (this.activePhoneTab === 'missions') {
      const storyDone = this.lastCompleted.size >= MISSIONS.length;
      const postStoryUnlocked = storyDone || this.lastFreeRoamMode;
      const nextId = MISSIONS.find((m) => !this.lastCompleted.has(m.id))?.id ?? MISSIONS.length;

      // === POST-STORY CONTRACTS SECTION (AT TOP ONCE STORY IS DONE OR IN FREE ROAM!) ===
      const sideDoneCount = this.lastCompletedSideMissions.size;
      const sideCardsHtml = POST_STORY_MISSIONS.map((s) => {
        const done = this.lastCompletedSideMissions.has(s.id);
        const active = this.lastActiveSideMissionId === s.id;
        const squadPill =
          s.allies && s.allies.length > 0
            ? `<span style="font-size:10px;padding:2px 7px;border-radius:999px;background:rgba(45,212,191,0.18);color:#2dd4bf;border:1px solid rgba(45,212,191,0.55);font-weight:700">👥 С ДРУЗЬЯМИ (x${s.allies.length})</span>`
            : '';
        return `
          <div class="phone-mission-card ${done ? 'done' : ''} ${active ? 'active' : ''}" style="border-left:3px solid ${s.color}">
            <div class="pm-head">
              <span class="pm-code" style="background:${s.color}22;color:${s.color}">${s.icon} ${s.code}</span>
              <span class="pm-title">${s.title}</span>
              <span class="pm-reward">$${s.rewardCash.toLocaleString('en-US')}</span>
            </div>
            <div class="pm-sub" style="display:flex;flex-wrap:wrap;gap:6px;align-items:center">${squadPill}<span>${s.district} • ${s.giverName}</span></div>
            <div class="pm-desc">${s.description}</div>
            <div class="pm-actions">
              ${
                active
                  ? `<button class="btn-mini btn-danger" data-abort-side="1">Прервать контракт</button>`
                  : postStoryUnlocked
                  ? `<button class="btn-mini btn-accent" data-side-mission="${s.id}">${done ? 'Повторить контракт' : s.cutsceneId ? 'Начать с катсценой' : 'Взять контракт'}</button>`
                  : `<span class="pm-locked">🔒 Откроется после прохождения сюжета (M15)</span>`
              }
              ${done ? '<span class="pm-badge-done">✓ ВЫПОЛНЕНО</span>' : ''}
            </div>
          </div>
        `;
      }).join('');

      const postStoryBlock = `
        <div class="phone-act-divider" style="color:#fbbf24;border-color:rgba(251,191,36,0.45)">
          ⭐ КОНТРАКТЫ ПОСЛЕ СЮЖЕТА (${sideDoneCount} / ${POST_STORY_MISSIONS.length}) • 💼 Золотые кейсы: ${this.lastCollectedBriefcases.size} / ${HIDDEN_BRIEFCASES.length}
        </div>
        ${sideCardsHtml}
      `;

      let lastAct = '';
      const storyCardsHtml = MISSIONS.map((m) => {
        const done = this.lastCompleted.has(m.id);
        const active = this.lastActiveMissionId === m.id;
        const unlocked = done || m.id <= nextId;
        const actHeader =
          m.act !== lastAct
            ? ((lastAct = m.act), `<div class="phone-act-divider">${m.act}</div>`)
            : '';
        const heroMeta = PROTAGONISTS[m.protagonist];
        const arcPill = m.arcLabel
          ? `<span style="font-size:10px;padding:2px 6px;border-radius:999px;background:${heroMeta.accent}22;color:${heroMeta.accent};border:1px solid ${heroMeta.accent}55;font-weight:700">${m.arcLabel}</span>`
          : '';
        return `
          ${actHeader}
          <div class="phone-mission-card ${done ? 'done' : ''} ${active ? 'active' : ''}" style="border-left:3px solid ${heroMeta.accent}">
            <div class="pm-head">
              <span class="pm-code">${m.code}</span>
              <span class="pm-title">${m.title}</span>
              <span class="pm-reward">$${m.rewardCash.toLocaleString('en-US')}</span>
            </div>
            <div class="pm-sub" style="display:flex;flex-wrap:wrap;gap:6px;align-items:center">${arcPill}<span>${m.subtitle} • ${m.giverName}</span></div>
            <div class="pm-desc">${m.description}</div>
            <div class="pm-actions">
              ${
                active
                  ? `<button class="btn-mini btn-danger" data-abort="1">Прервать миссию</button>`
                  : unlocked
                  ? `<button class="btn-mini btn-accent" data-mission="${m.id}">${done ? 'Переиграть (с катсценой)' : 'Начать миссию'}</button>`
                  : `<span class="pm-locked">Пройдите предыдущую миссию</span>`
              }
              ${done ? '<span class="pm-badge-done">✓ ПРОЙДЕНО</span>' : ''}
            </div>
          </div>
        `;
      }).join('');

      this.phoneBodyEl.innerHTML = `<div class="phone-list">${
        postStoryUnlocked ? postStoryBlock + storyCardsHtml : storyCardsHtml + postStoryBlock
      }</div>`;

      this.phoneBodyEl.querySelectorAll('[data-mission]').forEach((btn) => {
        btn.addEventListener('click', () => this.cb.onStartMission(Number((btn as HTMLElement).dataset.mission)));
      });
      this.phoneBodyEl.querySelectorAll('[data-abort]').forEach((btn) => {
        btn.addEventListener('click', () => this.cb.onAbortMission());
      });
      this.phoneBodyEl.querySelectorAll('[data-side-mission]').forEach((btn) => {
        btn.addEventListener('click', () =>
          this.cb.onStartSideMission((btn as HTMLElement).dataset.sideMission as PostStoryMissionId)
        );
      });
      this.phoneBodyEl.querySelectorAll('[data-abort-side]').forEach((btn) => {
        btn.addEventListener('click', () => this.cb.onAbortSideMission());
      });
    } else if (this.activePhoneTab === 'empire') {
      const totalPassive = BUSINESSES.filter((b) => this.lastOwnedBusinesses.has(b.id)).reduce(
        (sum, b) => sum + b.incomePerTick,
        0
      );
      this.phoneBodyEl.innerHTML = `
        <div class="shop-balance">
          Баланс: <b>$${Math.floor(this.lastCash).toLocaleString('en-US')}</b>
          <span style="margin-left:12px; color:#38bdf8">Пассивный доход: <b>+$${totalPassive}/20с</b></span>
        </div>

        <div class="city-label">💪 Телосложение (Фастфуд & Качалка)</div>
        <div class="physique-card" style="margin-bottom:14px">
          <div class="phys-head">
            <span class="phys-title"><b>${this.lastPhysiqueLabel}</b></span>
            <span class="phys-hint">🍔 Вера-Бургер / Сол-Чикен • 💪 Титан-Джим / Muscle Beach</span>
          </div>
          <div class="phys-bars">
            <div class="phys-bar-item">
              <div class="phys-bar-label"><span>🍔 Живот</span><b>${Math.round(this.lastFat)}%</b></div>
              <div class="phys-track"><div class="phys-fill fat" style="width:${Math.round(this.lastFat)}%"></div></div>
            </div>
            <div class="phys-bar-item">
              <div class="phys-bar-label"><span>💪 Мышцы</span><b>${Math.round(this.lastMuscle)}%</b></div>
              <div class="phys-track"><div class="phys-fill muscle" style="width:${Math.round(this.lastMuscle)}%"></div></div>
            </div>
          </div>
          <div class="phys-tags">
            ${this.lastPhysiqueBuffs.map((t) => `<span class="phys-tag buff">${t}</span>`).join('')}
            ${this.lastPhysiqueDebuffs.map((t) => `<span class="phys-tag debuff">${t}</span>`).join('')}
            ${this.lastPhysiqueBuffs.length === 0 && this.lastPhysiqueDebuffs.length === 0 ? '<span class="phys-tag">Норма — зайди в качалку за бафами!</span>' : ''}
          </div>
        </div>

        <div class="city-label">🕶️ Скрытность, «Жара» (Heat) и Сброс Улик</div>
        <div class="phone-list" style="margin-bottom:14px">
          <div class="shop-row" style="border-color:rgba(249,115,22,0.45)">
            <div>
              <div class="shop-name">🔥 Жара: ${Math.round(this.lastWantedInfo?.heat ?? 0)}% • ${
                this.lastWantedInfo?.wearingMask ? '🎭 Маска надета' : '👤 Лицо открыто'
              }</div>
              <div class="shop-desc">Надень маску [X] ДО преступления, меняй одежду у багажника [K], сбрасывай ствол [Z], дели отряд [G] и стирай CCTV!</div>
            </div>
            <button class="btn-mini btn-accent" id="btn-toggle-mask">${
              this.lastWantedInfo?.wearingMask ? 'Снять [X]' : 'Маска [X]'
            }</button>
          </div>
          <div class="shop-row">
            <div>
              <div class="shop-name">🧳 Переодеться из багажника авто [K]</div>
              <div class="shop-desc">Снимает улику одежды полиции и резко снижает «Жару» (нужно быть рядом с авто).</div>
            </div>
            <button class="btn-mini" id="btn-trunk-outfit">Сменить</button>
          </div>
          <div class="shop-row">
            <div>
              <div class="shop-name">🗑️ Выбросить засвеченное оружие [Z]</div>
              <div class="shop-desc">Уничтожает баллистическую улику и снижает «Жару» (или убери в кобуру [1]).</div>
            </div>
            <button class="btn-mini" id="btn-drop-weapon">Сбросить</button>
          </div>
          <div class="shop-row">
            <div>
              <div class="shop-name">💻 Записи камер CCTV: ${this.lastWantedInfo?.cctvFootageCount ?? 0}</div>
              <div class="shop-desc">Подойди к бирюзовому серверу CCTV в городе [E] или сбивай уличные камеры выстрелом!</div>
            </div>
            <button class="btn-mini" id="btn-wipe-cctv">Стереть</button>
          </div>
        </div>

        <div class="city-label">Отряд Друзей, Питомец и Уличные Активности</div>
        <div class="phone-list" style="margin-bottom:14px">
          <div class="shop-row" style="border-color:rgba(250,204,21,0.45)">
            <div>
              <div class="shop-name">📺 Бонус за рекламу (+$2,500 + 100% HP и Броня)</div>
              <div class="shop-desc">Мгновенная финансовая и боевая поддержка в Санта-Вере!</div>
            </div>
            <button class="btn-mini btn-accent" style="background:linear-gradient(135deg,#f59e0b,#ea580c)" id="btn-rewarded-ad">
              Получить
            </button>
          </div>
          <div class="shop-row">
            <div>
              <div class="shop-name">👥 Отряд друзей (Вики + Дэнни + Дима + Елена) [G]</div>
              <div class="shop-desc">Позови команду гулять и сражаться плечом к плечу по всему городу!</div>
            </div>
            <button class="btn-mini ${this.lastSquadCount > 0 ? 'btn-danger' : 'btn-accent'}" id="btn-toggle-squad">
              ${this.lastSquadCount > 0 ? `Распустить (${this.lastSquadCount})` : 'Позвать друзей'}
            </button>
          </div>
          <div class="shop-row">
            <div>
              <div class="shop-name">🐕 Пёс-компаньон «Рекс»</div>
              <div class="shop-desc">Бегает за тобой по городу и кусает врагов в бою!</div>
            </div>
            <button class="btn-mini ${this.lastHasDog ? 'btn-muted' : 'btn-accent'}" id="btn-adopt-dog">
              ${this.lastHasDog ? '✓ С вами' : '$800'}
            </button>
          </div>
          <div class="shop-row">
            <div>
              <div class="shop-name">🚕 Работа в такси «Санта-Вера Кэб»</div>
              <div class="shop-desc">Подача жёлтого такси и мгновенный заказ пассажира ($450–$1,100 + чаевые)!</div>
            </div>
            <button class="btn-mini btn-accent" id="btn-start-taxi">Выйти на линию</button>
          </div>
          <div class="shop-row">
            <div>
              <div class="shop-name">🏁 Подпольный стрит-рейсинг</div>
              <div class="shop-desc">Большой заезд через Пляж и Даунтаун — приз $2,500!</div>
            </div>
            <button class="btn-mini btn-accent" id="btn-start-race">Старт гонки</button>
          </div>
          <div class="shop-row">
            <div>
              <div class="shop-name">🎰 Казино «Сол-Бич» (Онлайн-рулетка — $500)</div>
              <div class="shop-desc" id="casino-status">${this.lastCasinoResult}</div>
            </div>
            <div style="display:flex; gap:5px">
              <button class="btn-mini" style="background:#dc2626;color:#fff" data-bet="red">Красное</button>
              <button class="btn-mini" style="background:#1e293b;color:#fff" data-bet="black">Чёрное</button>
              <button class="btn-mini" style="background:#16a34a;color:#fff" data-bet="zero">0 (x8)</button>
            </div>
          </div>
        </div>

        <div class="city-label">Покупка бизнесов Санта-Веры</div>
        <div class="phone-list">
          ${BUSINESSES.map((b) => {
            const owned = this.lastOwnedBusinesses.has(b.id);
            return `
              <div class="shop-row">
                <div>
                  <div class="shop-name">${b.name} <span style="color:#94a3b8;font-size:11px">(${b.district})</span></div>
                  <div class="shop-desc">${b.desc}</div>
                </div>
                <button class="btn-mini ${owned ? 'btn-muted' : 'btn-accent'}" data-biz="${b.id}">
                  ${owned ? '✓ В собственности' : `$${b.price.toLocaleString('en-US')}`}
                </button>
              </div>
            `;
          }).join('')}
        </div>
      `;

      this.phoneBodyEl.querySelector('#btn-toggle-mask')?.addEventListener('click', () => {
        this.cb.onToggleMask();
        this.renderPhoneContent();
      });
      this.phoneBodyEl.querySelector('#btn-trunk-outfit')?.addEventListener('click', () => {
        this.cb.onChangeTrunkOutfit();
        this.renderPhoneContent();
      });
      this.phoneBodyEl.querySelector('#btn-drop-weapon')?.addEventListener('click', () => {
        this.cb.onDropHotWeapon();
        this.renderPhoneContent();
      });
      this.phoneBodyEl.querySelector('#btn-wipe-cctv')?.addEventListener('click', () => {
        this.cb.onWipeCctv();
        this.renderPhoneContent();
      });
      this.phoneBodyEl.querySelector('#btn-rewarded-ad')?.addEventListener('click', () => {
        this.cb.onWatchRewardedBonus();
      });
      this.phoneBodyEl.querySelector('#btn-toggle-squad')?.addEventListener('click', () => {
        this.cb.onToggleFreeRoamSquad();
        setTimeout(() => this.renderPhoneContent(), 40);
      });
      this.phoneBodyEl.querySelector('#btn-adopt-dog')?.addEventListener('click', () => {
        this.cb.onAdoptDog();
        setTimeout(() => this.renderPhoneContent(), 40);
      });
      this.phoneBodyEl.querySelector('#btn-start-taxi')?.addEventListener('click', () => {
        this.cb.onStartTaxiJob();
      });
      this.phoneBodyEl.querySelector('#btn-start-race')?.addEventListener('click', () => {
        this.cb.onStartStreetRace();
      });
      this.phoneBodyEl.querySelectorAll('[data-biz]').forEach((btn) => {
        btn.addEventListener('click', () => {
          this.cb.onBuyBusiness((btn as HTMLElement).dataset.biz!);
          setTimeout(() => this.renderPhoneContent(), 40);
        });
      });
      this.phoneBodyEl.querySelectorAll('[data-bet]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const bet = (btn as HTMLElement).dataset.bet as 'red' | 'black' | 'zero';
          this.lastCasinoResult = this.cb.onCasinoBet(bet, 500);
          setTimeout(() => this.renderPhoneContent(), 40);
        });
      });
    } else if (this.activePhoneTab === 'shop') {
      const items = [
        { id: 'heal', name: 'Аптечка (100% HP)', desc: 'Полное восстановление здоровья', price: 250 },
        { id: 'armor', name: 'Кевларовый бронежилет', desc: '+100% брони против пуль', price: 450 },
        { id: 'ammo', name: 'Ящик патронов (все слоты)', desc: 'Пополняет боезапас открытого оружия', price: 400 },
        { id: 'sports_car', name: 'Доставка «Аврора GT Turbo»', desc: 'Спорткар прямо на улицу рядом', price: 900 },
        { id: 'hovercar', name: '🏁 Доставка «Вера GT-Классик»', desc: 'Классическое гран-туринг купе с отличной управляемостью', price: 1500 },
        { id: 'smg', name: 'ПП «Ураган-М»', desc: 'Скорострельный пистолет-пулемёт', price: WEAPONS.smg.price },
        { id: 'rifle', name: 'Автомат «АК-77»', desc: 'Мощная штурмовая винтовка', price: WEAPONS.rifle.price },
        { id: 'grenade', name: 'Гранаты «РГД-7» (+5 шт.)', desc: 'Взрывает технику и отряды Синдиката', price: WEAPONS.grenade.price },
      ] as const;

      this.phoneBodyEl.innerHTML = `
        <div class="shop-balance">Ваш баланс: <b>$${Math.floor(this.lastCash).toLocaleString('en-US')}</b></div>
        <div class="phone-list">
          ${items
            .map((it) => {
              const owned = it.id === 'smg' || it.id === 'rifle' ? this.lastUnlocked.has(it.id) : false;
              return `
                <div class="shop-row">
                  <div>
                    <div class="shop-name">${it.name}</div>
                    <div class="shop-desc">${it.desc}</div>
                  </div>
                  <button class="btn-mini btn-accent" data-buy="${it.id}">
                    ${owned ? 'Куплено' : `$${it.price}`}
                  </button>
                </div>
              `;
            })
            .join('')}
        </div>
      `;
      this.phoneBodyEl.querySelectorAll('[data-buy]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const item = (btn as HTMLElement).dataset.buy as
            | 'heal'
            | 'armor'
            | 'ammo'
            | 'sports_car'
            | 'hovercar'
            | WeaponId;
          this.cb.onBuyItem(item);
          setTimeout(() => this.renderPhoneContent(), 40);
        });
      });
    } else if (this.activePhoneTab === 'city') {
      const presets: { id: TimePreset; label: string }[] = [
        { id: 'dynamic', label: '🔄 Живой цикл 24ч' },
        { id: 'dawn', label: '🌄 Золотой рассвет' },
        { id: 'morning', label: '☀ Тропический день' },
        { id: 'sunset', label: '🌇 Неоновый закат' },
        { id: 'night', label: '🌙 Звёздная ночь' },
      ];
      const weathers: { id: WeatherType; label: string }[] = [
        { id: 'clear', label: '☀ Ясно' },
        { id: 'rain', label: '🌧 Тропический ливень' },
        { id: 'storm', label: '⛈ Ураган «Кассандра»' },
        { id: 'fog', label: '🌫 Океанский туман' },
      ];
      this.phoneBodyEl.innerHTML = `
        <div class="city-section">
          <div class="city-label">Смена дня и ночи (Солнце, Луна, Звёзды и фары авто!)</div>
          <div class="preset-grid">
            ${presets
              .map(
                (p) =>
                  `<button class="btn-mini ${this.lastTimePreset === p.id ? 'btn-accent' : 'btn-muted'}" data-time="${p.id}">${p.label}</button>`
              )
              .join('')}
            <button class="btn-mini btn-muted" id="btn-skip-3h">⏩ Перемотать +3 часа</button>
          </div>
        </div>
        <div class="city-section">
          <div class="city-label">Погода (влияет на сцепление шин и видимость!)</div>
          <div class="preset-grid">
            ${weathers
              .map(
                (w) =>
                  `<button class="btn-mini ${this.lastWeather === w.id ? 'btn-accent' : 'btn-muted'}" data-weather="${w.id}">${w.label}</button>`
              )
              .join('')}
          </div>
        </div>
        <div class="city-section">
          <div class="city-label">Звук, Авторадио (${RADIO_STATIONS.length - 1} станции) и Настройки</div>
          <div class="preset-grid">
            <button class="btn-mini btn-muted" id="btn-phone-mute">${this.lastMuted ? '🔇 Включить звук' : '🔊 Выключить звук'}</button>
            <button class="btn-mini btn-muted" id="btn-phone-radio">♫ Переключить радио</button>
            <button class="btn-mini btn-accent" id="btn-phone-settings">⚙ Микшер звука и Графика</button>
          </div>
        </div>
      `;
      this.phoneBodyEl.querySelectorAll('[data-time]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const p = (btn as HTMLElement).dataset.time as TimePreset;
          this.cb.onSetTimePreset(p);
          this.lastTimePreset = p;
          this.renderPhoneContent();
        });
      });
      this.phoneBodyEl.querySelector('#btn-skip-3h')?.addEventListener('click', () => {
        this.cb.onAdvanceTime(3);
      });
      this.phoneBodyEl.querySelectorAll('[data-weather]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const w = (btn as HTMLElement).dataset.weather as WeatherType;
          this.cb.onSetWeather(w);
          this.lastWeather = w;
          this.renderPhoneContent();
        });
      });
      this.phoneBodyEl.querySelector('#btn-phone-mute')?.addEventListener('click', () => {
        this.cb.onToggleMute();
        this.lastMuted = !this.lastMuted;
        this.renderPhoneContent();
      });
      this.phoneBodyEl.querySelector('#btn-phone-radio')?.addEventListener('click', () => {
        this.cb.onCycleRadio();
      });
      this.phoneBodyEl.querySelector('#btn-phone-settings')?.addEventListener('click', () => {
        this.cb.onOpenSettings();
      });
    } else if (this.activePhoneTab === 'cheats') {
      const cheats: {
        code: 'HESOYAM' | 'AEZAKMI' | 'TURBO' | 'ARSENAL' | 'CLASSIC' | 'HURRICANE';
        title: string;
        desc: string;
      }[] = [
        { code: 'HESOYAM', title: 'HESOYAM', desc: '100% Здоровье, 100% Броня и +$5,000' },
        { code: 'AEZAKMI', title: 'AEZAKMI', desc: 'Мгновенно сбросить розыск (0 ★)' },
        { code: 'CLASSIC', title: 'CLASSIC GT', desc: 'Заспавнить классическое купе «Вера GT» перед тобой' },
        { code: 'TURBO', title: 'TURBO GT', desc: 'Заспавнить спорткар «Аврора GT» прямо перед тобой' },
        { code: 'ARSENAL', title: 'FULL ARSENAL', desc: 'Открыть всё оружие (ПП, АК-77, Гранаты) и полные патроны' },
        { code: 'HURRICANE', title: 'STORM', desc: 'Переключить шторм с грозой и дождём' },
      ];
      this.phoneBodyEl.innerHTML = `
        <div class="cheat-intro">Чит-коды VERA NOIR — для свободных экспериментов в Санта-Вере:</div>
        <div class="phone-list">
          ${cheats
            .map(
              (c) => `
              <div class="shop-row">
                <div>
                  <div class="shop-name" style="color:#fbbf24">${c.title}</div>
                  <div class="shop-desc">${c.desc}</div>
                </div>
                <button class="btn-mini btn-accent" data-cheat="${c.code}">Активировать</button>
              </div>
            `
            )
            .join('')}
        </div>
      `;
      this.phoneBodyEl.querySelectorAll('[data-cheat]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const code = (btn as HTMLElement).dataset.cheat as
            | 'HESOYAM'
            | 'AEZAKMI'
            | 'TURBO'
            | 'ARSENAL'
            | 'CLASSIC'
            | 'HURRICANE';
          this.cb.onTriggerCheat(code);
        });
      });
    }
  }

  // ==========================================
  // SETTINGS MODAL (AUDIO, GRAPHICS, CAMERA, GAMEPLAY)
  // ==========================================

  public openSettings(settings: GameSettings, radioStationIdx: number): void {
    this.currentSettings = { ...settings };
    this.currentRadioIndex = radioStationIdx;
    this.settingsOpen = true;
    this.confirmResetSave = false;
    this.settingsModalEl.classList.remove('hidden');
    this.renderSettingsContent();
  }

  public closeSettings(): void {
    this.settingsOpen = false;
    this.confirmResetSave = false;
    this.settingsModalEl.classList.add('hidden');
  }

  public isSettingsOpen(): boolean {
    return this.settingsOpen;
  }

  public syncSettings(settings: GameSettings, radioStationIdx: number, rerender = false): void {
    this.currentSettings = { ...settings };
    this.currentRadioIndex = radioStationIdx;
    this.lastMuted = settings.muted;
    this.applyHudSettings(settings);
    if (this.settingsOpen && rerender) {
      this.renderSettingsContent();
    }
  }

  public applyHudSettings(settings: GameSettings): void {
    this.minimapShellEl.classList.toggle('hidden', !settings.showMinimap);
    this.hudKeyHintsEl.classList.toggle('hidden', !settings.showControlsHint);
    this.fpsBadgeEl.classList.toggle('hidden', !settings.showFps);
  }

  public updateFps(fps: number, drawCalls?: number): void {
    if (!this.currentSettings.showFps) return;
    const rounded = Math.max(1, Math.round(fps));
    this.fpsBadgeEl.textContent = drawCalls !== undefined ? `${rounded} FPS • ${drawCalls} DC` : `${rounded} FPS`;
    this.fpsBadgeEl.style.color = rounded >= 50 ? '#4ade80' : rounded >= 30 ? '#fbbf24' : '#f87171';
    this.fpsBadgeEl.style.borderColor =
      rounded >= 50 ? 'rgba(74,222,128,0.5)' : rounded >= 30 ? 'rgba(251,191,36,0.5)' : 'rgba(248,113,113,0.6)';
  }

  private renderSettingsContent(): void {
    const s = this.currentSettings;

    if (this.activeSettingsTab === 'audio') {
      this.settingsBodyEl.innerHTML = `
        <div class="setting-row">
          <div class="setting-info">
            <div class="setting-label">🔇 Выключить весь звук (Mute)</div>
            <div class="setting-desc">Быстрая клавиша в игре — <b>[N]</b></div>
          </div>
          <div class="setting-control">
            <button class="toggle-switch ${s.muted ? 'on' : ''}" data-toggle="muted" type="button" aria-label="Mute"></button>
          </div>
        </div>

        <div class="setting-row">
          <div class="setting-info">
            <div class="setting-label">🔊 Общая громкость</div>
            <div class="setting-desc">Главный микшер всех звуков игры</div>
          </div>
          <div class="setting-control">
            <input class="setting-slider" type="range" min="0" max="100" value="${s.masterVolume}" data-range="masterVolume" data-test="sfx" />
            <span class="setting-val" data-val="masterVolume">${s.masterVolume}%</span>
          </div>
        </div>

        <div class="setting-row">
          <div class="setting-info">
            <div class="setting-label">💥 Эффекты (SFX)</div>
            <div class="setting-desc">Выстрелы, двери авто, удары, перезарядка, рация полиции</div>
          </div>
          <div class="setting-control">
            <input class="setting-slider" type="range" min="0" max="100" value="${s.sfxVolume}" data-range="sfxVolume" data-test="sfx" />
            <span class="setting-val" data-val="sfxVolume">${s.sfxVolume}%</span>
          </div>
        </div>

        <div class="setting-row">
          <div class="setting-info">
            <div class="setting-label">♫ Радио и музыка</div>
            <div class="setting-desc">Синтвейв, кибер-фанк и фонк в машинах и клубе</div>
          </div>
          <div class="setting-control">
            <input class="setting-slider" type="range" min="0" max="100" value="${s.musicVolume}" data-range="musicVolume" data-test="music" />
            <span class="setting-val" data-val="musicVolume">${s.musicVolume}%</span>
          </div>
        </div>

        <div class="setting-row">
          <div class="setting-info">
            <div class="setting-label">🏎 Двигатель, дрифт и сирены</div>
            <div class="setting-desc">Обороты мотора, визг шин и сирены патрулей</div>
          </div>
          <div class="setting-control">
            <input class="setting-slider" type="range" min="0" max="100" value="${s.engineVolume}" data-range="engineVolume" data-test="engine" />
            <span class="setting-val" data-val="engineVolume">${s.engineVolume}%</span>
          </div>
        </div>

        <div class="setting-row">
          <div class="setting-info">
            <div class="setting-label">📻 Авторадио по умолчанию</div>
            <div class="setting-desc">Переключение в машине клавишей <b>[R]</b></div>
          </div>
          <div class="setting-control">
            <div class="seg-group">
              ${RADIO_STATIONS.map(
                (st, idx) =>
                  `<button class="seg-btn ${this.currentRadioIndex === idx ? 'active' : ''}" data-radio="${idx}" type="button">${idx === 0 ? 'Выкл' : st.name.split(' ')[0]}</button>`
              ).join('')}
            </div>
          </div>
        </div>

        <div class="settings-test-row">
          <button class="btn-mini btn-muted" data-test-btn="sfx" type="button">🔔 Тест SFX</button>
          <button class="btn-mini btn-muted" data-test-btn="music" type="button">♫ Тест Радио</button>
          <button class="btn-mini btn-muted" data-test-btn="engine" type="button">🏎 Тест Мотора</button>
        </div>
      `;
    } else if (this.activeSettingsTab === 'graphics') {
      const quals: { id: GraphicsQuality; label: string }[] = [
        { id: 'ultra_fps', label: '⚡ Макс. FPS' },
        { id: 'low', label: 'Низкое' },
        { id: 'medium', label: 'Среднее' },
        { id: 'high', label: 'Высокое HD' },
      ];
      this.settingsBodyEl.innerHTML = `
        <div class="setting-row">
          <div class="setting-info">
            <div class="setting-label">✨ Качество графики</div>
            <div class="setting-desc">«Макс. FPS» отключает тени, сжимает дальность и ускоряет рендер в 2–3×</div>
          </div>
          <div class="setting-control">
            <div class="seg-group">
              ${quals
                .map(
                  (q) =>
                    `<button class="seg-btn ${s.graphicsQuality === q.id ? 'active' : ''}" data-seg="graphicsQuality" data-segval="${q.id}" type="button">${q.label}</button>`
                )
                .join('')}
            </div>
          </div>
        </div>

        <div class="setting-row">
          <div class="setting-info">
            <div class="setting-label">🚀 Умное авто-FPS (Динамическое разрешение)</div>
            <div class="setting-desc">Автоматически снижает масштаб рендера при падении ниже 45 FPS и восстанавливает при 56+ FPS</div>
          </div>
          <div class="setting-control">
            <button class="toggle-switch ${s.autoFps ? 'on' : ''}" data-toggle="autoFps" type="button"></button>
          </div>
        </div>

        <div class="setting-row">
          <div class="setting-info">
            <div class="setting-label">👁 Угол обзора (FOV)</div>
            <div class="setting-desc">Базовый угол камеры (при нитро и высокой скорости расширяется динамически)</div>
          </div>
          <div class="setting-control">
            <input class="setting-slider" type="range" min="52" max="85" value="${s.fov}" data-range="fov" data-suffix="°" />
            <span class="setting-val" data-val="fov">${s.fov}°</span>
          </div>
        </div>

        <div class="setting-row">
          <div class="setting-info">
            <div class="setting-label">💥 Тряска камеры</div>
            <div class="setting-desc">Эффект отдачи, взрывов, столкновений и прыжков с трамплинов</div>
          </div>
          <div class="setting-control">
            <button class="toggle-switch ${s.screenShake ? 'on' : ''}" data-toggle="screenShake" type="button"></button>
          </div>
        </div>

        <div class="setting-row">
          <div class="setting-info">
            <div class="setting-label">🗺 Показывать мини-карту и радар</div>
            <div class="setting-desc">Отключите для чистого кинематографичного экрана</div>
          </div>
          <div class="setting-control">
            <button class="toggle-switch ${s.showMinimap ? 'on' : ''}" data-toggle="showMinimap" type="button"></button>
          </div>
        </div>

        <div class="setting-row">
          <div class="setting-info">
            <div class="setting-label">📊 Счётчик FPS</div>
            <div class="setting-desc">Показывать текущую частоту кадров в верхнем левом углу</div>
          </div>
          <div class="setting-control">
            <button class="toggle-switch ${s.showFps ? 'on' : ''}" data-toggle="showFps" type="button"></button>
          </div>
        </div>
      `;
    } else if (this.activeSettingsTab === 'controls') {
      const dists: { id: CameraDistancePreset; label: string }[] = [
        { id: 'close', label: 'Близко' },
        { id: 'normal', label: 'Обычно' },
        { id: 'far', label: 'Далеко' },
      ];
      this.settingsBodyEl.innerHTML = `
        <div class="setting-row">
          <div class="setting-info">
            <div class="setting-label">🖱 Чувствительность мыши</div>
            <div class="setting-desc">Скорость вращения камеры в режиме обзора и прицеливания</div>
          </div>
          <div class="setting-control">
            <input class="setting-slider" type="range" min="30" max="200" value="${s.mouseSensitivity}" data-range="mouseSensitivity" />
            <span class="setting-val" data-val="mouseSensitivity">${s.mouseSensitivity}%</span>
          </div>
        </div>

        <div class="setting-row">
          <div class="setting-info">
            <div class="setting-label">↕ Инверсия оси Y (мышь)</div>
            <div class="setting-desc">Инвертировать вертикальный наклон камеры</div>
          </div>
          <div class="setting-control">
            <button class="toggle-switch ${s.invertY ? 'on' : ''}" data-toggle="invertY" type="button"></button>
          </div>
        </div>

        <div class="setting-row">
          <div class="setting-info">
            <div class="setting-label">🎥 Дистанция камеры</div>
            <div class="setting-desc">Приближение или широкий обзор позади героя и автомобиля</div>
          </div>
          <div class="setting-control">
            <div class="seg-group">
              ${dists
                .map(
                  (d) =>
                    `<button class="seg-btn ${s.cameraDistance === d.id ? 'active' : ''}" data-seg="cameraDistance" data-segval="${d.id}" type="button">${d.label}</button>`
                )
                .join('')}
            </div>
          </div>
        </div>

        <div class="settings-keys-grid">
          <div class="settings-key-item"><b>F</b> Угон / Выкинуть водителя / Прыжок на ходу</div>
          <div class="settings-key-item"><b>Пробел</b> Боевой перекат / Прыжок / Дрифт</div>
          <div class="settings-key-item"><b>R</b> Перезарядка (пешком) / Радио (в авто)</div>
          <div class="settings-key-item"><b>E / G</b> Войти в 15 зданий / Взаимодействие</div>
          <div class="settings-key-item"><b>T / V</b> Смена героя (3) / Способность</div>
          <div class="settings-key-item"><b>Tab / O / N</b> Смартфон / Настройки / Mute</div>
        </div>
      `;
    } else {
      const diffs: { id: DifficultyLevel; label: string }[] = [
        { id: 'classic', label: '🟢 Классика' },
        { id: 'hard', label: '🟠 Сложно' },
        { id: 'expert', label: '🔴 Эксперт' },
      ];
      const curDiffCfg = DIFFICULTY_CONFIGS[s.difficulty] ?? DIFFICULTY_CONFIGS.classic;
      const curLang = getLanguage();
      this.settingsBodyEl.innerHTML = `
        <div class="setting-row">
          <div class="setting-info">
            <div class="setting-label">🌐 Язык интерфейса и озвучки</div>
            <div class="setting-desc">Мгновенное переключение между русским и английским (меню, сюжет, диалоги, озвучка)</div>
          </div>
          <div class="setting-control" data-no-translate="true">
            <div class="seg-group">
              <button class="seg-btn ${curLang === 'ru' ? 'active' : ''}" data-lang-pick="ru" type="button">🇷🇺 Русский</button>
              <button class="seg-btn ${curLang === 'en' ? 'active' : ''}" data-lang-pick="en" type="button">🇬🇧 English</button>
            </div>
          </div>
        </div>

        <div class="setting-row">
          <div class="setting-info">
            <div class="setting-label">⚔ Уровень сложности</div>
            <div class="setting-desc" style="color:${curDiffCfg.accent}">${curDiffCfg.icon} <b>${curDiffCfg.name}:</b> ${curDiffCfg.description}</div>
          </div>
          <div class="setting-control">
            <div class="seg-group">
              ${diffs
                .map(
                  (d) =>
                    `<button class="seg-btn ${s.difficulty === d.id ? 'active' : ''}" data-seg="difficulty" data-segval="${d.id}" type="button">${d.label}</button>`
                )
                .join('')}
            </div>
          </div>
        </div>

        <div class="setting-row">
          <div class="setting-info">
            <div class="setting-label">💾 Автосохранение прогресса</div>
            <div class="setting-desc">Автоматически сохранять миссии, бизнес и деньги в браузере</div>
          </div>
          <div class="setting-control">
            <button class="toggle-switch ${s.autoSave ? 'on' : ''}" data-toggle="autoSave" type="button"></button>
          </div>
        </div>

        <div class="setting-row">
          <div class="setting-info">
            <div class="setting-label">💡 Подсказки клавиш на экране</div>
            <div class="setting-desc">Показывать компактную полоску горячих клавиш вверху слева</div>
          </div>
          <div class="setting-control">
            <button class="toggle-switch ${s.showControlsHint ? 'on' : ''}" data-toggle="showControlsHint" type="button"></button>
          </div>
        </div>

        <div class="setting-row">
          <div class="setting-info">
            <div class="setting-label">🗑 Сбросить сохранение сюжета</div>
            <div class="setting-desc">Удаляет сохранённые миссии, деньги и купленный бизнес (настройки останутся)</div>
          </div>
          <div class="setting-control">
            <button id="btn-wipe-save" class="btn-danger-outline" type="button">
              ${this.confirmResetSave ? '⚠ Подтвердить удаление' : 'Очистить сохранение'}
            </button>
          </div>
        </div>
      `;
    }

    // Bind live range sliders (no DOM teardown while dragging!)
    this.settingsBodyEl.querySelectorAll<HTMLInputElement>('[data-range]').forEach((input) => {
      const key = input.dataset.range as keyof GameSettings;
      const suffix = input.dataset.suffix ?? '%';
      const testCh = input.dataset.test as 'sfx' | 'music' | 'engine' | undefined;
      const valSpan = this.settingsBodyEl.querySelector(`[data-val="${key}"]`);
      input.addEventListener('input', () => {
        const num = Number(input.value);
        (this.currentSettings as unknown as Record<string, unknown>)[key] = num;
        if (valSpan) valSpan.textContent = `${num}${suffix}`;
        this.cb.onUpdateSettings({ [key]: num } as Partial<GameSettings>);
      });
      if (testCh) {
        input.addEventListener('change', () => {
          this.cb.onTestSound(testCh);
        });
      }
    });

    // Bind boolean toggles
    this.settingsBodyEl.querySelectorAll<HTMLButtonElement>('[data-toggle]').forEach((btn) => {
      const key = btn.dataset.toggle as keyof GameSettings;
      btn.addEventListener('click', () => {
        const nextVal = !Boolean(this.currentSettings[key]);
        (this.currentSettings as unknown as Record<string, unknown>)[key] = nextVal;
        btn.classList.toggle('on', nextVal);
        this.cb.onUpdateSettings({ [key]: nextVal } as Partial<GameSettings>);
      });
    });

    // Bind segmented buttons
    this.settingsBodyEl.querySelectorAll<HTMLButtonElement>('[data-seg]').forEach((btn) => {
      const key = btn.dataset.seg as keyof GameSettings;
      const val = btn.dataset.segval!;
      btn.addEventListener('click', () => {
        (this.currentSettings as unknown as Record<string, unknown>)[key] = val;
        this.cb.onUpdateSettings({ [key]: val } as Partial<GameSettings>);
        this.renderSettingsContent();
      });
    });

    // Bind radio station direct selector
    this.settingsBodyEl.querySelectorAll<HTMLButtonElement>('[data-radio]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const idx = Number(btn.dataset.radio);
        this.currentRadioIndex = idx;
        this.cb.onSelectRadioStation(idx);
        this.renderSettingsContent();
      });
    });

    // Bind sound test buttons
    this.settingsBodyEl.querySelectorAll<HTMLButtonElement>('[data-test-btn]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const ch = btn.dataset.testBtn as 'sfx' | 'music' | 'engine';
        this.cb.onTestSound(ch);
      });
    });

    // Bind two-click save wipe button
    this.settingsBodyEl.querySelector('#btn-wipe-save')?.addEventListener('click', () => {
      if (!this.confirmResetSave) {
        this.confirmResetSave = true;
        this.renderSettingsContent();
      } else {
        this.confirmResetSave = false;
        this.cb.onResetSaveData();
        this.renderSettingsContent();
      }
    });
  }

  // ==========================================
  // MULTIPLAYER LOBBY MODAL & LIVE CHAT
  // ==========================================

  public openMultiplayer(snapshot: MpHudSnapshot): void {
    this.mpLastSnapshot = snapshot;
    if (!this.mpDraftName) this.mpDraftName = snapshot.playerName;
    if (!this.mpDraftRoom) this.mpDraftRoom = snapshot.roomCode;
    this.mpDraftMode = snapshot.mode;
    this.mpDraftCustomUrl = snapshot.customUrl;
    this.mpOpen = true;
    this.mpModalEl.classList.remove('hidden');
    this.renderMultiplayerContent();
  }

  public closeMultiplayer(): void {
    this.mpOpen = false;
    this.mpModalEl.classList.add('hidden');
  }

  public isMultiplayerOpen(): boolean {
    return this.mpOpen;
  }

  public syncMultiplayer(snapshot: MpHudSnapshot): void {
    this.mpLastSnapshot = snapshot;
    const total = snapshot.players.length + 1;
    if (snapshot.connected) {
      const pingVal = Math.max(1, snapshot.pingMs || 1);
      const pingText = `${pingVal}ms`;
      const hzSuffix = (snapshot.tickHz ?? 0) >= 60 ? ' 60Hz' : '';
      this.mpHudBtnEl.textContent = `${snapshot.transportLabel} ${snapshot.roomCode} (${total}) • ${pingText}${hzSuffix}`;
      this.mpHudBtnEl.classList.add('connected');
      this.mpHudBtnEl.style.borderColor =
        pingVal <= 15 ? 'rgba(74, 222, 128, 0.85)' : pingVal <= 45 ? 'rgba(5, 217, 232, 0.8)' : 'rgba(251, 191, 36, 0.75)';
      this.mpChatBoxEl.classList.remove('hidden');
    } else if (snapshot.connecting) {
      this.mpHudBtnEl.textContent = `🟡 Подключение...`;
      this.mpHudBtnEl.classList.remove('connected');
      this.mpHudBtnEl.style.borderColor = '';
    } else {
      this.mpHudBtnEl.textContent = `⚡ Онлайн [M]`;
      this.mpHudBtnEl.classList.remove('connected');
      this.mpHudBtnEl.style.borderColor = '';
      this.mpChatBoxEl.classList.add('hidden');
      this.closeChatInput();
    }
    if (this.mpOpen) {
      this.renderMultiplayerContent();
    }
  }

  public pushChatMessage(msg: MpChatMessage): void {
    this.mpChatMessages.push(msg);
    if (this.mpChatMessages.length > 24) {
      this.mpChatMessages.shift();
    }
    this.mpChatBoxEl.classList.remove('hidden');
    const visible = this.mpChatMessages.slice(-7);
    this.mpChatLogEl.innerHTML = visible
      .map(
        (m) => `
          <div class="mp-chat-line ${m.system ? 'system' : ''}">
            <span class="mp-chat-time">${m.time}</span>
            <span class="mp-chat-sender" style="color:${m.color}">${this.escapeHtml(m.sender)}:</span>
            <span class="mp-chat-text">${this.escapeHtml(m.text)}</span>
          </div>
        `
      )
      .join('');
    this.mpChatLogEl.scrollTop = this.mpChatLogEl.scrollHeight;
  }

  public openChatInput(): void {
    if (!this.mpLastSnapshot?.connected) return;
    this.chatInputOpen = true;
    this.mpChatBoxEl.classList.remove('hidden');
    this.mpChatFormEl.classList.remove('hidden');
    setTimeout(() => this.mpChatInputEl.focus(), 10);
  }

  public closeChatInput(): void {
    this.chatInputOpen = false;
    this.mpChatFormEl.classList.add('hidden');
    this.mpChatInputEl.blur();
  }

  public isChatInputOpen(): boolean {
    return this.chatInputOpen;
  }

  private escapeHtml(str: string): string {
    return str
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  private renderMultiplayerContent(): void {
    const snap = this.mpLastSnapshot;
    if (!snap) return;

    const modeOptions: { id: MpTransportMode; label: string; desc: string }[] = [
      {
        id: 'gamepush',
        label: '⚡ Яндекс Turbo',
        desc: 'Сверхбыстрый мультиплеер для Яндекс Игр: GamePush Fast + прямой 26-байтный WebRTC P2P UDP (60 Гц) + 1 мс локальный канал + мгновенный авто-резерв!',
      },
      {
        id: 'quick_cloud',
        label: '⚡ Облако + P2P',
        desc: 'Прямой 60 Гц бинарный WebRTC P2P UDP + 1 мс канал — работает на разных ПК и даже из локального файла VERA_NOIR_PLAY.html!',
      },
      { id: 'auto_ws', label: '🌐 Сервер сайта', desc: 'Встроенный WebSocket сервер (для LAN / локального npm run dev)' },
      { id: 'local_tabs', label: '🖥 1 мс Вкладки', desc: 'Пинг 1 мс без интернета — открой игру во 2-й вкладке этого же браузера' },
      { id: 'custom_ws', label: '🔌 Свой сервер', desc: 'Подключение по своему адресу ws:// или wss://' },
    ];

    const canInviteByLink = typeof window !== 'undefined' && /^https?:/i.test(window.location.protocol);
    const pingVal = Math.max(1, snap.pingMs || 1);
    const pingColor = pingVal <= 15 ? '#4ade80' : pingVal <= 45 ? '#38bdf8' : pingVal <= 90 ? '#fbbf24' : '#fb923c';
    const tickHzLabel = `${snap.tickHz || 30} Гц`;
    const isLocal1Ms = (snap.localFastCount || 0) > 0 || snap.mode === 'local_tabs';
    const turboBadgeHtml = isLocal1Ms
      ? '<span class="mp-host-badge" style="background:rgba(74,222,128,.24);border-color:rgba(74,222,128,.75);color:#4ade80">⚡ 1 МС TURBO</span>'
      : snap.p2pDirectCount > 0
        ? '<span class="mp-host-badge" style="background:rgba(5,217,232,.22);border-color:rgba(5,217,232,.7);color:#38bdf8">⚡ P2P UDP 60 ГЦ</span>'
        : snap.mode === 'gamepush'
          ? '<span class="mp-host-badge" style="background:rgba(168,85,247,.22);border-color:rgba(168,85,247,.6);color:#d8b4fe">⚡ GP FAST</span>'
          : '';

    const connectedHtml = snap.connected
      ? `
        <div class="mp-status-card connected">
          <div>
            <div class="mp-status-title">🟢 В СЕТИ • Комната: <b>${this.escapeHtml(snap.roomCode)}</b> ${snap.isHost ? '<span class="mp-host-badge">👑 ХОСТ</span>' : ''} ${turboBadgeHtml}</div>
            <div class="mp-status-sub">Канал: <b>${this.escapeHtml(snap.transportLabel)}</b> • Игроков: <b>${snap.players.length + 1} / 16</b> • Пинг: <b style="color:${pingColor}">${pingVal} мс</b> • Тикрейт: <b>${tickHzLabel}</b> • Режим: <b>${snap.pvpEnabled ? '⚔️ PvP' : '🕊 Мирный'}</b> • 🌐 Мир: <b>${snap.isHost ? 'Хост (полиция+трафик+враги)' : `${snap.syncedWorldCount?.actors || 0} NPC / ${snap.syncedWorldCount?.vehicles || 0} авто`}</b></div>
          </div>
          <div style="display:flex;gap:8px;flex-wrap:wrap">
            ${
              canInviteByLink
                ? `<button id="btn-mp-copy-link" class="btn-mini btn-accent" type="button">🔗 Ссылка для друга</button>`
                : ''
            }
            <button id="btn-mp-copy-room" class="btn-mini btn-muted" type="button">📋 Копировать код</button>
            <button id="btn-mp-disconnect" class="btn-mini btn-danger" type="button">Отключиться</button>
          </div>
        </div>

        <div class="mp-empty-hint" style="margin:6px 0 10px;border-color:rgba(56,189,248,.35);background:rgba(14,116,144,.16);color:#e0f2fe">
          🚓 <b>Общий живой мир:</b> все видят одну и ту же полицию, SWAT, врагов, боссов и трафик! &nbsp;•&nbsp;
          🚗 <b>Авто на 4 игроков:</b> подойди к машине друга и нажми <b>[F]</b>, чтобы сесть пассажиром и <b>стрелять из окна (ЛКМ, [1–5])</b>!
        </div>

        <div class="setting-row">
          <div class="setting-info">
            <div class="setting-label">⚔️ Режим PvP (перестрелки между игроками)</div>
            <div class="setting-desc">При включении игроки могут наносить урон друг другу с лентой убийств</div>
          </div>
          <div class="setting-control">
            <button id="btn-mp-pvp" class="toggle-switch ${snap.pvpEnabled ? 'on' : ''}" type="button"></button>
          </div>
        </div>

        <div class="setting-row">
          <div class="setting-info">
            <div class="setting-label">🏁 Онлайн-гонка для всей комнаты</div>
            <div class="setting-desc">Запустит синхронный скоростной заезд через Даунтаун, Сол-Бич и Золотой Мост!</div>
          </div>
          <div class="setting-control">
            <button id="btn-mp-room-race" class="btn-mini btn-accent" type="button">🏁 Вызвать на гонку</button>
          </div>
        </div>

        <div class="city-label" style="margin-top:10px">🤝 Кооперативные миссии (проходите сюжет вместе!) ${snap.activeCoopMissionTitle ? `<span style="color:#4ade80">• Сейчас: ${this.escapeHtml(snap.activeCoopMissionTitle)}</span>` : ''}</div>
        <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(175px,1fr));gap:6px;margin-bottom:10px">
          ${MISSIONS.map(
            (m) => `
              <button class="btn-mini btn-muted" data-mp-coop-m="${m.id}" type="button" style="text-align:left;padding:7px 9px;display:flex;justify-content:space-between;align-items:center;gap:6px">
                <span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap"><b>M${m.id}</b> ${this.escapeHtml(m.title)}</span>
                <span style="color:#4ade80;font-size:10px;flex-shrink:0">+$${m.rewardCash}</span>
              </button>
            `
          ).join('')}
        </div>

        <div class="city-label" style="margin-top:8px">Игроки в комнате «${this.escapeHtml(snap.roomCode)}» (${snap.players.length + 1})</div>
        <div class="phone-list">
          <div class="shop-row">
            <div>
              <div class="shop-name" style="color:#4ade80">${this.escapeHtml(snap.playerName)} <span style="font-size:11px;color:#94a3b8">(Вы${snap.isHost ? ' • 👑 Хост' : ''})</span></div>
              <div class="shop-desc">Чат в игре: <b>[Y]</b> • Список комнаты: <b>[M]</b> • Сесть к другу: <b>[F]</b></div>
            </div>
            <span class="pm-badge-done">ОНЛАЙН</span>
          </div>
          ${
            snap.players.length === 0
              ? `<div class="mp-empty-hint">Пока в комнате никого нет. Отправь другу код <b>${this.escapeHtml(snap.roomCode)}</b> (или открой эту же игру в новой вкладке браузера), чтобы сразу увидеть его в 3D!</div>`
              : snap.players
                  .map(
                    (p) => `
                <div class="shop-row">
                  <div>
                    <div class="shop-name">${p.isHost ? '👑 ' : ''}${this.escapeHtml(p.name)} ${p.ridingHostId ? `🪟 Пассажир #${p.seatIdx || 1}` : p.inVehicle ? '🚗 Водитель' : '🚶'} <span style="font-size:11px;color:#38bdf8">HP ${Math.round(p.hp)}</span></div>
                    <div class="shop-desc">Район: ${this.escapeHtml(p.district)} • Фрагов: ${p.kills}</div>
                  </div>
                  <button class="btn-mini btn-accent" data-mp-tp="${p.id}" type="button">📍 Телепорт</button>
                </div>
              `
                  )
                  .join('')
          }
        </div>
      `
      : `
        <div class="mp-status-card">
          <div>
            <div class="mp-status-title">🌐 Подключение к мультиплееру Санта-Веры</div>
            <div class="mp-status-sub">${this.escapeHtml(snap.statusText)} — синхронизация 3D-персонажей, авто, перестрелок PvP, гонок и чата!</div>
          </div>
        </div>

        <div class="setting-row">
          <div class="setting-info">
            <div class="setting-label">📡 Способ подключения</div>
            <div class="setting-desc">${modeOptions.find((m) => m.id === this.mpDraftMode)?.desc || ''}</div>
          </div>
          <div class="setting-control">
            <div class="seg-group">
              ${modeOptions
                .map(
                  (m) =>
                    `<button class="seg-btn ${this.mpDraftMode === m.id ? 'active' : ''}" data-mpmode="${m.id}" type="button">${m.label}</button>`
                )
                .join('')}
            </div>
          </div>
        </div>

        <div class="setting-row">
          <div class="setting-info">
            <div class="setting-label">👤 Никнейм игрока</div>
            <div class="setting-desc">Отображается над головой 3D-персонажа и в чате</div>
          </div>
          <div class="setting-control">
            <input id="mp-input-name" class="mp-text-input" type="text" maxlength="18" value="${this.escapeHtml(this.mpDraftName || snap.playerName)}" placeholder="Ваш ник..." />
          </div>
        </div>

        <div class="setting-row">
          <div class="setting-info">
            <div class="setting-label">🔑 Код комнаты</div>
            <div class="setting-desc"><b>SANTA-VERA</b> — общее лобби, или создай приватный код для друзей</div>
          </div>
          <div class="setting-control" style="gap:6px">
            <input id="mp-input-room" class="mp-text-input" style="width:140px;text-transform:uppercase" type="text" maxlength="16" value="${this.escapeHtml(this.mpDraftRoom || snap.roomCode)}" placeholder="SANTA-VERA" />
            <button id="btn-mp-rand-room" class="btn-mini btn-muted" type="button" title="Создать случайный код">🎲</button>
          </div>
        </div>

        ${
          this.mpDraftMode === 'gamepush'
            ? `
          <div class="mp-empty-hint" style="margin:8px 0 4px;border-color:rgba(74,222,128,.4);background:rgba(20,83,45,.24);color:#dcfce7">
            ⚡ <b>Яндекс Игры Turbo Мультиплеер (от 1 мс, 60 Гц):</b> GamePush Fast-режим автоматически поднимает прямой <b>26-байтный бинарный WebRTC P2P UDP</b> канал между игроками и <b>1 мс локальный канал</b> на одном устройстве — с мгновенным авто-резервом! Можно ввести код комнаты (<code>SANTA-VERA</code>) или числовой <b>ID канала</b>.
          </div>
        `
            : ''
        }

        ${
          this.mpDraftMode === 'custom_ws'
            ? `
          <div class="setting-row">
            <div class="setting-info">
              <div class="setting-label">🔌 Адрес WebSocket сервера</div>
              <div class="setting-desc">Запусти <code>npm run server</code> и укажи ws://IP:8787/mp-ws</div>
            </div>
            <div class="setting-control">
              <input id="mp-input-url" class="mp-text-input" style="width:230px" type="text" value="${this.escapeHtml(this.mpDraftCustomUrl)}" placeholder="wss://my-server.example/mp-ws" />
            </div>
          </div>
        `
            : ''
        }

        <div style="display:flex;justify-content:flex-end;gap:10px;margin-top:14px">
          <button id="btn-mp-quick-public" class="btn-action btn-secondary" style="padding:10px 18px;font-size:13px" type="button">🏙 Быстрый вход: SANTA-VERA</button>
          <button id="btn-mp-connect" class="btn-action btn-mp" style="padding:10px 22px;font-size:13px" type="button">${snap.connecting ? '⏳ Подключение...' : '🚀 ВОЙТИ В КОМНАТУ'}</button>
        </div>
      `;

    this.mpBodyEl.innerHTML = connectedHtml;

    if (snap.connected) {
      this.mpBodyEl.querySelector('#btn-mp-disconnect')?.addEventListener('click', () => this.cb.onMpDisconnect());
      this.mpBodyEl.querySelector('#btn-mp-pvp')?.addEventListener('click', () => this.cb.onMpTogglePvp(!snap.pvpEnabled));
      this.mpBodyEl.querySelector('#btn-mp-room-race')?.addEventListener('click', () => {
        this.cb.onMpStartRoomRace();
        this.cb.onCloseMultiplayer();
      });
      this.mpBodyEl.querySelector('#btn-mp-copy-link')?.addEventListener('click', () => {
        const url = new URL(window.location.href);
        url.searchParams.set('room', snap.roomCode);
        if (snap.mode === 'gamepush' || snap.mode === 'auto_ws' || snap.mode === 'quick_cloud') {
          url.searchParams.set('mp', snap.mode);
        }
        navigator.clipboard?.writeText(url.toString()).catch(() => {});
        this.showToast(`🔗 Ссылка-приглашение в комнату «${snap.roomCode}» скопирована! Отправь её другу!`, '#4ade80');
      });
      this.mpBodyEl.querySelector('#btn-mp-copy-room')?.addEventListener('click', () => {
        navigator.clipboard?.writeText(snap.roomCode).catch(() => {});
        this.showToast(`📋 Код комнаты «${snap.roomCode}» скопирован!`, '#38bdf8');
      });
      this.mpBodyEl.querySelectorAll<HTMLButtonElement>('[data-mp-tp]').forEach((btn) => {
        btn.addEventListener('click', () => {
          this.cb.onMpTeleportToPlayer(btn.dataset.mpTp!);
          this.cb.onCloseMultiplayer();
        });
      });
      this.mpBodyEl.querySelectorAll<HTMLButtonElement>('[data-mp-coop-m]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const id = Number(btn.dataset.mpCoopM);
          if (Number.isFinite(id) && id > 0) {
            this.cb.onMpStartCoopMission(id);
            this.cb.onCloseMultiplayer();
          }
        });
      });
    } else {
      const nameInput = this.mpBodyEl.querySelector<HTMLInputElement>('#mp-input-name');
      const roomInput = this.mpBodyEl.querySelector<HTMLInputElement>('#mp-input-room');
      const urlInput = this.mpBodyEl.querySelector<HTMLInputElement>('#mp-input-url');
      nameInput?.addEventListener('input', () => {
        this.mpDraftName = nameInput.value;
      });
      roomInput?.addEventListener('input', () => {
        this.mpDraftRoom = roomInput.value.toUpperCase();
      });
      urlInput?.addEventListener('input', () => {
        this.mpDraftCustomUrl = urlInput.value;
      });

      this.mpBodyEl.querySelectorAll<HTMLButtonElement>('[data-mpmode]').forEach((btn) => {
        btn.addEventListener('click', () => {
          this.mpDraftMode = btn.dataset.mpmode as MpTransportMode;
          this.renderMultiplayerContent();
        });
      });
      this.mpBodyEl.querySelector('#btn-mp-rand-room')?.addEventListener('click', () => {
        this.mpDraftRoom = `VERA-${Math.floor(1000 + Math.random() * 9000)}`;
        this.renderMultiplayerContent();
      });
      this.mpBodyEl.querySelector('#btn-mp-quick-public')?.addEventListener('click', () => {
        this.mpDraftRoom = 'SANTA-VERA';
        this.cb.onMpConnect({
          mode: this.mpDraftMode,
          roomCode: 'SANTA-VERA',
          playerName: (nameInput?.value || this.mpDraftName || snap.playerName).trim(),
          customUrl: urlInput?.value || this.mpDraftCustomUrl,
        });
      });
      this.mpBodyEl.querySelector('#btn-mp-connect')?.addEventListener('click', () => {
        this.cb.onMpConnect({
          mode: this.mpDraftMode,
          roomCode: (roomInput?.value || this.mpDraftRoom || 'SANTA-VERA').trim(),
          playerName: (nameInput?.value || this.mpDraftName || snap.playerName).trim(),
          customUrl: urlInput?.value || this.mpDraftCustomUrl,
        });
      });
    }
  }

  // =========================================================================
  // BARTENDER STORY BOOK («ХРОНИКИ САНТА-ВЕРЫ: ЭКЛИПС»)
  // =========================================================================
  public setHasStoryBook(has: boolean): void {
    this.lastHasStoryBook = has;
    this.storyBookHudBtnEl.classList.toggle('hidden', !has);
  }

  public isStoryBookOpen(): boolean {
    return this.storyBookOpen;
  }

  public openStoryBook(
    completedMissions: Set<number>,
    activeMissionId: number | null,
    collectedBriefcases: number,
    cash: number,
    initialPage?: number
  ): void {
    this.lastCompleted = new Set(completedMissions);
    this.lastActiveMissionId = activeMissionId;
    this.lastCash = cash;
    if (initialPage !== undefined) this.storyBookPage = initialPage;
    this.storyBookOpen = true;
    this.storyBookModalEl.classList.remove('hidden');
    this.renderStoryBook(collectedBriefcases);
  }

  public closeStoryBook(): void {
    this.storyBookOpen = false;
    this.storyBookModalEl.classList.add('hidden');
  }

  private renderStoryBook(collectedBriefcases = this.lastCollectedBriefcases.size): void {
    const completedCount = this.lastCompleted.size;
    const totalMissions = MISSIONS.length;

    const renderMissionList = (fromId: number, toId: number) =>
      MISSIONS.filter((m) => m.id >= fromId && m.id <= toId)
        .map((m) => {
          const done = this.lastCompleted.has(m.id);
          const cur = this.lastActiveMissionId === m.id;
          const badge = done ? '✓ ПРОЙДЕНО' : cur ? '▶ ТЕКУЩАЯ' : '• ГЛАВА';
          const cls = done ? 'book-m-done' : cur ? 'book-m-cur' : 'book-m-next';
          return `
            <div class="book-mission-item ${cls}">
              <div class="book-m-head">
                <span>Глава ${m.id}. ${m.title}</span>
                <span class="book-m-tag">${badge}</span>
              </div>
              <div class="book-m-desc">${m.description}</div>
            </div>
          `;
        })
        .join('');

    const pages: { kicker: string; title: string; html: string; narration: string }[] = [
      {
        kicker: 'СТРАНИЦА I • ПРОЛОГ',
        title: 'Город Неона, Солнца и Теней',
        html: `
          <p class="book-lead">«Санта-Вера сверкает, как витрина ювелирного на Оушен-Драйв, но каждый, кто наливает коктейли в клубе „Мираж“, знает цену этому блеску.»</p>
          <p>В 1986 году прибрежный мегаполис Санта-Вера оказался в железной хватке корпорации <b>«Веритас»</b> и её теневого главы — <b>Виктора Красса</b>. С помощью сети слежки <b>VERA-ID</b> он подчинил себе порт, казино Сол-Бич, половину мэрии и продажных копов.</p>
          <p>Но город не сдался. Три совершенно разные судьбы — бывший гонщик и механик <b>Матео «Тигр» Дуарте</b>, гений-хакер <b>Вики «Вектор» Чен</b> и списанный детектив <b>Дэнни «Бизон» Кросс</b> — случайно переплетаются в одну огненную цепочку событий под кодовым именем <b>«Эклипс»</b>.</p>
          <div class="book-stats-grid">
            <div class="book-stat"><span>Сюжетных глав</span><b>${completedCount} / ${totalMissions}</b></div>
            <div class="book-stat"><span>Золотых кейсов</span><b>${collectedBriefcases} / 16</b></div>
            <div class="book-stat"><span>Наличные</span><b>$${this.lastCash.toLocaleString('en-US')}</b></div>
          </div>
          <div class="book-note">✍ Заметка бармена: «Эта книжка теперь всегда при тебе. Открывай её в любой момент клавишей <b>[B]</b> — записи обновляются сами по мере того, как ты переписываешь историю города!»</div>
        `,
        narration:
          'Хроники Санта-Веры. Пролог. Город неона, солнца и теней. Корпорация Веритас и Виктор Красс подчинили себе порт, казино и сеть слежки Вера Ай Ди. Но три судьбы — гонщик Матео, хакер Вики и бывший детектив Дэнни — объединяются, чтобы вернуть свободу Санта-Вере.',
      },
      {
        kicker: 'СТРАНИЦА II • АКТ I',
        title: 'Огни Бэйсайда (Главы 1–5)',
        html: `
          <p>Всё начинается в тихом гараже <b>Морро-Сол</b>. Матео просто чинит старый V8 и помогает другу-механику Диме, пока ночной заказ из Бэйсайд-Марины не втягивает их в перестрелку с людьми Красса. Именно здесь герои узнают о цифровом ошейнике VERA-ID и впервые бросают вызов синдикату.</p>
          <div class="book-mission-list">${renderMissionList(1, 5)}</div>
        `,
        narration:
          'Акт первый. Огни Бэйсайда. Всё начинается в гараже Морро-Сол, когда ночной заказ втягивает Матео и механика Диму в войну против синдиката Виктора Красса и его системы слежки.',
      },
      {
        kicker: 'СТРАНИЦА III • АКТ II',
        title: 'Цифровой Шторм (Главы 6–10)',
        html: `
          <p>Красные фонари <b>Неон-Чайнатауна</b> скрывают подпольный штаб Вики «Вектор» — единственной девушки в городе, способной взломать серверы VERA-ID. Тем временем в пыльном <b>Каньоне-Спидвее</b> на тропу войны выходит Дэнни Кросс, чтобы отомстить за подставленный отдел.</p>
          <div class="book-mission-list">${renderMissionList(6, 10)}</div>
        `,
        narration:
          'Акт второй. Цифровой Шторм. Под арками Неон-Чайнатауна к делу подключается хакер Вики Вектор, а в Каньоне просыпается бывший детектив Дэнни Кросс. Вместе они наносят удар по серверам и подпольным складам синдиката.',
      },
      {
        kicker: 'СТРАНИЦА IV • АКТ III',
        title: 'Закат Империи (Главы 11–15)',
        html: `
          <p>Когда империя Красса даёт трещину, битва переносится на роскошные холмы <b>Виста-Хайтс</b>, в небо над гаванью <b>Форт-Вера</b> и к подножию стеклянного небоскрёба <b>Торре Веритас</b>. Здесь решается судьба всей Санта-Веры — кто станет новым хозяином залива?</p>
          <div class="book-mission-list">${renderMissionList(11, 15)}</div>
        `,
        narration:
          'Акт третий. Закат Империи. Противостояние достигает вершины на холмах Виста-Хайтс, в порту Форт-Вера и у небоскрёба Торре Веритас. Решающая битва за будущее всей Санта-Веры.',
      },
      {
        kicker: 'СТРАНИЦА V • ДОСЬЕ',
        title: 'Ключевые Лица Санта-Веры',
        html: `
          <div class="book-dossier-grid">
            <div class="book-dossier"><b>🚗 Матео «Тигр» Дуарте</b><span>Мастер руля и уличных гонок из Морро-Сол. В критический момент включает «Рефлексы Тигра», замедляя время.</span></div>
            <div class="book-dossier"><b>💻 Вики «Вектор» Чен</b><span>Кибер-гений из Неон-Чайнатауна. Её ЭМИ-импульс вырубает дроны, полицейские сканеры и электронику врагов.</span></div>
            <div class="book-dossier"><b>🛡 Дэнни «Бизон» Кросс</b><span>Бывший детектив, скрывающийся в Каньоне. В ярости не чувствует пуль и пробивает любую броню.</span></div>
            <div class="book-dossier"><b>🔧 Дима (Гараж Морро-Сол)</b><span>Лучший механик побережья. Всегда прикроет спину, соберёт тачку и вытащит из передряги.</span></div>
            <div class="book-dossier"><b>🍸 Елена и Бармен «Миража»</b><span>Уши и глаза ночной Санта-Веры. За барной стойкой знают всё: от рейдов полиции до тайных прототипов.</span></div>
            <div class="book-dossier"><b>🕶 Виктор Красс и Комиссар Громов</b><span>Глава синдиката «Веритас» и его карманный командир спецотдела. Безжалостные хозяева VERA-ID.</span></div>
          </div>
        `,
        narration:
          'Досье ключевых лиц Санта-Веры. Матео Тигр — король уличных гонок. Вики Вектор — гениальный хакер из Чайнатауна. Дэнни Бизон — несокрушимый бывший детектив. Им противостоят Виктор Красс и комиссар Громов.',
      },
      {
        kicker: 'СТРАНИЦА VI • АТЛАС ГОРОДА',
        title: '25 Районов Великой Санта-Веры',
        html: `
          <p>От золотого песка <b>Сол-Бич</b> и пастельных отелей <b>Северной Ривьеры Вайс-Пойнт</b> до королевских вилл <b>Острова Звёзд</b> — город огромен и живёт своей жизнью круглосуточно:</p>
          <ul class="book-list">
            <li><b>🌴 Остров Звёзд (Юго-Восток)</b> — особняки миллионеров, два моста через лазурную бухту и личная пристань.</li>
            <li><b>🌆 Северная Ривьера «Вайс-Пойнт» (Северо-Восток)</b> — легендарный Оушен-Драйв, отель «Оушен-Вью» и торговый центр.</li>
            <li><b>🎺 Маленькая Гавана (Юго-Запад)</b> — джазовый клуб «Тропикана», яркие террасы и мастерская «Гавана Кастомс».</li>
            <li><b>🎬 Киностудия «Вера Интерглобал» (Северо-Запад)</b> — павильоны блокбастеров, декорации и красная дорожка.</li>
            <li><b>🏝 Остров Пальма-Кис и Золотой Мост</b> — Гранд-отель, бутики, яхты и вид на маяк в океане.</li>
            <li><b>⛰ Серра-Альта и Обсерватория (Север)</b> — панорама всего города с высоты холмов… и нечто скрытое за куполом.</li>
          </ul>
        `,
        narration:
          'Атлас Санта-Веры. Двадцать пять живых районов — от пляжа Сол-Бич и Северной Ривьеры Вайс-Пойнт до Острова Звёзд, Маленькой Гаваны, Киностудии и холмов Серра-Альта.',
      },
      {
        kicker: 'СТРАНИЦА VII • СЕКРЕТНАЯ ЗАПИСКА БАРМЕНА',
        title: '⚠ ЗАСЕКРЕЧЕНО: «ПРОЕКТ X-86»',
        html: `
          <div class="book-secret-box">
            <div class="book-secret-stamp">TOP SECRET • 1986</div>
            <p>«Тсс… эту страницу я вклеил от руки. Говорят, инженеры аэропорта SVX и корпорации „Веритас“ тайно собрали экспериментальную <b>летающую машину „Вера-Аэро X-86“</b> на базе титанового спорткупе с четырьмя грави-турбинами.»</p>
            <p><b>Где её спрятали?</b> Когда проект заморозили, прототип отогнали далеко от любопытных глаз — <b>на северные холмы Серра-Альта, на секретную площадку прямо ПОЗАДИ купола Обсерватории</b> (держись западнее Обсерватории среди деревьев, ориентир — бирюзово-розовое свечение посадочной платформы!).</p>
            <p><b>Управление полётом в X-86:</b> <b>[ПРОБЕЛ]</b> — взлёт вверх (до 88 м над небоскрёбами!), <b>[C / X / Ctrl]</b> — плавное снижение, <b>[Shift]</b> — турбо-форсаж. На ней можно перелететь океан и добраться до Острова Маяка и Острова Контрабандистов!</p>
          </div>
          <div class="book-note">💼 А ещё по всему городу разбросаны <b>16 золотых кейсов синдиката</b> — в каждом лежит щедрая пачка наличных.</div>
        `,
        narration:
          'Секретная записка бармена. Проект Икс восемьдесят шесть. Ходят слухи, что экспериментальную летающую машину Вера Аэро Икс восемьдесят шесть спрятали на холмах Серра-Альта, на тайной площадке позади купола Обсерватории. Пробел — взлёт вверх, клавиша С или Контрол — снижение. Удачной охоты, друг!',
      },
    ];

    const idx = Math.max(0, Math.min(pages.length - 1, this.storyBookPage));
    this.storyBookPage = idx;
    const cur = pages[idx];

    this.storyBookBodyEl.innerHTML = `
      <div class="book-page-card">
        <div class="book-page-top">
          <span class="book-page-kicker">${cur.kicker}</span>
          <button id="btn-book-speak" class="btn-mini btn-accent" type="button">🔊 Озвучить страницу</button>
        </div>
        <h3 class="book-page-title">${cur.title}</h3>
        <div class="book-page-content">${cur.html}</div>
      </div>
      <div class="book-nav-bar">
        <button id="btn-book-prev" class="btn-mini ${idx === 0 ? 'btn-muted' : 'btn-accent'}" type="button" ${idx === 0 ? 'disabled' : ''}>◀ Предыдущая</button>
        <div class="book-dots">
          ${pages.map((_, pIdx) => `<button class="book-dot ${pIdx === idx ? 'active' : ''}" data-bpage="${pIdx}" type="button" title="Стр. ${pIdx + 1}">${pIdx + 1}</button>`).join('')}
        </div>
        <button id="btn-book-next" class="btn-mini ${idx === pages.length - 1 ? 'btn-muted' : 'btn-accent'}" type="button" ${idx === pages.length - 1 ? 'disabled' : ''}>Следующая ▶</button>
      </div>
    `;

    this.storyBookBodyEl.querySelector('#btn-book-prev')?.addEventListener('click', () => {
      if (this.storyBookPage > 0) {
        this.storyBookPage--;
        this.renderStoryBook(collectedBriefcases);
      }
    });
    this.storyBookBodyEl.querySelector('#btn-book-next')?.addEventListener('click', () => {
      if (this.storyBookPage < pages.length - 1) {
        this.storyBookPage++;
        this.renderStoryBook(collectedBriefcases);
      }
    });
    this.storyBookBodyEl.querySelector('#btn-book-speak')?.addEventListener('click', () => {
      this.cb.onSpeakStoryPage(cur.narration);
    });
    this.storyBookBodyEl.querySelectorAll<HTMLButtonElement>('[data-bpage]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.storyBookPage = Number(btn.dataset.bpage) || 0;
        this.renderStoryBook(collectedBriefcases);
      });
    });
  }

  // =========================================================================
  // DIFFICULTY DISPLAY & ACHIEVEMENTS / 100% COMPLETION HALL OF FAME
  // =========================================================================
  public syncDifficultyUI(diff: DifficultyLevel): void {
    const cfg = DIFFICULTY_CONFIGS[diff] ?? DIFFICULTY_CONFIGS.classic;
    this.diffBadgeEl.textContent = `${cfg.icon} ${cfg.shortName}`;
    this.diffBadgeEl.className = `hud-diff-badge diff-${cfg.id}`;
    this.diffBadgeEl.title = `${cfg.name} — ${cfg.description}`;

    this.root.querySelectorAll<HTMLButtonElement>('[data-menudiff]').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.menudiff === cfg.id);
    });
    if (this.menuDiffDescEl) {
      this.menuDiffDescEl.innerHTML = `<span style="color:${cfg.accent};font-weight:800">${cfg.icon} ${cfg.name}:</span> ${cfg.description}`;
    }
  }

  public syncAchievementsCount(unlocked: Set<AchievementId>): void {
    this.unlockedAchievements = new Set(unlocked);
    this.achHudBtnEl.textContent = `🏆 ${this.unlockedAchievements.size}/${ACHIEVEMENTS.length}`;
  }

  public isAchievementsOpen(): boolean {
    return this.achievementsOpen;
  }

  public openAchievements(
    unlocked: Set<AchievementId>,
    breakdown: CompletionBreakdown,
    currentDiff: DifficultyLevel,
    campaignMinDiff: DifficultyLevel
  ): void {
    this.unlockedAchievements = new Set(unlocked);
    this.achHudBtnEl.textContent = `🏆 ${this.unlockedAchievements.size}/${ACHIEVEMENTS.length}`;
    this.achievementsOpen = true;
    this.achievementsModalEl.classList.remove('hidden');

    const curCfg = DIFFICULTY_CONFIGS[currentDiff];
    const minCfg = DIFFICULTY_CONFIGS[campaignMinDiff];
    const check = (done: boolean) => (done ? '<span class="ach-chk-ok">✓</span>' : '<span class="ach-chk-no">○</span>');

    this.achievementsBodyEl.innerHTML = `
      <div class="ach-completion-card">
        <div class="ach-comp-top">
          <div>
            <div class="ach-comp-title">ОБЩИЙ ПРОГРЕСС САНТА-ВЕРЫ</div>
            <div class="ach-comp-sub">
              Текущая сложность: <b style="color:${curCfg.accent}">${curCfg.icon} ${curCfg.name}</b> •
              Зачёт кампании: <b style="color:${minCfg.accent}">${minCfg.icon} ${minCfg.name}</b>
            </div>
          </div>
          <div class="ach-comp-pct">${breakdown.percent}%</div>
        </div>
        <div class="ach-comp-track"><div class="ach-comp-fill" style="width:${breakdown.percent}%"></div></div>
        <div class="ach-comp-grid">
          <div class="ach-comp-item">${check(breakdown.missionsDone >= breakdown.missionsTotal)} Сюжетные миссии: <b>${breakdown.missionsDone} / ${breakdown.missionsTotal}</b></div>
          <div class="ach-comp-item">${check(breakdown.sideDone >= breakdown.sideTotal)} Доп. контракты: <b>${breakdown.sideDone} / ${breakdown.sideTotal}</b></div>
          <div class="ach-comp-item">${check(breakdown.briefcasesDone >= breakdown.briefcasesTotal)} Золотые кейсы: <b>${breakdown.briefcasesDone} / ${breakdown.briefcasesTotal}</b></div>
          <div class="ach-comp-item">${check(breakdown.businessesDone >= breakdown.businessesTotal)} Империя бизнесов: <b>${breakdown.businessesDone} / ${breakdown.businessesTotal}</b></div>
          <div class="ach-comp-item">${check(breakdown.hasStoryBook)} Книга бармена в клубе: <b>${breakdown.hasStoryBook ? 'Взята' : 'Нет'}</b></div>
          <div class="ach-comp-item">${check(breakdown.foundSecretAerocar)} Секретный аэрокар X-86: <b>${breakdown.foundSecretAerocar ? 'Найден' : 'Скрыт'}</b></div>
        </div>
      </div>

      <div class="ach-grid">
        ${ACHIEVEMENTS.map((a) => {
          const isUnlocked = this.unlockedAchievements.has(a.id);
          return `
            <div class="ach-card tier-${a.tier} ${isUnlocked ? 'unlocked' : 'locked'}">
              <div class="ach-card-icon">${a.icon}</div>
              <div class="ach-card-info">
                <div class="ach-card-head">
                  <span class="ach-card-title">${a.title}</span>
                  <span class="ach-card-badge">${isUnlocked ? '✓ ПОЛУЧЕНО' : '🔒 ЗАКРЫТО'}</span>
                </div>
                <div class="ach-card-desc">${a.description}</div>
              </div>
            </div>
          `;
        }).join('')}
      </div>
    `;
  }

  public closeAchievements(): void {
    this.achievementsOpen = false;
    this.achievementsModalEl.classList.add('hidden');
  }

  public showAchievementUnlock(def: AchievementDef): void {
    const el = document.createElement('div');
    el.className = `toast-item toast-achievement tier-${def.tier}`;
    el.innerHTML = `
      <div class="ach-toast-icon">${def.icon}</div>
      <div>
        <div class="ach-toast-kicker">🏆 ДОСТИЖЕНИЕ РАЗБЛОКИРОВАНО!</div>
        <div class="ach-toast-title">${def.title}</div>
        <div class="ach-toast-desc">${def.description}</div>
      </div>
    `;
    this.toastContainerEl.appendChild(el);
    setTimeout(() => {
      el.classList.add('fade-out');
      setTimeout(() => el.remove(), 400);
    }, 5600);
  }
}
