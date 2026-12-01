import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { AudioSystem } from './audio';
import {
  ACHIEVEMENTS,
  BUSINESSES,
  DIFFICULTY_CONFIGS,
  DIFFICULTY_RANK,
  getDistrictAt,
  HIDDEN_BRIEFCASES,
  INTERACTIVE_BUILDINGS,
  LANDMARKS,
  LANE_OFFSET,
  MISSIONS,
  NPC_STREET_LINES,
  OUTFIT_STYLES,
  POST_STORY_MISSIONS,
  PROTAGONIST_ORDER,
  PROTAGONISTS,
  ROAD_COORDS,
  STREET_INTERACTABLES,
  TAXI_DESTINATIONS,
  WEAPON_ORDER,
  WEAPONS,
} from './constants';
import { CUTSCENES, CutsceneManager } from './cutscenes';
import { applyEnvironmentDefaultLanguage, getLanguage, setLanguage } from './i18n';
import {
  Actor,
  CivilianActivity,
  ExplosiveProp,
  getRandomSidewalkSpawn,
  getSmartCrowdSpawnNear,
  GrenadeProjectile,
  PetCompanion,
  PickupKind,
  PlayerController,
  WorldPickup,
} from './entities';
import { HudManager } from './hud';
import { GymExerciseType, GymStationAnchor, InteriorManager } from './interiors';
import { MinimapRenderer } from './minimap';
import { MissionHost, MissionManager } from './missions';
import {
  getPassengerSeatWorldPos,
  LocalPlayerNetSnapshot,
  MultiplayerManager,
  WorldEntitySyncSource,
} from './multiplayer';
import {
  CctvCameraRig,
  CharacterAppearance,
  createCctvCameraMesh,
  createCctvTerminalMesh,
  createPursuitHelicopterMesh,
  createRoadblockMesh,
  IdlePose,
  PursuitChopperRig,
} from './models';
import { ParticleSystem, WorldBeacon } from './particles';
import { createTextureLibrary } from './textures';
import {
  AchievementId,
  CharacterId,
  CompletionBreakdown,
  DEFAULT_SETTINGS,
  DialogueLine,
  DifficultyConfig,
  DifficultyLevel,
  GameMode,
  GameSettings,
  InteractiveBuildingDef,
  MinimapBlip,
  MinimapCrimeZone,
  MissionDef,
  MpCoopMissionDonePayload,
  MpCoopMissionPayload,
  MpTransportMode,
  MpWorldHitPayload,
  OutfitStyleId,
  PoliceVisionCone,
  PostStoryMissionDef,
  PostStoryMissionId,
  ProtagonistId,
  SaveData,
  StreetInteractableDef,
  VehicleType,
  WantedHudState,
  WantedPhase,
  WeaponId,
  WeatherType,
} from './types';
import { normalizeAngle, Vehicle, VehicleRole } from './vehicles';
import { CityWorld } from './world';
import { yandexSdk } from './yandexSdk';

const SAVE_KEY = 'vera_noir_santa_vera_save_v3';
const SETTINGS_KEY = 'vera_noir_settings_v1';
const ACHIEVEMENTS_KEY = 'vera_noir_achievements_v1';

const BARTENDER_RUMORS = [
  'Шепну по секрету: за куполом Обсерватории Серра-Альта спрятана тайная площадка «Проекта X-86» с экспериментальной ЛЕТАЮЩЕЙ машиной! Возьми у меня на стойке книгу с сюжетом — на последней странице всё расписано.',
  'Говорят, в центре парка припарковано редкое коллекционное купе «Вера GT-Классик» — идеальная машина для ночных заездов по трассе «Вера-Ринг»!',
  'На конце длинного Пирса Сол-Бич у Колеса обозрения пришвартована жёлтая субмарина «Нептун-7». На ней можно доплыть до Острова Маяка и Острова Контрабандистов!',
  'На западной окраине открыт Международный аэропорт SVX — на взлётной полосе стоят трамплины для прыжков и ангар с редким спорткаром.',
  'Устал от темноты? Зайди в свою Квартиру-Убежище в Морро-Сол [E] или виллу в горах Серра-Альта и поспи — восстановишь силы и сохранишь прогресс.',
  'В Бутике «Неон-Мода» на Неон-Драйв можно сменить 3D-костюм, а в «Турбо-Бич» у пляжа — перекрасить машину в любой цвет и сбросить хвост.',
];

export class Game {
  private renderer: THREE.WebGLRenderer;
  private composer!: EffectComposer;
  private bloomPass!: UnrealBloomPass;
  private bloomEnabled = false;
  private autoBloomDisabled = false;
  private crowdStreamAccum = 0;
  private hudAccum = 1;
  private lastHudSnapKey = '';
  private tmpTracerFrom = new THREE.Vector3();
  private tmpTracerTo = new THREE.Vector3();
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;

  private world: CityWorld;
  private particles: ParticleSystem;
  private audio: AudioSystem;
  private missions: MissionManager;
  private cutscenes: CutsceneManager;
  private interiors: InteriorManager;
  private mp: MultiplayerManager;
  private hud: HudManager;
  private minimap: MinimapRenderer;
  private player: PlayerController;
  private petDog: PetCompanion | null = null;

  private isDoorTransitioning = false;
  private hasStoryBook = false;
  private lastCutsceneSpokenKey = '';
  private clubBeatTimer = 0;
  private clubBeatStep = 0;
  private livingEventTimer = 28;
  private fireworkBurstsLeft = 0;
  private fireworkTimer = 0;

  private vehicles: Vehicle[] = [];
  private actors: Actor[] = [];
  private pickups: WorldPickup[] = [];
  private explosives: ExplosiveProp[] = [];
  private grenades: GrenadeProjectile[] = [];
  private beacons: WorldBeacon[] = [];
  private nextEntityId = 1;

  // Game state & Santa Vera Economy
  private mode: GameMode = 'menu';
  private settings: GameSettings = { ...DEFAULT_SETTINGS };
  private settingsPausedPlay = false;
  private fpsFrames = 0;
  private fpsAccum = 0;
  private autoFpsAccum = 0;
  private autoFpsFrames = 0;
  private dynamicDprScale = 1.0;
  private minimapAccum = 1;
  private frameCounter = 0;
  private actorCullDist = 135;
  private vehCullDist = 215;

  // Multiplayer runtime state (PvP attacker tracking + synchronized online room race!)
  private lastAttackerMp: { id: string; name: string; timer: number } | null = null;
  private mpRaceActive = false;
  private mpRaceName = '';
  private mpRaceCheckpoints: { x: number; z: number }[] = [];
  private mpRaceIdx = 0;
  private mpRaceElapsed = 0;
  private lastNetPosX = 0;
  private lastNetPosZ = 0;
  private lastNetPosMs = 0;
  private netVelX = 0;
  private netVelZ = 0;
  private mpPassenger: { driverId: string; driverName: string; seatIdx: number; leanTimer: number } | null = null;
  private guestClaimedVehicleIds = new Set<number>();
  private remoteCoopMission: MpCoopMissionPayload | null = null;
  private coopMissionSyncAccum = 0;
  private lastCoopMissionHash = '';
  private actorVelCache = new Map<number, { x: number; z: number; vx: number; vz: number }>();
  private vehVelCache = new Map<number, { x: number; z: number; vx: number; vz: number }>();
  private cash = 900;
  private ownedBusinesses: Set<string> = new Set();
  private ownedOutfits: Set<OutfitStyleId> = new Set(['default']);
  private storeRobCooldowns = new Map<string, number>();
  private rumorIndex = 0;
  private passiveIncomeTimer = 20;
  private wantedLevel = 0;
  private wantedCooldown = 0;
  private wantedCooling = false;
  private wantedPhase: WantedPhase = 'none';
  private lastKnownPos: { x: number; z: number } | null = null;
  private timeSincePoliceSawPlayer = 0;
  private evadeTimer = 0;
  private evadeDuration = 16;
  private arrestTimer = 0;
  private policeLethalAuthorized = false;
  private playerInPoliceSight = false;
  private hiddenBonusActive = false;
  private policeSpawnTimer = 0;
  private roadblockSpawnTimer = 0;
  private dispatchCode = '';
  private dispatchText = '';
  private dispatchTimer = 0;
  private lastVisionCones: PoliceVisionCone[] = [];

  // === REALISTIC WANTED / HEAT / WITNESS / CCTV / EVIDENCE SYSTEM ===
  private heat = 0; // 0..100 persistent police intelligence even after wantedLevel hits 0!
  private faceKnown = false;
  private faceOnlyFromCctv = false;
  private knownOutfitId: OutfitStyleId | null = null;
  private flaggedVehicles: Set<Vehicle> = new Set();
  private activeTrackerVehicle: Vehicle | null = null;
  private vehicleTrackerTimer = 0;
  private trackerReportedVehicles: Set<Vehicle> = new Set();
  private armedExposed = false;
  private squadExposed = false;
  private cctvRecordings = 0;
  private maskedDuringCrime = false;
  private crimeZoneReAlertCooldown = 0;
  private lastDrivenVehicle: Vehicle | null = null;
  private crimeZones: Array<{
    id: string;
    x: number;
    z: number;
    radius: number;
    severity: number;
    districtName: string;
    outfitId: OutfitStyleId | null;
    vehicle: Vehicle | null;
    expiresAt: number;
  }> = [];
  private cctvCameras: Array<{
    id: string;
    x: number;
    z: number;
    baseYaw: number;
    curYaw: number;
    range: number;
    halfAngle: number;
    disabledUntil: number;
    alertTimer: number;
    rig: CctvCameraRig;
  }> = [];
  private cctvTerminals: Array<{
    id: string;
    name: string;
    x: number;
    z: number;
    mesh: THREE.Group;
  }> = [];
  private pendingReports: Array<{
    timer: number;
    stars: number;
    reason: string;
    lethal: boolean;
    x: number;
    z: number;
    source: 'alarm' | 'cctv';
    sawFace: boolean;
    sawOutfit: OutfitStyleId | null;
    vehicle: Vehicle | null;
  }> = [];
  private pursuitChopper: {
    rig: PursuitChopperRig;
    x: number;
    y: number;
    z: number;
    yaw: number;
    spotX: number;
    spotZ: number;
    orbitAngle: number;
    fireCooldown: number;
  } | null = null;
  private roadblocks: { group: THREE.Group; x: number; z: number }[] = [];
  private payNSprayCooldown = 0;
  private missionTriggerCooldown = 0;
  private bannerTimer = 0;
  private elapsed = 0;
  private screenShake = 0;

  // Side Activities: Street Race, Police Vigilante Patrol, Taxi Fare & Post-Story Contracts
  private streetRaceActive = false;
  private streetRacePoints: { x: number; z: number }[] = [];
  private streetRaceIdx = 0;
  private streetRaceTimer = 0;

  private vigilanteActive = false;
  private vigilanteTargetCar: Vehicle | null = null;
  private vigilanteLevel = 0;

  private freeRoamMode = false;
  private unlockedProtagonists: Set<ProtagonistId> = new Set(['mateo']);
  private completedSideMissions: Set<PostStoryMissionId> = new Set();
  private collectedBriefcases: Set<number> = new Set();

  private activeSideMission: {
    def: PostStoryMissionDef;
    stage: number;
    wave: number;
    holdTimer: number;
    timer: number | null;
    checkpoints: { x: number; z: number; label: string }[];
    cpIdx: number;
    enemies: Actor[];
    allies: Actor[];
    pickups: WorldPickup[];
    targetCar: Vehicle | null;
    chaserCar: Vehicle | null;
    stuntTargets: { x: number; z: number; label: string; done: boolean }[];
    objectiveText: string;
    subText: string;
  } | null = null;

  // Free-roam Friend Squad ([G] / Smartphone) + Dynamic Street World Events!
  private freeRoamSquad: Actor[] = [];
  private allyVoiceCooldown = 0;
  private worldEventCooldown = 85;
  private activeWorldEvent: {
    kind: 'armored_drop' | 'street_ambush' | 'speed_gate';
    title: string;
    x: number;
    z: number;
    reward: number;
    enemies: Actor[];
    pickup: WorldPickup | null;
    timer: number;
  } | null = null;

  private taxiJob: {
    destName: string;
    destX: number;
    destZ: number;
    timer: number;
    maxTimer: number;
    fare: number;
    streak: number;
  } | null = null;

  // World Interactivity state (ATMs, Vending, Gas, Scenic Benches, NPC Talk, Lights, Camera)
  private atmCooldowns: Map<string, number> = new Map();
  private isRidingTrain = false;
  private sittingBench: StreetInteractableDef | null = null;
  private sittingHealTimer = 0;
  private npcTalkCooldown = 0;
  private activeTalkingNpc: { actor: Actor; timer: number } | null = null;
  private customHeadlightsMode: 'auto' | 'off' | 'low' | 'high' = 'auto';
  private lastHeadlightVehicle: Vehicle | null = null;
  private playerHeadlightL!: THREE.SpotLight;
  private playerHeadlightR!: THREE.SpotLight;
  private playerHeadlightFill!: THREE.PointLight;
  private cameraViewMode: 0 | 1 | 2 = 0;
  private lootedBuildings: Set<string> = new Set();
  private combatVoiceCooldown = 0;
  private tvNewsIndex = 0;

  // Yandex Games SDK & Mobile Touch Controls state
  private platformPaused = false;
  private touchMoveX = 0;
  private touchMoveY = 0;
  private touchNitro = false;

  // Difficulty & Achievements state
  private unlockedAchievements: Set<AchievementId> = new Set();
  private campaignMinDifficulty: DifficultyLevel = 'classic';
  private foundSecretAerocar = false;
  private achievementsPausedPlay = false;
  private waterWarnCooldown = 0;
  private gymWorkoutTimer = 0;
  private sprintFatBurnAcc = 0;
  // Active Interactive Gym Equipment Workout State!
  private activeGymWorkout: {
    exercise: GymExerciseType;
    returnX: number;
    returnZ: number;
    returnYaw: number;
    savedWeapon: WeaponId;
    anchor: GymStationAnchor;
    weightTier: 0 | 1 | 2;
    progress: number;
    visualProgress: number;
    peakHoldTimer: number;
    stamina: number;
    exhausted: boolean;
    reps: number;
    distanceAcc: number;
    boxingAcc: number;
    combo: number;
    comboDecayTimer: number;
    strikeIndex: number;
    treadmillPace: number;
    muscleGained: number;
    fatBurned: number;
    feedback: string;
    feedbackColor: string;
  } | null = null;

  // Dialogue queue
  private dialogueQueue: DialogueLine[] = [];
  private activeDialogue: DialogueLine | null = null;
  private dialogueTimer = 0;

  // Animated Carjacking / Vehicle Entry State Machine!
  private carjackState: {
    vehicle: Vehicle;
    stage: 'approach' | 'open' | 'hijack' | 'climb';
    timer: number;
    duration: number;
    wasOccupied: boolean;
    driverEjected: boolean;
    climbStartX: number;
    climbStartZ: number;
  } | null = null;

  // Camera state
  private camYaw = Math.PI;
  private camPitch = 0.24;
  private camPos = new THREE.Vector3(-58, 8, 96);
  private camLook = new THREE.Vector3(-58, 2, 84);
  private isPointerLocked = false;
  private isDraggingCamera = false;
  private lastMouseX = 0;
  private lastMouseY = 0;

  // Input state
  private keys = new Set<string>();
  private mouseDown = false;
  private lastFrameTime = performance.now();

  constructor(private mountEl: HTMLElement, private uiEl: HTMLElement) {
    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
      stencil: false,
    });
    const initDpr = Math.min(window.devicePixelRatio || 1, 1.5);
    this.renderer.setPixelRatio(initDpr);
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.shadowMap.autoUpdate = false;
    this.renderer.shadowMap.needsUpdate = true;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.mountEl.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(62, window.innerWidth / window.innerHeight, 0.25, 1650);

    // Crisp IBL Reflections (glossy car clearcoat, chrome trim & glass skyscraper reflections!)
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const envTex = pmrem.fromScene(new RoomEnvironment(), 0.03).texture;
    this.scene.environment = envTex;
    this.scene.environmentIntensity = 0.68;
    pmrem.dispose();

    // High-Performance Post-Processing Pipeline (used on 'high' only; half-res bloom cuts fillrate 4x!)
    const bloomW = Math.max(1, Math.floor(window.innerWidth * 0.5));
    const bloomH = Math.max(1, Math.floor(window.innerHeight * 0.5));
    const msaaTarget = new THREE.WebGLRenderTarget(
      Math.max(1, Math.floor(window.innerWidth * initDpr)),
      Math.max(1, Math.floor(window.innerHeight * initDpr)),
      {
        type: THREE.HalfFloatType,
        samples: 0,
      }
    );
    this.composer = new EffectComposer(this.renderer, msaaTarget);
    this.composer.setPixelRatio(initDpr);
    this.composer.setSize(window.innerWidth, window.innerHeight);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloomPass = new UnrealBloomPass(
      new THREE.Vector2(bloomW, bloomH),
      0.1,
      0.22,
      1.12
    );
    this.composer.addPass(this.bloomPass);
    this.composer.addPass(new OutputPass());

    const textures = createTextureLibrary();
    this.world = new CityWorld(this.scene, textures);
    this.particles = new ParticleSystem(this.scene);

    // Pre-allocated real-time 3D Headlight SpotLights + near-bumper fill light for player's vehicle
    // (kept permanently in scene at intensity=0 when off so WebGL never stalls recompiling shaders!)
    this.playerHeadlightL = new THREE.SpotLight(0xfff4d6, 0, 62, 0.56, 0.78, 1.25);
    this.playerHeadlightR = new THREE.SpotLight(0xfff4d6, 0, 62, 0.56, 0.78, 1.25);
    this.playerHeadlightFill = new THREE.PointLight(0xfff4d6, 0, 15, 1.45);
    this.scene.add(
      this.playerHeadlightL,
      this.playerHeadlightL.target,
      this.playerHeadlightR,
      this.playerHeadlightR.target,
      this.playerHeadlightFill
    );

    this.audio = new AudioSystem();
    this.missions = new MissionManager();
    this.cutscenes = new CutsceneManager(this.scene);
    this.interiors = new InteriorManager(this.scene);
    this.mp = new MultiplayerManager(this.scene, {
      getGroundHeight: (x, z) => this.world.getGroundHeight(x, z),
      onChat: (msg) => this.hud.pushChatMessage(msg),
      onToast: (text, color) => this.hud.showToast(text, color),
      onRemoteFire: (from, to, weapon) => {
        this.particles.spawnBulletTracer(from, to, 0x38bdf8);
        const d = Math.hypot(from.x - this.player.x, from.z - this.player.z);
        if (d < 85) this.audio.playWeaponSound(weapon, Math.max(0.15, 1 - d / 85));
      },
      onRemoteHorn: (x, z) => {
        const d = Math.hypot(x - this.player.x, z - this.player.z);
        if (d < 60) this.audio.playCarHorn();
      },
      onRemoteExplosion: (x, y, z, scale) => {
        this.particles.spawnExplosion(x, y, z, scale);
        const d = Math.hypot(x - this.player.x, z - this.player.z);
        if (d < 120) this.audio.playExplosion(Math.max(0.2, 1 - d / 120));
      },
      onReceiveDamage: (fromId, fromName, damage) => {
        if (this.mode !== 'playing' || !this.player.alive) return;
        this.lastAttackerMp = { id: fromId, name: fromName, timer: 6.0 };
        this.damagePlayer(damage);
        this.hud.showToast(`⚔️ ${fromName} попал по вам (-${Math.round(damage)} HP)!`, '#f43f5e');
      },
      onWorldSync: (timeOfDay, weather) => {
        this.world.setTimeOfDay(timeOfDay);
        if (this.world.weather !== weather) this.world.setWeather(weather);
      },
      onRaceChallenge: (starterName, routeName, checkpoints) => {
        this.acceptMultiplayerRace(starterName, routeName, checkpoints);
      },
      onHostWantedSync: (stars) => {
        if (this.mp.isGuestMirrorMode()) {
          this.wantedLevel = stars;
          this.wantedPhase = stars > 0 ? 'pursuit' : 'none';
        }
      },
      onHostReceiveWorldHit: (hit) => {
        this.handleHostWorldHit(hit);
      },
      onHostReceiveClaimVehicle: (vehId) => {
        this.handleHostClaimVehicle(vehId);
      },
      onHostReceiveCrime: (stars, x, z) => {
        if (this.mp.isHostAuthority()) {
          this.addCrime(stars, 'Сообщник в коопе привлёк внимание полиции!', true);
          this.lastKnownPos = { x, z };
        }
      },
      onCoopMissionUpdate: (mission) => {
        this.handleRemoteCoopMissionUpdate(mission);
      },
      onCoopMissionDone: (done) => {
        this.handleRemoteCoopMissionDone(done);
      },
      onHostCoopMissionRequest: (missionId, requesterName) => {
        this.launchCoopStoryMission(missionId, requesterName);
      },
      onCoopKillReward: (cash, label) => {
        this.cash += cash;
        this.audio.playPickup();
        this.hud.showToast(`🤝 ${label} (+$${cash})`, '#4ade80');
      },
      onStateChange: () => {
        if (!this.mp.isConnected()) {
          this.remoteCoopMission = null;
          this.guestClaimedVehicleIds.clear();
          if (this.mpPassenger) this.exitPassengerSeat(true);
        }
        this.hud.syncMultiplayer(this.mp.getHudSnapshot());
      },
    });

    for (let i = 0; i < 6; i++) {
      this.beacons.push(this.particles.createBeacon());
    }

    this.player = new PlayerController(LANDMARKS.garageSpawn.x, LANDMARKS.garageSpawn.z);
    this.syncPlayerGround();
    this.scene.add(this.player.rootGroup);

    this.hud = new HudManager(this.uiEl, {
      onStartNewGame: () => this.startNewGame(),
      onContinueGame: () => this.continueSavedGame(),
      onStartFreeRoam: () => this.startFreeRoam(),
      onResumeGame: () => this.setMode('playing'),
      onOpenPhone: () => {
        this.setMode('phone');
        this.audio.playUiClick();
      },
      onOpenSettings: () => this.openSettingsPanel(),
      onCloseSettings: () => this.closeSettingsPanel(),
      onUpdateSettings: (partial) => this.updateSettings(partial),
      onResetSettings: () => this.resetSettings(),
      onResetSaveData: () => this.wipeSavedProgress(),
      onSelectRadioStation: (idx) => {
        const st = this.audio.setRadioStation(idx);
        this.hud.showToast(`♫ Авторадио: ${st.name}`, st.accent);
      },
      onTestSound: (ch) => this.audio.playTestSound(ch),
      onStartMission: (id) => this.startMissionWithFastTravel(id),
      onAbortMission: () => {
        this.missions.abortMission(this.createMissionHost());
        this.hud.showToast('Миссия прервана', '#f59e0b');
        this.setMode('playing');
      },
      onStartSideMission: (id) => this.startPostStoryMission(id),
      onAbortSideMission: () => this.abortPostStoryMission(),
      onSelectProtagonist: (id) => this.switchProtagonist(id),
      onBuyItem: (item) => this.handleShopPurchase(item),
      onBuyBusiness: (bizId) => this.handleBuyBusiness(bizId),
      onAdoptDog: () => this.handleAdoptDog(),
      onToggleFreeRoamSquad: () => this.toggleFreeRoamSquad(),
      onToggleMask: () => this.toggleMask(),
      onChangeTrunkOutfit: () => this.changeOutfitFromTrunk(),
      onDropHotWeapon: () => this.dropHotWeapon(),
      onWipeCctv: () => this.tryWipeCctvFootage(),
      onWatchRewardedBonus: () => this.triggerRewardedBonusAd(),
      onTouchMove: (x, y) => {
        this.touchMoveX = x;
        this.touchMoveY = y;
      },
      onTouchLook: (dx, dy) => {
        if (this.mode !== 'playing') return;
        const sens = 0.0055 * this.settings.mouseSensitivity;
        this.camYaw -= dx * sens;
        this.camPitch = THREE.MathUtils.clamp(this.camPitch + dy * sens * 0.65, -0.35, 0.72);
      },
      onTouchFire: (down) => {
        this.audio.unlock();
        this.mouseDown = down;
      },
      onTouchJump: () => {
        if (this.mode !== 'playing') return;
        if (!this.player.vehicle && !this.mpPassenger && !this.carjackState && this.player.alive) {
          if (this.sittingBench) this.standUpFromBench();
          else this.triggerOnFootJumpOrRoll(false);
        }
      },
      onTouchCycleWeapon: () => {
        if (this.mode !== 'playing') return;
        const order: WeaponId[] = ['fists', 'pistol', 'smg', 'rifle', 'grenade'];
        const owned = order.filter((w) => this.player.unlockedWeapons.has(w));
        if (owned.length <= 1) return;
        const idx = owned.indexOf(this.player.weapon);
        this.trySelectWeapon(owned[(idx + 1) % owned.length]);
      },
      onTouchNitro: (down) => {
        this.touchNitro = down;
      },
      onStartStreetRace: () => this.startStreetRace(),
      onStartTaxiJob: () => this.startTaxiJobFromPhone(),
      onCasinoBet: (bet, stake) => this.handleCasinoBet(bet, stake),
      onPlaySlots: (stake) => this.handlePlaySlots(stake),
      onSetTimePreset: (preset) => {
        this.world.setTimePreset(preset);
        this.hud.showToast(`Время суток: ${this.world.getTimePhaseLabel()} (${this.world.getFormattedClock()})`, '#38bdf8');
      },
      onAdvanceTime: (hours) => {
        this.world.advanceTimeHours(hours);
        this.hud.showToast(`Время перемотано: ${this.world.getFormattedClock()} (${this.world.getTimePhaseLabel()})`, '#fde047');
      },
      onSetWeather: (weather) => {
        this.world.setWeather(weather);
        const labels: Record<WeatherType, string> = {
          clear: 'Ясная тропическая погода',
          rain: 'Тропический ливень (дороги скользкие!)',
          storm: 'Ураган «Кассандра»! Осторожно на поворотах!',
          fog: 'Плотный океанский туман',
        };
        this.hud.showToast(labels[weather], '#38bdf8');
      },
      onToggleMute: () => {
        this.updateSettings({ muted: !this.settings.muted }, true);
      },
      onCycleRadio: () => {
        const st = this.audio.cycleRadio();
        this.hud.showToast(`Радио: ${st.name}`, st.accent);
      },
      onTriggerCheat: (code) => this.applyCheat(code),
      onReturnToMenu: () => {
        this.hud.closeSettings();
        this.settingsPausedPlay = false;
        this.exitPointerLock();
        this.setMode('menu');
      },
      onCutsceneNext: () => {
        this.audio.stopVoice();
        this.cutscenes.advanceShot(this.world);
      },
      onCutsceneSkip: () => {
        this.audio.stopVoice();
        this.cutscenes.skip();
      },
      onCloseInterior: () => {
        this.audio.playUiClick();
        this.setMode('playing');
      },
      onExitInteriorRoom: () => this.exitBuildingRoom(),
      onInteriorAction: (action, payload) => this.handleInteriorAction(action, payload),
      onInteractButtonClick: () => this.handleContextualInteract(),
      onGymPump: () => this.pumpGymWorkout(),
      onGymCycleWeight: () => this.cycleGymWeight(),
      onGymExit: () => this.stopGymWorkout(),
      onOpenMultiplayer: () => this.openMultiplayerPanel(),
      onCloseMultiplayer: () => this.closeMultiplayerPanel(),
      onMpConnect: (opts) => this.connectMultiplayer(opts),
      onMpDisconnect: () => {
        if (this.mpPassenger) this.exitPassengerSeat(true);
        this.remoteCoopMission = null;
        this.mp.disconnect();
      },
      onMpTogglePvp: (enabled) => this.mp.setPvpEnabled(enabled),
      onMpTeleportToPlayer: (playerId) => this.teleportToRemotePlayer(playerId),
      onMpStartRoomRace: () => this.launchMultiplayerRoomRace(),
      onMpStartCoopMission: (missionId) => this.launchCoopStoryMission(missionId),
      onMpSendChat: (text) => this.mp.sendChat(text),
      onOpenStoryBook: () => this.openStoryBookReader(),
      onCloseStoryBook: () => this.closeStoryBookReader(),
      onSpeakStoryPage: (text) => {
        this.audio.unlock();
        this.audio.speakDialogue(text, 'narrator');
      },
      onSelectDifficulty: (diff) => this.selectDifficulty(diff),
      onOpenAchievements: () => this.openAchievementsPanel(),
      onCloseAchievements: () => this.closeAchievementsPanel(),
      onSetLanguage: (lang) => {
        this.audio.stopVoice();
        setLanguage(lang, true);
        yandexSdk.syncLanguage(lang);
        this.updateSettings({ language: lang }, this.hud.isSettingsOpen());
        this.hud.syncLanguageButtons();
        this.audio.playUiClick();
      },
    });

    this.minimap = new MinimapRenderer(this.hud.minimapCanvas);
    this.loadSettings();
    this.loadAchievements();
    window.addEventListener('vera-shop-action', (ev: Event) => {
      const id = (ev as CustomEvent<{ id?: string }>).detail?.id;
      if (!id) return;
      const applyReward = () => {
        if (id === 'yan_50k') {
          this.cash += 50000;
          this.hud.showToast('💎 Получено +50 000 $ за Яны!', '#a855f7');
        } else if (id === 'yan_vip') {
          this.player.armor = 200;
          this.player.hp = this.player.maxHp;
          this.hud.showToast('🛡️ VIP-Арсенал: Броня 200 и полное HP!', '#ec4899');
        } else if (id === 'yan_250k') {
          this.cash += 250000;
          this.player.hp = this.player.maxHp;
          this.hud.showToast('👑 Мега-пак: +250 000 $ и полное HP!', '#eab308');
        } else if (id === 'ad_10k') {
          this.cash += 10000;
          this.hud.showToast('📺 Награда за рекламу: +10 000 $!', '#22c55e');
        } else if (id === 'ad_heal') {
          this.player.hp = this.player.maxHp;
          this.player.armor = Math.max(this.player.armor, 100);
          this.hud.showToast('❤️ Награда за рекламу: полное HP и Броня!', '#38bdf8');
        } else if (id === 'ad_clear_wanted') {
          this.wantedLevel = 0;
          this.hud.showToast('🚔 Розыск полиции сброшен (0 ★)!', '#fb923c');
        }
      };

      if (id.startsWith('yan_')) {
        void yandexSdk.purchaseYandexProduct(id).then((ok) => {
          if (ok) applyReward();
          else this.hud.showToast('💎 Покупка за Яны доступна на платформе Яндекс Игр', '#94a3b8');
        });
      } else if (id.startsWith('ad_')) {
        yandexSdk.showRewardedAd(
          () => applyReward(),
          (rewarded) => {
            if (!rewarded) this.hud.showToast('📺 Просмотр рекламы отменён', '#94a3b8');
          }
        );
      }
    });
    this.campaignMinDifficulty = this.settings.difficulty;
    this.applySettings();
    this.hud.syncAchievementsCount(this.unlockedAchievements);
    this.hud.setHasSave(this.hasSavedData());
    this.hud.syncMultiplayer(this.mp.getHudSnapshot());

    this.populateOpenWorld();
    this.bindInputs();
    this.setMode('menu');
    this.initYandexPlatform();

    // Auto-join multiplayer room if opened via an invite link (?room=CODE)
    try {
      const params = new URLSearchParams(window.location.search);
      const inviteRoom = params.get('room');
      if (inviteRoom && inviteRoom.trim()) {
        const mpParam = params.get('mp');
        const inviteMode: MpTransportMode =
          mpParam === 'gamepush' || mpParam === 'auto_ws' || mpParam === 'local_tabs' || mpParam === 'quick_cloud'
            ? mpParam
            : 'gamepush';
        const savedName = this.mp.getHudSnapshot().playerName;
        this.connectMultiplayer({
          mode: inviteMode,
          roomCode: inviteRoom.trim().toUpperCase(),
          playerName: savedName,
        });
      }
    } catch {
      // ignore invalid URL search params
    }

    requestAnimationFrame((t) => this.loop(t));
  }

  private populateOpenWorld(): void {
    // Parked iconic starter & showcase vehicles across the 7x7 Mega-City
    this.spawnSurveillanceNetwork();
    this.spawnVehicle('sports', LANDMARKS.garageCarBay.x, LANDMARKS.garageCarBay.z, 0, 'parked', 0xff2a6d);
    this.spawnVehicle('suv', -46, 72, Math.PI, 'parked', 0x1e293b);
    this.spawnVehicle('sports', 222, 20, 0, 'parked', 0xfbbf24); // Outside Sol-Beach Casino
    this.spawnVehicle('sports', LANDMARKS.dealershipSpawn.x, LANDMARKS.dealershipSpawn.z, 0, 'parked', 0x05d9e8);
    this.spawnVehicle('police', -82, 34, Math.PI / 2, 'parked', 0x0f172a);
    this.spawnVehicle('sedan', 56, -46, 0, 'parked', 0x10b981);
    this.spawnVehicle('sedan', -132, 160, Math.PI / 2, 'parked', 0xf59e0b); // Near Safehouse
    this.spawnVehicle('sedan', 245, -72, 0, 'parked', 0xfacc15, true); // Parked Yellow Taxi at Sol-Beach!

    // Grounded Signature Vehicles ready to explore (no unbalanced flying cars!)
    this.spawnVehicle('hovercar', LANDMARKS.hovercarPad.x, LANDMARKS.hovercarPad.z, 0, 'parked', 0x0ea5e9);
    const boat = this.spawnVehicle('sub', 368, 10.2, Math.PI / 2, 'parked', 0xfacc15);
    boat.y = -0.1;
    const baysideSub = this.spawnVehicle('sub', 347, 196, Math.PI / 2, 'parked', 0x06b6d4);
    baysideSub.y = -0.1;

    // ─── EXPANDED WORLD VEHICLES: Airport SVX, Vera-Ring GP, Serra Alta Hills & Smuggler's Island ───
    // 1. Airport SVX (West): Hangar supercar, classic GT coupe on runway, airport security patrol & cargo van
    this.spawnVehicle('sports', LANDMARKS.airportHangar.x + 8, LANDMARKS.airportHangar.z + 18, Math.PI / 2, 'parked', 0xf97316);
    this.spawnVehicle('hovercar', LANDMARKS.airportRunwayStart.x, LANDMARKS.airportRunwayStart.z - 25, Math.PI, 'parked', 0x38bdf8);
    this.spawnVehicle('police', LANDMARKS.airportTerminal.x + 14, LANDMARKS.airportTerminal.z - 16, Math.PI, 'parked', 0x0f172a);
    this.spawnVehicle('van', LANDMARKS.airportTerminal.x + 18, LANDMARKS.airportTerminal.z + 32, 0, 'parked', 0xe2e8f0);

    // 2. Vera-Ring GP Raceway (Southwest): 3 Racing Supercars lined up on the starting grid!
    this.spawnVehicle('sports', LANDMARKS.veraRingStart.x - 4, LANDMARKS.veraRingStart.z - 5, Math.PI / 2, 'parked', 0xef4444);
    this.spawnVehicle('sports', LANDMARKS.veraRingStart.x - 4, LANDMARKS.veraRingStart.z + 5, Math.PI / 2, 'parked', 0x22d3ee);
    this.spawnVehicle('sports', LANDMARKS.veraRingStart.x - 14, LANDMARKS.veraRingStart.z, Math.PI / 2, 'parked', 0xa855f7);

    // 3. Serra Alta Hills & Observatory (North): Luxury cliffside supercars, Observatory GT & SECRET FLYING AEROCAR!
    this.spawnVehicle('sports', LANDMARKS.hillsVilla.x - 24, LANDMARKS.hillsVilla.z + 20, Math.PI / 2, 'parked', 0xf43f5e);
    this.spawnVehicle('suv', LANDMARKS.hillsVilla.x + 14, LANDMARKS.hillsVilla.z + 12, -Math.PI / 2, 'parked', 0x0f172a);
    this.spawnVehicle('hovercar', LANDMARKS.observatory.x + 28, LANDMARKS.observatory.z + 22, Math.PI, 'parked', 0xf59e0b);
    // Secret hidden flying prototype «Вера-Аэро X-86» tucked behind Observatory Hill!
    this.spawnVehicle('aerocar', LANDMARKS.secretAerocar.x, LANDMARKS.secretAerocar.z, 0.35, 'parked', 0xdbe4ee);

    // 4. Smuggler's Island (Southeast Ocean): Hidden contraband sub + getaway SUV!
    const smugglerSub = this.spawnVehicle('sub', LANDMARKS.smugglersIsland.x - 42, LANDMARKS.smugglersIsland.z, -Math.PI / 2, 'parked', 0x22c55e);
    smugglerSub.y = -0.1;
    this.spawnVehicle('suv', LANDMARKS.smugglersIsland.x + 10, LANDMARKS.smugglersIsland.z + 16, -Math.PI / 2, 'parked', 0x1e293b);

    // === 5–8. 4 NEW MEGA-EXPANSION DISTRICT VEHICLES ===
    // 5. Steel City Industrial Park (West): Heavy cargo van, classic GT coupe & off-road SUV
    this.spawnVehicle('van', LANDMARKS.steelCityTuning.x - 16, LANDMARKS.steelCityTuning.z + 8, 0, 'parked', 0xf97316);
    this.spawnVehicle('hovercar', LANDMARKS.steelCityTuning.x - 16, LANDMARKS.steelCityTuning.z - 12, Math.PI, 'parked', 0xfacc15);
    this.spawnVehicle('suv', -565, -80, 0, 'parked', 0x334155);

    // 6. Palma Keys Resort Island (East across Golden Suspension Bridge): Luxury supercars & resort classic GT!
    this.spawnVehicle('sports', LANDMARKS.palmaKeysHotel.x - 14, LANDMARKS.palmaKeysHotel.z + 12, Math.PI / 2, 'parked', 0x2dd4bf);
    this.spawnVehicle('hovercar', LANDMARKS.palmaKeysBoutique.x - 8, LANDMARKS.palmaKeysBoutique.z + 12, 0, 'parked', 0xf43f5e);
    this.spawnVehicle('sports', 595, -82, -Math.PI / 2, 'parked', 0xf8fafc);

    // 7. San Valley Suburbs & Highway-66 (Far North): Diner cruiser, gas station SUV & ranch sedan!
    this.spawnVehicle('hovercar', LANDMARKS.sanValleyCafe.x - 14, LANDMARKS.sanValleyCafe.z - 8, Math.PI / 2, 'parked', 0xef4444);
    this.spawnVehicle('suv', LANDMARKS.sanValleyGas.x + 16, LANDMARKS.sanValleyGas.z - 8, -Math.PI / 2, 'parked', 0x16a34a);
    this.spawnVehicle('sedan', -270, -562, Math.PI / 2, 'parked', 0x3b82f6);

    // 8. Fort Vera Naval Harbor (Far South): Harbor armored van, sports car & ocean sub!
    this.spawnVehicle('van', LANDMARKS.fortVeraHarbor.x + 36, LANDMARKS.fortVeraHarbor.z - 22, -Math.PI / 2, 'parked', 0x475569);
    this.spawnVehicle('sports', -120, 415, Math.PI / 2, 'parked', 0x38bdf8);
    const fortSub = this.spawnVehicle('sub', 280, 445, Math.PI / 2, 'parked', 0x06b6d4);
    fortSub.y = -0.1;

    // === 9–12. 4 BRAND-NEW GTA-VI EXPANSION DISTRICTS & NEW VEHICLES! ===
    // 9. Neon-Chinatown: Cyberbike «Вайпер-900» & Retro Muscle «Валькирия V8»!
    this.spawnVehicle('moto', LANDMARKS.chinatownArch.x + 12, LANDMARKS.chinatownArch.z + 16, 0, 'parked', 0xff2a6d);
    this.spawnVehicle('muscle', LANDMARKS.vikiHideout.x + 14, LANDMARKS.vikiHideout.z + 12, Math.PI / 2, 'parked', 0xf59e0b);
    // 10. Bayside Marina: Hypercar «Солярис Apex» & Muscle V8 parked cleanly on the waterfront & pier!
    this.spawnVehicle('supercar', 284, 194, Math.PI / 2, 'parked', 0x05d9e8);
    this.spawnVehicle('muscle', 258, 186, 0, 'parked', 0xdc2626);
    // 11. Vista Heights: Millionaire «Солярис Apex» & Cyberbike at the panoramic lookout!
    this.spawnVehicle('supercar', LANDMARKS.vistaLookout.x + 16, LANDMARKS.vistaLookout.z + 14, -Math.PI / 2, 'parked', 0xa855f7);
    this.spawnVehicle('moto', LANDMARKS.vistaVilla.x - 16, LANDMARKS.vistaVilla.z + 24, 0, 'parked', 0x05d9e8);
    // 12. Canyon Speedway & Bunker: Lifted 6x6 Monster Truck «Голиаф 6x6» & Track Muscle V8!
    this.spawnVehicle('monster', LANDMARKS.dannyBunker.x + 14, LANDMARKS.dannyBunker.z + 12, -Math.PI / 2, 'parked', 0x14532d);
    this.spawnVehicle('muscle', LANDMARKS.canyonSpeedway.x + 54, LANDMARKS.canyonSpeedway.z, Math.PI, 'parked', 0xfacc15);
    // Plus a Cyberbike & Muscle parked right in Central Santa Vera for instant discovery!
    this.spawnVehicle('moto', LANDMARKS.garageSpawn.x + 18, LANDMARKS.garageSpawn.z + 12, Math.PI / 2, 'parked', 0x22c55e);

    // === 13–16. VICE CITY GRAND EXPANSION PARKED EXOTICS & MARINA SUB ===
    // 13. Starfish Mansion Courtyard Supercar & South Starfish Yacht Pier Submarine «Нептун-7»!
    this.spawnVehicle('supercar', 508, 376, 0, 'parked', 0xff2a6d);
    this.spawnVehicle('sports', 588, 415, -Math.PI / 2, 'parked', 0xf8fafc);
    this.spawnVehicle('sub', 556, 496, Math.PI, 'parked', 0xfacc15);
    // 14. Little Havana Cuban Classic Muscle & Tropicana Cruiser!
    this.spawnVehicle('muscle', -454, 415, Math.PI / 2, 'parked', 0xf97316);
    this.spawnVehicle('hovercar', -596, 415, Math.PI / 2, 'parked', 0x2dd4bf);
    // 15. Vice Point North: Ocean View Hotel Sports Coupe & Vice Point Mall Hypercar!
    this.spawnVehicle('sports', 575, -455, 0, 'parked', 0xff2a6d);
    this.spawnVehicle('supercar', 454, -396, Math.PI / 2, 'parked', 0x05d9e8);
    // 16. Vera InterGlobal Movie Studios: Stunt Cyberbike & Classic Film Hero Car!
    this.spawnVehicle('hovercar', -540, -536, Math.PI / 2, 'parked', 0xe879f9);
    this.spawnVehicle('moto', -580, -536, 0, 'parked', 0xfacc15);

    // 44 Ambient smart core-city traffic cars (Muscle V8s, Hypercars, Cyberbikes, Taxis, Vans & Calm Cruisers!)
    const trafficTypes: VehicleType[] = ['sedan', 'muscle', 'suv', 'sports', 'moto', 'van', 'supercar', 'hovercar', 'sedan'];
    for (let i = 0; i < 44; i++) {
      const axis: 'x' | 'z' = i % 2 === 0 ? 'x' : 'z';
      const roadIdx = (i % (ROAD_COORDS.length - 2)) + 1;
      const dir: 1 | -1 = i % 3 === 0 ? -1 : 1;
      const roadC = ROAD_COORDS[roadIdx];
      const along = -225 + ((i * 39) % 450);
      const x = axis === 'x' ? along : roadC + (dir > 0 ? -LANE_OFFSET : LANE_OFFSET);
      const z = axis === 'z' ? along : roadC + (dir > 0 ? LANE_OFFSET : -LANE_OFFSET);
      const yaw = axis === 'x' ? (dir > 0 ? Math.PI / 2 : -Math.PI / 2) : dir > 0 ? 0 : Math.PI;
      const isTaxi = i % 5 === 1;
      const isCalmPatrol = i % 11 === 10;
      const vType: VehicleType = isCalmPatrol ? 'police' : isTaxi ? 'sedan' : trafficTypes[i % trafficTypes.length];
      const v = this.spawnVehicle(vType, x, z, yaw, 'traffic', isCalmPatrol ? 0x0f172a : undefined, isTaxi);
      v.sirenActive = false;
      v.aiAxis = axis;
      v.aiRoadIndex = roadIdx;
      v.aiDir = dir;
    }

    // 28 Regional Highway & Island Loop Traffic Vehicles (Grand Coastal Ring, Starfish Bridges, Little Havana, Vice Point & Highway-66!)
    const regionalLoops: { type: VehicleType; taxi?: boolean; color?: number; pts: { x: number; z: number }[] }[] = [
      // Grand Eastern Coastal & Island Loop: Palma Keys <-> Vice Point North <-> Starfish Island!
      {
        type: 'sports',
        color: 0xff2a6d,
        pts: [
          { x: 565, z: -535 }, { x: 565, z: -352 }, { x: 565, z: -215 }, { x: 632, z: -215 },
          { x: 632, z: 25 }, { x: 612, z: 180 }, { x: 612, z: 415 }, { x: 464, z: 415 },
          { x: 464, z: 312 }, { x: 612, z: 312 }, { x: 612, z: 180 }, { x: 632, z: -140 },
          { x: 505, z: -140 }, { x: 505, z: -215 }, { x: 565, z: -260 },
        ],
      },
      // Golden Bridge <-> Palma Keys Resort Express
      {
        type: 'supercar',
        color: 0x05d9e8,
        pts: [
          { x: 245, z: -140 }, { x: 485, z: -140 }, { x: 632, z: -140 },
          { x: 632, z: 25 }, { x: 505, z: 25 }, { x: 505, z: -140 },
        ],
      },
      // Southern Harbor & Starfish Bridge Loop: Little Havana <-> Fort Vera <-> Starfish Island!
      {
        type: 'muscle',
        color: 0xf97316,
        pts: [
          { x: -615, z: 415 }, { x: -444, z: 415 }, { x: -140, z: 415 }, { x: 120, z: 415 },
          { x: 345, z: 415 }, { x: 585, z: 415 }, { x: 585, z: 312 }, { x: 464, z: 312 },
          { x: 464, z: 415 }, { x: 120, z: 415 }, { x: -350, z: 415 }, { x: -444, z: 488 }, { x: -615, z: 488 },
        ],
      },
      // Northern Highway-66 Scenic Express: Vera Studios <-> San Valley <-> Vice Point Mall!
      {
        type: 'hovercar',
        color: 0xfacc15,
        pts: [
          { x: -610, z: -545 }, { x: -245, z: -545 }, { x: 35, z: -545 }, { x: 340, z: -545 },
          { x: 565, z: -545 }, { x: 565, z: -352 }, { x: 245, z: -352 }, { x: 245, z: -545 },
          { x: -245, z: -545 }, { x: -575, z: -545 },
        ],
      },
      // Western Industrial & Little Havana Loop: Steel City <-> Little Havana <-> Vera-Ring!
      {
        type: 'suv',
        color: 0x38bdf8,
        pts: [
          { x: -574, z: -220 }, { x: -574, z: 165 }, { x: -574, z: 415 },
          { x: -444, z: 415 }, { x: -444, z: 202 }, { x: -444, z: 314 }, { x: -574, z: 248 },
        ],
      },
    ];
    for (let li = 0; li < regionalLoops.length; li++) {
      const loop = regionalLoops[li];
      const carsOnLoop = li === 0 || li === 2 || li === 3 ? 6 : 5;
      for (let k = 0; k < carsOnLoop; k++) {
        const startIdx = Math.floor((k / carsOnLoop) * loop.pts.length) % loop.pts.length;
        const p0 = loop.pts[startIdx];
        const p1 = loop.pts[(startIdx + 1) % loop.pts.length];
        const yaw = Math.atan2(p1.x - p0.x, p1.z - p0.z);
        const isTaxi = (li + k) % 4 === 1;
        const vType: VehicleType = isTaxi
          ? 'sedan'
          : k === 0
          ? loop.type
          : trafficTypes[(li * 3 + k) % trafficTypes.length];
        const rv = this.spawnVehicle(vType, p0.x, p0.z, yaw, 'traffic', k === 0 ? loop.color : undefined, isTaxi);
        rv.waypoints = loop.pts;
        rv.waypointIdx = (startIdx + 1) % loop.pts.length;
      }
    }

    // 185+ Living Citizens across ALL 25 Districts (Sol-Beach, Starfish Island, Little Havana, Vice Point, Vera Studios, Downtown & Sidewalks!)
    // 22 Beachgoers, Roller-Skaters, Tourists, Volleyball players & Boardwalk joggers strictly on dry Sol-Beach & Sunset Pier!
    const beachSpots: [number, number, CivilianActivity, CharacterAppearance][] = [
      [274, -176, 'roller_cruise', 'skater'],
      [274, -108, 'jog', 'beach'],
      [274, -40, 'roller_cruise', 'skater'],
      [274, 30, 'jog', 'beach'],
      [274, 115, 'roller_cruise', 'skater'],
      [306, -42, 'beach_chill', 'beach'], // Playing volleyball on North Sol-Beach Court!
      [306, -34, 'beach_chill', 'beach'], // Playing volleyball across the net!
      [306, 68, 'beach_chill', 'beach'],  // Playing volleyball on South Court!
      [306, 76, 'beach_chill', 'beach'],
      [295, -80, 'beach_chill', 'beach'],
      [305, -22, 'tourist_photo', 'tourist'],
      [292, 55, 'beach_chill', 'beach'],
      [310, 125, 'tourist_photo', 'tourist'],
      [330, 0, 'walk', 'tourist'], // Walking along Grand Sunset Pier!
      [360, -2, 'tourist_photo', 'tourist'], // Sightseeing on Sunset Pier!
      [388, 2, 'beach_chill', 'beach'], // Near Ferris Wheel on Sunset Pier!
      [272, -62, 'chat', 'beach'], // Outside Beach Cafe
      [266, -74, 'phone_call', 'tourist'],
      [266, 18, 'chat', 'skater'],
      [266, 82, 'walk', 'beach'],
      [300, -185, 'beach_chill', 'tourist'],
      [304, 12, 'beach_chill', 'beach'],
    ];
    for (const [bx, bz, act, app] of beachSpots) {
      const safe = this.world.resolveCircleCollision(bx, bz, 0.7);
      this.spawnActor('civilian', safe.x, safe.z, 'fists', 45, undefined, act, app);
    }

    // Living NPCs across Expansion Districts (Palma Keys, Steel City, San Valley, Fort Vera, Chinatown, Bayside, Vista, Canyon + 4 NEW Vice City Districts!)
    const newDistrictNpcs: [number, number, CivilianActivity, CharacterAppearance][] = [
      // Palma Keys, Steel City, San Valley & Fort Vera
      [568, -68, 'beach_chill', 'beach'],
      [608, -162, 'walk', 'suit'],
      [530, -34, 'walk', 'clubber'],
      [584, -158, 'tourist_photo', 'tourist'],
      [554, -96, 'roller_cruise', 'skater'],
      [-544, 128, 'walk', 'vendor'],
      [-554, -92, 'walk', 'civilian'],
      [-146, -526, 'walk', 'civilian'],
      [118, -518, 'walk', 'vendor'],
      [62, 430, 'walk', 'civilian'],
      [-125, 428, 'walk', 'vendor'],
      // Neon-Chinatown, Bayside Marina, Vista Heights & Canyon Speedway
      [LANDMARKS.chinatownArch.x - 10, LANDMARKS.chinatownArch.z + 10, 'chat', 'vendor'],
      [LANDMARKS.chinatownArch.x + 12, LANDMARKS.chinatownArch.z - 10, 'walk', 'clubber'],
      [LANDMARKS.chinatownArch.x - 18, LANDMARKS.chinatownArch.z - 12, 'phone_call', 'tourist'],
      [296, 195, 'beach_chill', 'beach'],
      [320, 199, 'tourist_photo', 'tourist'],
      [332, 196, 'walk', 'suit'],
      [LANDMARKS.vistaLookout.x - 6, LANDMARKS.vistaLookout.z + 6, 'tourist_photo', 'tourist'],
      [LANDMARKS.vistaLookout.x + 8, LANDMARKS.vistaLookout.z + 4, 'chat', 'suit'],
      [LANDMARKS.canyonSpeedway.x + 12, LANDMARKS.canyonSpeedway.z - 64, 'dance', 'clubber'],
      // === NEW DISTRICT #22: STARFISH ISLAND (Mansion Bodyguards, Millionaires & Yacht Guests!) ===
      [498, 366, 'guard', 'bodyguard'],
      [518, 366, 'guard', 'bodyguard'],
      [536, 396, 'chat', 'suit'],
      [552, 396, 'phone_call', 'suit'],
      [544, 486, 'tourist_photo', 'tourist'],
      [544, 502, 'beach_chill', 'beach'],
      [482, 426, 'walk', 'suit'],
      [588, 378, 'jog', 'skater'],
      [512, 318, 'beach_chill', 'beach'], // Poolside behind Starfish Mansion!
      // === NEW DISTRICT #23: LITTLE HAVANA & PLAZA TROPICANA (Cuban Dance Party, Market Vendors & Cruisers!) ===
      [-436, 394, 'dance', 'clubber'],
      [-444, 394, 'dance', 'clubber'],
      [-456, 396, 'chat', 'clubber'],
      [-515, 364, 'chat', 'vendor'],
      [-528, 364, 'chat', 'vendor'],
      [-502, 384, 'dance', 'tourist'],
      [-526, 384, 'dance', 'civilian'],
      [-520, 434, 'phone_call', 'vendor'],
      [-488, 412, 'walk', 'civilian'],
      [-560, 412, 'walk', 'tourist'],
      [-472, 486, 'jog', 'civilian'],
      // === NEW DISTRICT #24: VICE POINT NORTH RIVIERA (Mall Shoppers, Ocean View Tourists & North Beach Skaters!) ===
      [446, -412, 'chat', 'tourist'],
      [462, -412, 'phone_call', 'suit'],
      [454, -402, 'walk', 'clubber'],
      [584, -455, 'tourist_photo', 'tourist'],
      [584, -445, 'chat', 'suit'],
      [636, -455, 'roller_cruise', 'skater'],
      [636, -395, 'roller_cruise', 'skater'],
      [646, -420, 'beach_chill', 'beach'],
      [646, -485, 'beach_chill', 'beach'],
      [448, -334, 'chat', 'clubber'],
      [462, -334, 'dance', 'clubber'],
      // === NEW DISTRICT #25: VERA INTERGLOBAL MOVIE STUDIOS (Film Crew, Stars & Security!) ===
      [-544, -534, 'guard', 'bodyguard'],
      [-566, -558, 'chat', 'suit'],
      [-574, -558, 'phone_call', 'clubber'],
      [-618, -558, 'walk', 'vendor'],
      [-514, -558, 'tourist_photo', 'tourist'],
      [-520, -522, 'walk', 'suit'],
    ];
    for (const [nx, nz, act, app] of newDistrictNpcs) {
      const safe = this.world.resolveCircleCollision(nx, nz, 0.7);
      this.spawnActor('civilian', safe.x, safe.z, 'fists', 45, undefined, act, app);
    }

    // 14 Nightlife Clubbers & Casino Guests socializing & dancing outside Club Mirage, Casino Palace & Boutique!
    const nightlifeSpots: [number, number, CivilianActivity][] = [
      [66, -42, 'dance'],
      [74, -42, 'dance'],
      [69, -40, 'chat'],
      [73, -44, 'chat'],
      [63, -44, 'dance'],
      [77, -44, 'phone_call'],
      [205, 22, 'chat'],
      [215, 22, 'chat'],
      [202, 16, 'tourist_photo'],
      [218, 16, 'guard'],
      [136, -46, 'chat'],
      [144, -46, 'chat'],
      [140, -40, 'phone_call'],
      [132, -52, 'walk'],
    ];
    for (const [nx, nz, act] of nightlifeSpots) {
      const safe = this.world.resolveCircleCollision(nx, nz, 0.7);
      this.spawnActor('civilian', safe.x, safe.z, 'fists', 45, undefined, act, act === 'guard' ? 'bodyguard' : 'clubber');
    }

    // 16 Downtown Commuters & Business Suits around Torre Veritas, Central Plaza & Federal Bank
    const downtownSpots: [number, number, CivilianActivity][] = [
      [-10, 14, 'walk'],
      [12, 14, 'phone_call'],
      [-14, -12, 'chat'],
      [14, -12, 'walk'],
      [-64, -116, 'walk'],
      [-76, -116, 'phone_call'],
      [14, -55, 'walk'],
      [-18, -58, 'chat'],
      [-26, 26, 'jog'],
      [26, 26, 'walk'],
      [0, -24, 'tourist_photo'],
      [-22, 0, 'walk'],
      [22, 0, 'phone_call'],
      [-46, 82, 'chat'],
      [-62, 86, 'walk'],
      [82, 46, 'walk'],
    ];
    for (const [dx, dz, act] of downtownSpots) {
      const safe = this.world.resolveCircleCollision(dx, dz, 0.7);
      this.spawnActor('civilian', safe.x, safe.z, 'fists', 45, undefined, act, 'suit');
    }

    // 82 Roaming Sidewalk Walkers, Joggers, Roller-Skaters, Tourists & Phone-Callers that stream dynamically across ALL 25 districts!
    for (let i = 0; i < 82; i++) {
      const p = getRandomSidewalkSpawn();
      const safe = this.world.resolveCircleCollision(p.x, p.z, 0.7);
      const a = this.spawnActor('civilian', safe.x, safe.z, 'fists', 45);
      a.isRoamingCrowd = true;
    }

    // 6 Calm Beat-Patrol Police Officers guarding key Santa Vera landmarks (join pursuit on crime!)
    const beatPatrolSpots: [number, number][] = [
      [-64, 32],   // Police HQ Entrance
      [-66, -114], // Federal Bank
      [14, 18],    // Central Plaza
      [266, -24],  // Sol-Beach Boardwalk
      [464, -404], // Vice Point Mall Security
      [-462, 412], // Little Havana Patrol
    ];
    for (const [px, pz] of beatPatrolSpots) {
      const safe = this.world.resolveCircleCollision(px, pz, 0.7);
      this.spawnActor('police', safe.x, safe.z, 'pistol', 60, 'ambient_patrol', undefined, 'police');
    }

    // Ambient open-world pickups
    this.spawnPickup('health', LANDMARKS.hospitalRespawn.x + 6, LANDMARKS.hospitalRespawn.z + 6, 50);
    this.spawnPickup('armor', LANDMARKS.centralPlaza.x + 12, LANDMARKS.centralPlaza.z - 12, 50);
    this.spawnPickup('cash', 380, 0, 750); // End of Sunset Pier bonus!
    this.spawnPickup('cash', LANDMARKS.lighthouseIsland.x, LANDMARKS.lighthouseIsland.z + 10, 1500); // Secret island stash!
    this.spawnPickup('ammo', -64, 70, 1);

    // Expansion zone exploration stashes & living citizens!
    this.spawnPickup('cash', LANDMARKS.airportHangar.x + 4, LANDMARKS.airportHangar.z - 12, 1200);
    this.spawnPickup('armor', LANDMARKS.airportTerminal.x + 16, LANDMARKS.airportTerminal.z, 75);
    this.spawnPickup('cash', LANDMARKS.observatory.x, LANDMARKS.observatory.z + 32, 1800);
    this.spawnPickup('health', LANDMARKS.hillsVilla.x + 12, LANDMARKS.hillsVilla.z + 12, 100);
    this.spawnPickup('cash', LANDMARKS.smugglersIsland.x + 8, LANDMARKS.smugglersIsland.z - 8, 2500); // Smuggler's Cartel Stash!
    this.spawnPickup('ammo', LANDMARKS.smugglersIsland.x - 6, LANDMARKS.smugglersIsland.z + 10, 1);

    const expansionCitizens: [number, number, CivilianActivity, CharacterAppearance][] = [
      [LANDMARKS.airportTerminal.x + 16, LANDMARKS.airportTerminal.z - 8, 'walk', 'suit'],
      [LANDMARKS.airportTerminal.x + 16, LANDMARKS.airportTerminal.z + 14, 'chat', 'suit'],
      [LANDMARKS.veraRingStart.x + 18, LANDMARKS.veraRingStart.z - 34, 'dance', 'clubber'],
      [LANDMARKS.veraRingStart.x + 26, LANDMARKS.veraRingStart.z - 34, 'beach_chill', 'civilian'],
      [LANDMARKS.observatory.x - 12, LANDMARKS.observatory.z + 28, 'chat', 'suit'],
      [LANDMARKS.hillsVilla.x - 16, LANDMARKS.hillsVilla.z + 22, 'beach_chill', 'beach'],
      [LANDMARKS.hillsVilla.x + 16, LANDMARKS.hillsVilla.z + 16, 'jog', 'civilian'],
    ];
    for (const [ex, ez, act, app] of expansionCitizens) {
      const safe = this.world.resolveCircleCollision(ex, ez, 0.7);
      this.spawnActor('civilian', safe.x, safe.z, 'fists', 45, undefined, act, app);
    }

    // Explosive barrels in Port San Lazaro & Smuggler's Island
    this.spawnExplosive(-110, 286, 'barrel');
    this.spawnExplosive(-106, 289, 'barrel');
    this.spawnExplosive(14, 290, 'barrel');
    this.spawnExplosive(LANDMARKS.smugglersIsland.x + 16, LANDMARKS.smugglersIsland.z + 4, 'barrel');
    this.spawnExplosive(LANDMARKS.smugglersIsland.x + 19, LANDMARKS.smugglersIsland.z + 7, 'barrel');
  }

  // ==========================================
  // CUTSCENES & INTERACTIVE BUILDINGS
  // ==========================================

  private playCutscene(id: string, onDone: () => void): void {
    this.carjackState = null;
    this.forceExitInteriorImmediate();
    this.keys.clear();
    this.mouseDown = false;
    this.exitPointerLock();
    const prevPlayerVis = this.player.rootGroup.visible;
    this.player.rootGroup.visible = false;
    this.setMode('cutscene');

    this.cutscenes.play(id, this.world, () => {
      this.player.rootGroup.visible = this.player.vehicle ? false : prevPlayerVis || true;
      this.setMode('playing');
      onDone();
    });
  }

  private getNearbyInteractiveBuilding(): InteractiveBuildingDef | null {
    if (this.interiors.isInside() || this.player.y > 2.8) return null;
    let best: InteractiveBuildingDef | null = null;
    let bestDist = Infinity;

    for (const b of INTERACTIVE_BUILDINGS) {
      if (this.player.vehicle && !b.allowInVehicle) continue;
      const maxD = b.radius + (this.player.vehicle ? 2.4 : 0.6);
      const d = Math.hypot(b.x - this.player.x, b.z - this.player.z);
      if (d <= maxD && d < bestDist) {
        bestDist = d;
        best = b;
      }
    }
    if (best) return best;

    // Also allow entering ANY city building on foot via its street-facing 3D entrance!
    if (!this.player.vehicle) {
      for (const b of this.world.enterableBuildings) {
        const maxD = b.radius + 0.5;
        const d = Math.hypot(b.x - this.player.x, b.z - this.player.z);
        if (d <= maxD && d < bestDist) {
          bestDist = d;
          best = b;
        }
      }
    }
    return best;
  }

  private speakInteriorGreeting(b: InteractiveBuildingDef): void {
    if (this.activeDialogue || this.dialogueQueue.length > 0 || this.audio.isVoiceSpeaking()) return;
    const seed = b.seed ?? 0;
    const greetings: Record<
      InteractiveBuildingDef['type'],
      { voice: string; lines: string[] }
    > = {
      hotel: {
        voice: 'hotel_reception',
        lines: [
          'Добро пожаловать в наш отель! Лучшие номера с видом на океан уже ждут вас.',
          'Добрый день! Чем могу помочь? У нас тихий лаунж и люксы с панорамными окнами.',
        ],
      },
      apartment: {
        voice: seed % 2 === 0 ? 'apartment_host_f' : 'apartment_host_m',
        lines: [
          'Заходите, не стесняйтесь! Чувствуйте себя как дома, в холодильнике есть прохладные напитки.',
          'О, гости! У нас отличный вид на проспект, можете передохнуть на диване или включить новости.',
        ],
      },
      office: {
        voice: seed % 2 === 0 ? 'office_manager' : 'office_exec_f',
        lines: [
          'Добрый день! Совещание начнется через пять минут, кофемашина в вашем распоряжении.',
          'Приветствую в бизнес-центре! Если вы по делам корпорации — проходите в переговорную.',
        ],
      },
      bar: {
        voice: 'bartender',
        lines: [
          'Заходи, дружище! Музыка играет, коктейль Закат-86 уже со льдом.',
          'Добро пожаловать в бар! Можешь переключить волну на джукбоксе или пропустить стаканчик.',
        ],
      },
      police: {
        voice: 'police_sergeant',
        lines: [
          'Дежурная часть полиции Санта-Веры! Если хотите оплатить штрафы — подходите к окну.',
          'Участок SVPD. Надеюсь, вы зашли с мирными намерениями, гражданин.',
        ],
      },
      warehouse: {
        voice: 'warehouse_foreman',
        lines: [
          'Эй, аккуратнее между контейнерами! У нас тут погрузка и кое-какое снаряжение на верстаке.',
          'Добро пожаловать в ангар! Проходи, только каску не забудь.',
        ],
      },
      cafe: {
        voice: 'barista',
        lines: ['Свежий эспрессо только сварили! Проходите к стойке, сегодня отличная выпечка.'],
      },
      gunshop: {
        voice: 'gunsmith',
        lines: ['Лучшие стволы в Санта-Вере! Смотри витрину, подберём калибр под любую задачу.'],
      },
      supermarket: {
        voice: 'shopkeeper',
        lines: ['Добро пожаловать в минимаркет! Всё свежее, напитки и аптечки на полках.'],
      },
      boutique: {
        voice: 'fashion_stylist',
        lines: ['О, какой стиль! Заходите примерить новую коллекцию Санта-Веры восемьдесят шестого!'],
      },
      dealership: {
        voice: 'car_dealer',
        lines: ['Приветствую в автосалоне! Только лучшие спорткары и классика с гарантией!'],
      },
      casino: {
        voice: 'croupier',
        lines: ['Добро пожаловать в Гранд-Казино! Рулетка крутится, удача сегодня на вашей стороне.'],
      },
      club: {
        voice: 'club_dj',
        lines: ['Йоу, добро пожаловать на танцпол Неон-86! Чувствуй этот бит!'],
      },
      tuning: {
        voice: 'mechanic_chief',
        lines: ['Загоняй ласточку на подъёмник! Покрасим, починим и снимем хвост за минуту.'],
      },
      bank: {
        voice: 'bank_teller',
        lines: ['Здравствуйте, банк Санта-Веры! Подойти к окну можно для оплаты штрафов и счетов.'],
      },
      hospital: {
        voice: 'doctor_chief',
        lines: ['Приёмный покой клиники! Подходите к стойке, мы быстро приведём вас в форму.'],
      },
      safehouse: {
        voice: 'viki',
        lines: ['С возвращением на базу! Здесь можно выспаться, сменить героя и подготовиться к делу.'],
      },
      fastfood: {
        voice: 'cafe_barista',
        lines: [
          'Добро пожаловать в Вера-Бургер! Двойной мега-бургер с пылу с жару, только не переедайте, а то придётся бежать в качалку!',
          'Свободная касса! Хрустящие крылья и ведро фри уже готовы — подходите к стойке заказа!',
        ],
      },
      gym: {
        voice: 'dima',
        lines: [
          'Здорово, боец! Добро пожаловать в Титан-Джим! Жми штангу, бей грушу и сжигай всё лишнее на беговой дорожке!',
          'Отличный настрой! Давай качать массу — крепкие мышцы дают удар мощнее, больше здоровья и скорость на улицах!',
        ],
      },
    };
    const pack = greetings[b.type];
    if (!pack) return;
    const line = pack.lines[Math.abs(seed) % pack.lines.length];
    this.audio.speakDialogue(line, pack.voice, { seed });
  }

  private enterBuildingRoom(b: InteractiveBuildingDef): void {
    if (this.isDoorTransitioning || this.interiors.isInside()) return;
    this.isDoorTransitioning = true;
    this.keys.clear();
    this.mouseDown = false;
    this.audio.playDoorChime();

    this.hud.triggerDoorFade(() => {
      let carInfo: { type: VehicleType; colorHex: number; id: number } | null = null;
      let retX = this.player.x;
      let retZ = this.player.z;
      const retYaw = this.player.yaw;

      if (this.player.vehicle) {
        const pv = this.player.vehicle;
        carInfo = { type: pv.type, colorHex: pv.colorHex, id: pv.id };
        retX = pv.x;
        retZ = pv.z;
        this.player.exitVehicle(this.world);
      }

      const sp = this.interiors.enter(b, retX, retZ, retYaw, carInfo);
      this.player.x = sp.x;
      this.player.y = 0;
      this.player.z = sp.z;
      this.player.yaw = sp.yaw;
      this.player.rootGroup.visible = true;
      this.player.rootGroup.position.set(sp.x, 0, sp.z);
      this.player.rootGroup.rotation.set(0, sp.yaw, 0);

      this.camYaw = sp.yaw;
      this.camPitch = 0.18;
      this.camPos.set(sp.x, 2.2, sp.z + 2.4);
      this.camLook.set(sp.x, 1.4, sp.z - 5);

      if (this.petDog) {
        this.petDog.x = sp.x + 1.2;
        this.petDog.z = sp.z - 0.6;
        this.petDog.rig.root.position.set(this.petDog.x, 0, this.petDog.z);
      }

      this.hud.setIndoorBanner(b);
      this.hud.showToast(`${b.icon} Вы вошли в: ${b.name}! Ходи по залу и жми [E] у маркеров`, b.color);
      this.speakInteriorGreeting(b);
      this.isDoorTransitioning = false;
    });
  }

  private exitBuildingRoom(): void {
    if (this.isDoorTransitioning || !this.interiors.isInside()) return;
    this.isDoorTransitioning = true;
    this.keys.clear();
    this.mouseDown = false;
    this.audio.playDoorChime();

    this.hud.triggerDoorFade(() => {
      this.forceExitInteriorImmediate();
      this.isDoorTransitioning = false;
    });
  }

  private forceExitInteriorImmediate(): void {
    if (this.activeGymWorkout) {
      this.stopGymWorkout(true);
    }
    if (!this.interiors.isInside()) return;
    const out = this.interiors.exit();
    this.hud.setIndoorBanner(null);

    const safe = this.world.resolveCircleCollision(out.x, out.z, 0.6);
    const groundY = this.world.getGroundHeight(safe.x, safe.z);
    this.player.x = safe.x;
    this.player.y = groundY;
    this.player.z = safe.z;
    this.player.yaw = out.yaw;
    this.player.rootGroup.position.set(safe.x, groundY, safe.z);
    this.player.rootGroup.rotation.set(0, out.yaw, 0);
    this.camYaw = out.yaw;
    this.camPos.set(safe.x - Math.sin(out.yaw) * 5, groundY + 3.2, safe.z - Math.cos(out.yaw) * 5);

    if (out.vehicleId !== null) {
      const car = this.vehicles.find((v) => v.id === out.vehicleId && !v.destroyed);
      if (car) {
        this.player.enterVehicle(car);
        this.camYaw = car.yaw;
      }
    }

    if (this.petDog) {
      this.petDog.x = this.player.x + 1.8;
      this.petDog.z = this.player.z + 1.8;
      this.petDog.y = this.world.getGroundHeight(this.petDog.x, this.petDog.z);
      this.petDog.rig.root.position.set(this.petDog.x, this.petDog.y, this.petDog.z);
    }
  }

  private openBuildingInteriorModal(b: InteractiveBuildingDef): void {
    this.audio.playUiClick();
    this.hud.openInterior(b, this.getInteriorStateSnapshot());
    this.setMode('interior');
  }

  private getInteriorStateSnapshot() {
    const hasCarForTuning =
      !!this.player.vehicle ||
      (this.interiors.isInside() && this.interiors.returnVehicleId !== null);
    const phys = this.player.getPhysiqueModifiers();
    return {
      cash: this.cash,
      unlockedWeapons: this.player.unlockedWeapons,
      ownedBusinesses: this.ownedBusinesses,
      ownedOutfits: this.ownedOutfits,
      activeOutfit: this.player.activeOutfit,
      hasPetDog: !!this.petDog,
      hasStoryBook: this.hasStoryBook,
      inVehicle: hasCarForTuning,
      wantedLevel: this.wantedLevel,
      fat: this.player.fat,
      muscle: this.player.muscle,
      gymTank: this.player.wearingGymTank,
      physiqueLabel: phys.statusLabel,
      physiqueBuffs: phys.buffs,
      physiqueDebuffs: phys.debuffs,
    };
  }

  private openStoryBookReader(initialPage?: number): void {
    this.audio.unlock();
    this.audio.playUiClick();
    this.exitPointerLock();
    if (this.mode === 'interior') {
      this.setMode('playing');
    }
    this.hud.openStoryBook(
      this.missions.completedMissions,
      this.missions.activeMission?.id ?? null,
      this.collectedBriefcases.size,
      this.cash,
      initialPage
    );
  }

  private closeStoryBookReader(): void {
    this.audio.stopVoice();
    this.audio.playUiClick();
    this.hud.closeStoryBook();
  }

  private handleContextualInteract(): void {
    // 1. Inside a real walkable 3D interior room -> trigger nearby station or Exit Door!
    if (this.interiors.isInside()) {
      const station = this.interiors.getNearestStation(this.player.x, this.player.z);
      if (!station) return;
      if (station.kind === 'exit') {
        this.exitBuildingRoom();
      } else if (station.kind === 'instant' && station.instantAction) {
        const res = this.handleInteriorAction(station.instantAction, station.instantPayload);
        if (typeof res === 'string') {
          this.hud.showToast(res, '#05d9e8');
        }
      } else if (this.interiors.activeBuilding) {
        this.openBuildingInteriorModal(this.interiors.activeBuilding);
      }
      return;
    }

    // 2. If currently sitting on a scenic bench -> stand up smoothly!
    if (this.sittingBench) {
      this.standUpFromBench();
      return;
    }

    // 3. Outdoors: Check CCTV Server Terminals first when player has footage to wipe!
    const cctvTerm = this.getNearbyCctvTerminal();
    if (cctvTerm) {
      this.tryWipeCctvFootage();
      return;
    }

    // 4. Outdoors at any of the 19 Interactive Building portals -> WALK INSIDE the 3D building!
    const b = this.getNearbyInteractiveBuilding();
    if (b) {
      this.enterBuildingRoom(b);
      return;
    }

    // 4. Street Interactables (ATMs, Vera-Cola vending, Gas Pumps, Scenic Benches, Payphones)
    const prop = this.getNearbyStreetInteractable();
    if (prop) {
      this.interactWithStreetObject(prop);
      return;
    }

    // 5. Talk to nearby peaceful pedestrian NPC!
    if (!this.player.vehicle) {
      const npc = this.getNearbyTalkableNpc();
      if (npc) {
        this.talkToCivilian(npc);
        return;
      }
      // 6. Otherwise enter nearby car
      this.handleVehicleToggle();
    }
  }

  private handleInteriorAction(action: string, payload?: string): string | void {
    if (action === 'sleep_8h') {
      this.world.advanceTimeHours(8);
      this.player.hp = this.player.maxHp;
      this.saveProgress();
      this.audio.playPickup();
      this.setMode('playing');
      this.hud.showToast(
        `🛏 Вы отдохнули (+8ч). Сейчас ${this.world.getFormattedClock()} (${this.world.getTimePhaseLabel()}), прогресс сохранён!`,
        '#4ade80'
      );
      return;
    }

    if (action === 'sleep_to' && payload) {
      this.world.setTimeOfDay(Number(payload));
      this.world.timePreset = 'dynamic';
      this.player.hp = this.player.maxHp;
      this.saveProgress();
      this.audio.playPickup();
      this.setMode('playing');
      this.hud.showToast(
        `🛏 Доброе время суток! На часах ${this.world.getFormattedClock()} (${this.world.getTimePhaseLabel()})`,
        '#fde047'
      );
      return;
    }

    if (action === 'adopt_dog') {
      this.handleAdoptDog();
      this.hud.refreshInteriorState(this.getInteriorStateSnapshot());
      return this.petDog ? 'Пёс «Рекс» теперь с вами!' : 'Недостаточно средств ($800)';
    }

    if (action === 'switch_hero' && payload) {
      this.switchProtagonist(payload as ProtagonistId);
      this.hud.refreshInteriorState(this.getInteriorStateSnapshot());
      return `Активный герой: ${PROTAGONISTS[payload as ProtagonistId].name}`;
    }

    if (action === 'buy_shop' && payload) {
      this.handleShopPurchase(payload as 'heal' | 'armor' | 'ammo' | WeaponId);
      this.hud.refreshInteriorState(this.getInteriorStateSnapshot());
      return 'Покупка обработана!';
    }

    if (action === 'buy_food' && payload) {
      const menu: Record<string, { cost: number; hp: number; spec: number; msg: string }> = {
        coffee: { cost: 35, hp: 20, spec: 50, msg: '☕ Бодрящий кофе! +20 HP и +50% способности' },
        energy: { cost: 90, hp: 25, spec: 100, msg: '⚡ Энергетик выпит! Шкала способности 100%!' },
        taco: { cost: 75, hp: 60, spec: 15, msg: '🌮 Горячие тако Сол-Бич! +60 HP' },
        meal: { cost: 120, hp: 65, spec: 20, msg: '🥪 Ланч-бокс съеден! +65 HP' },
        cocktail: { cost: 80, hp: 50, spec: 65, msg: '🍸 Неоновый коктейль! +50 HP и +65% способности' },
        smoothie: { cost: 110, hp: 100, spec: 50, msg: '🍹 Смузи «Золотой закат»! 100% HP и +50% способности' },
        medkit: { cost: 150, hp: 100, spec: 0, msg: '🩹 Полное лечение завершено (100% HP)!' },
      };
      const item = menu[payload];
      if (!item) return;
      if (this.cash < item.cost) return `Недостаточно средств (нужно $${item.cost})`;
      this.cash -= item.cost;
      this.player.hp = Math.min(this.player.maxHp, this.player.hp + item.hp);
      this.player.specialMeter = Math.min(100, this.player.specialMeter + item.spec);
      this.audio.playPickup();
      this.saveProgress();
      this.hud.refreshInteriorState(this.getInteriorStateSnapshot());
      return item.msg;
    }

    if (action === 'fastfood_eat' && payload) {
      const ffMenu: Record<
        string,
        { cost: number; hp: number; spec: number; fat: number; muscle: number; label: string }
      > = {
        salad: { cost: 25, hp: 30, spec: 10, fat: -3, muscle: 1, label: '🥗 Фитнес-салат' },
        wrap: { cost: 30, hp: 55, spec: 10, fat: 7, muscle: 0, label: '🌯 Стрит-ролл' },
        burger_combo: { cost: 35, hp: 85, spec: 15, fat: 16, muscle: 0, label: '🍔 Мега-Бургер Комбо' },
        xxl_bucket: { cost: 50, hp: 180, spec: 20, fat: 26, muscle: 0, label: '🍗 Ведро XXL + Фри' },
        shake_donuts: { cost: 25, hp: 40, spec: 35, fat: 14, muscle: 0, label: '🥤 Шейк + Пончики' },
      };
      const item = ffMenu[payload];
      if (!item) return;
      if (this.cash < item.cost) return `Недостаточно средств (нужно $${item.cost})`;
      this.cash -= item.cost;
      const prevFat = this.player.fat;
      this.player.setPhysique(this.player.fat + item.fat, this.player.muscle + item.muscle);
      this.player.hp = Math.min(this.player.maxHp, this.player.hp + item.hp);
      this.player.specialMeter = Math.min(100, this.player.specialMeter + item.spec);
      this.audio.playPickup();
      this.particles.spawnBurst(this.player.x, 1.15, this.player.z, 0xf97316, 10, 2.8, 0.45, 5, 0.25);
      this.saveProgress();
      this.hud.refreshInteriorState(this.getInteriorStateSnapshot());

      const newFat = Math.round(this.player.fat);
      const phys = this.player.getPhysiqueModifiers();
      let msg = `${item.label} съеден! +${Math.min(item.hp, this.player.maxHp)} HP • Живот: ${newFat}%`;
      if (item.fat > 0 && newFat >= 75) {
        msg = `🍔 ОБЖОРСТВО! Живот ${newFat}% — тяжёлые дебафы (${phys.debuffs.join(', ')})! Бегом в качалку!`;
        this.hud.showToast(msg, '#ef4444');
      } else if (item.fat > 0 && newFat >= 40 && prevFat < 40) {
        msg = `🍔 Растёт 3D-живот (${newFat}%)! Появились дебафы скорости и прыжка — сходи в качалку!`;
        this.hud.showToast(msg, '#f59e0b');
      } else {
        this.hud.showToast(msg, item.fat <= 0 ? '#10b981' : '#f97316');
      }
      return msg;
    }

    if (action === 'gym_tank_toggle') {
      const next = !this.player.wearingGymTank;
      this.player.setGymTank(next, true);
      this.audio.playPickup();
      this.hud.refreshInteriorState(this.getInteriorStateSnapshot());
      const msg = next
        ? '👕 Спортивная майка надета — теперь твои 3D-мышцы и бицепсы видны на улицах города!'
        : '🧥 Вернули обычную куртку героя!';
      this.hud.showToast(msg, '#38bdf8');
      return msg;
    }

    if (action === 'gym_train' && payload) {
      const ex = payload as GymExerciseType;
      if (ex !== 'bench' && ex !== 'dumbbells' && ex !== 'treadmill' && ex !== 'boxing') return;
      this.startGymWorkout(ex);
      return;
    }

    if (action === 'rob_store' && payload) {
      const readyAt = this.storeRobCooldowns.get(payload) ?? 0;
      if (this.elapsed < readyAt) {
        return `Касса ещё пуста после прошлого налёта! Подожди ${Math.ceil(readyAt - this.elapsed)} сек.`;
      }
      this.storeRobCooldowns.set(payload, this.elapsed + 45);
      const loot = 550 + Math.floor(Math.random() * 400);
      this.cash += loot;
      this.addCrime(1, 'Сработала сигнализация магазина «Вера-Март» — патруль направлен на место!', false, 'alarm');
      this.interiors.triggerAlarm();
      this.audio.playMissionComplete();
      this.saveProgress();
      this.setMode('playing');
      this.hud.showToast(
        this.player.wearingMask
          ? `🚨 ОГРАБЛЕНИЕ В МАСКЕ: +$${loot}! Сработала сигнализация (лицо скрыто) — уходи из зоны!`
          : `🚨 ОГРАБЛЕНИЕ МАГАЗИНА: +$${loot}! Сработала сигнализация — смени одежду и уходи!`,
        '#ef4444'
      );
      return;
    }

    if (action === 'buy_outfit' && payload) {
      const oid = payload as OutfitStyleId;
      const style = OUTFIT_STYLES[oid];
      if (!style) return;
      if (!this.ownedOutfits.has(oid)) {
        if (this.cash < style.price) return `Нужно $${style.price} для этого костюма!`;
        this.cash -= style.price;
        this.ownedOutfits.add(oid);
      }
      this.player.applyOutfit(oid);
      if (this.knownOutfitId && this.knownOutfitId !== oid) {
        this.knownOutfitId = null;
        this.heat = Math.max(0, this.heat - 24);
        if (this.wantedLevel > 0 && this.wantedPhase === 'searching') {
          this.evadeTimer = Math.max(0.5, this.evadeTimer * 0.58);
        }
      }
      this.audio.playPickup();
      this.saveProgress();
      this.hud.refreshInteriorState(this.getInteriorStateSnapshot());
      this.hud.showToast(`👔 Надет новый 3D-костюм «${style.name}»! Ориентировка по одежде снята!`, '#e879f9');
      return `Костюм «${style.name}» надет на вашего героя — улика одежды сброшена!`;
    }

    if (action === 'buy_car' && payload) {
      const vtype = payload as VehicleType;
      const prices: Record<VehicleType, number> = {
        sedan: 600,
        suv: 950,
        sports: 1400,
        van: 1800,
        sub: 2000,
        hovercar: 1900,
        aerocar: 99999,
        police: 2500,
        police_boat: 3800,
        swat: 7200,
        boss: 5000,
        muscle: 1650,
        supercar: 3200,
        moto: 1250,
        monster: 2900,
      };
      const cost = prices[vtype] ?? 1200;
      if (this.cash < cost) return `Нужно $${cost.toLocaleString('en-US')}!`;
      this.cash -= cost;
      const spawnPt = vtype === 'sub' ? LANDMARKS.pierBoat : LANDMARKS.dealershipSpawn;
      const car = this.spawnVehicle(vtype, spawnPt.x, spawnPt.z, vtype === 'sub' ? Math.PI / 2 : 0, 'parked');
      if (vtype === 'sub') car.y = -0.1;
      this.audio.playMissionComplete();
      this.saveProgress();
      this.setMode('playing');
      this.hud.showToast(
        vtype === 'sub'
          ? '🌊 Субмарина «Нептун-7» доставлена к Пирсу Сол-Бич!'
          : `🚗 «${car.spec.name}» подана на площадку перед автосалоном!`,
        '#38bdf8'
      );
      return;
    }

    if (action === 'casino_bet' && payload) {
      const [bet, stakeStr] = payload.split(':');
      const res = this.handleCasinoBet(bet as 'red' | 'black' | 'zero', Number(stakeStr) || 500);
      this.hud.refreshInteriorState(this.getInteriorStateSnapshot());
      return res;
    }

    if (action === 'play_slots' && payload) {
      const res = this.handlePlaySlots(Number(payload) || 300);
      this.hud.refreshInteriorState(this.getInteriorStateSnapshot());
      return res;
    }

    if (action === 'buy_biz' && payload) {
      this.handleBuyBusiness(payload);
      this.hud.refreshInteriorState(this.getInteriorStateSnapshot());
      return this.ownedBusinesses.has(payload) ? 'Поздравляем с покупкой бизнеса!' : 'Недостаточно средств!';
    }

    if (action === 'club_rumor') {
      const tip = BARTENDER_RUMORS[this.rumorIndex % BARTENDER_RUMORS.length];
      this.rumorIndex++;
      this.audio.playUiClick();
      this.audio.speakDialogue(tip, 'bartender');
      return `🍸 Бармен: «${tip}»`;
    }

    if (action === 'club_story_book') {
      const firstTime = !this.hasStoryBook;
      this.hasStoryBook = true;
      this.hud.setHasStoryBook(true);
      this.audio.playPickup();
      if (firstTime) {
        this.checkAndUnlockAchievements();
        this.saveProgress();
        this.queueDialogue([
          {
            speaker: 'dima',
            speakerName: 'Бармен клуба',
            role: 'Хранитель тайн Санта-Веры',
            text: 'Держи, друг! Я годами собирал «Хроники Санта-Веры» — тут весь сюжет, досье на героев и на последней странице одна очень горячая тайна. Теперь книга всегда с тобой — открывай в любой момент клавишей [B]!',
            duration: 6.2,
            voiceKey: 'bartender',
          },
        ]);
        this.hud.showToast('📖 Вы взяли у бармена книгу с сюжетом «Хроники Санта-Веры»! Открыть в любое время: [B]', '#fde047');
      }
      this.openStoryBookReader(firstTime ? 0 : undefined);
      return;
    }

    if (action === 'tune_repair') {
      const targetCar =
        this.player.vehicle ??
        (this.interiors.returnVehicleId !== null
          ? this.vehicles.find((v) => v.id === this.interiors.returnVehicleId && !v.destroyed) ?? null
          : null);
      if (!targetCar) return 'Подъезжай к тюнинг-ателье на машине и заходи внутрь [E]!';
      if (this.cash < 300) return 'Нужно $300 для ремонта и сброса VERA-ID!';
      this.cash -= 300;
      targetCar.repairAndRepaint(targetCar.colorHex);
      this.flaggedVehicles.delete(targetCar);
      this.trackerReportedVehicles.add(targetCar);
      if (this.activeTrackerVehicle === targetCar) {
        this.activeTrackerVehicle = null;
        this.vehicleTrackerTimer = 0;
      }
      this.heat = Math.max(0, this.heat - 30);
      this.setWantedLevel(0);
      this.audio.playPayNSpray();
      this.saveProgress();
      this.hud.refreshInteriorState(this.getInteriorStateSnapshot());
      return '🔧 Авто отремонтировано, GPS-трекер отключён, ориентировка на машину снята!';
    }

    if (action === 'tune_paint' && payload) {
      const targetCar =
        this.player.vehicle ??
        (this.interiors.returnVehicleId !== null
          ? this.vehicles.find((v) => v.id === this.interiors.returnVehicleId && !v.destroyed) ?? null
          : null);
      if (!targetCar) return 'Подъезжай к тюнинг-ателье на машине и заходи внутрь [E]!';
      if (this.cash < 150) return 'Нужно $150 для покраски!';
      this.cash -= 150;
      const colorHex = Number(payload);
      targetCar.repairAndRepaint(colorHex);
      this.interiors.repaintTuningVehicle(colorHex);
      const wasFlagged = this.flaggedVehicles.delete(targetCar);
      this.trackerReportedVehicles.add(targetCar);
      if (this.activeTrackerVehicle === targetCar) {
        this.activeTrackerVehicle = null;
        this.vehicleTrackerTimer = 0;
      }
      if (wasFlagged || this.wantedLevel > 0) {
        this.heat = Math.max(0, this.heat - 28);
        if (this.wantedLevel > 0) this.setWantedLevel(Math.max(0, this.wantedLevel - 2));
      }
      this.audio.playPayNSpray();
      this.saveProgress();
      this.hud.refreshInteriorState(this.getInteriorStateSnapshot());
      return '🎨 Свежая покраска + снят GPS-трекер! Машина больше не числится в угоне!';
    }

    if (action === 'bank_bribe') {
      if (this.wantedLevel <= 0) return 'Ваш профиль VERA-ID и так чист (0★)!';
      if (this.cash < 600) return 'Нужно $600 для оплаты протоколов VERA-ID!';
      this.cash -= 600;
      this.setWantedLevel(Math.max(0, this.wantedLevel - 2));
      this.audio.playPayNSpray();
      this.saveProgress();
      this.hud.refreshInteriorState(this.getInteriorStateSnapshot());
      return `⚖ Штрафы оплачены! Текущий уровень розыска: ${this.wantedLevel}★`;
    }

    // === NEW UNIVERSAL BUILDING INTERIOR INTERACTIONS ===
    if (action === 'hotel_checkin') {
      if (this.cash < 80) return 'Нужно $80 за номер Люкс!';
      this.cash -= 80;
      this.player.hp = this.player.maxHp;
      this.player.specialMeter = 100;
      this.saveProgress();
      this.audio.playPickup();
      this.audio.speakDialogue('Ваш ключ от номера Люкс! Отличного отдыха в Санта-Вере!', 'hotel_reception');
      return '🏨 Номер оплачен! Здоровье 100%, способность 100%, прогресс сохранён!';
    }

    if (action === 'hotel_concierge') {
      this.player.hp = Math.min(this.player.maxHp, this.player.hp + 35);
      this.audio.playUiClick();
      this.audio.speakDialogue('Присаживайтесь в лаунже, свежий морской бриз быстро вернёт силы.', 'hotel_reception');
      return '🗝 Вы перевели дух в лаунж-зоне (+35 HP)!';
    }

    if (action === 'apt_rest') {
      this.player.hp = this.player.maxHp;
      this.saveProgress();
      this.audio.playPickup();
      this.audio.speakDialogue('Хороший отдых! Силы полностью восстановлены.', 'apartment_host_f');
      return '🛏 Вы отдохнули в апартаментах (100% HP + Автосохранение)!';
    }

    if (action === 'apt_fridge') {
      this.player.hp = Math.min(this.player.maxHp, this.player.hp + 45);
      this.audio.playPickup();
      return '🥤 Вкусный перекус из холодильника (+45 HP)!';
    }

    if (action === 'apt_tv') {
      const headlines = [
        'В эфире новости Санта-Веры! На побережье Сол-Бич сегодня ясная солнечная погода и идеальная волна для серфинга.',
        'Срочный выпуск! Полиция SVPD усиливает патрули в Деловом центре из-за дерзких налётов синдиката.',
        'Репортаж с Холмов Вайн-Хиллз: жители сообщают о загадочном сиянии в старом бункере у обсерватории!',
        'Экономика Санта-Веры: цены на спорткары в автосалонах бьют рекорды, а в Гранд-Казино снова сорвали джекпот.',
      ];
      const news = headlines[this.tvNewsIndex++ % headlines.length];
      this.audio.playUiClick();
      this.audio.speakDialogue(news, 'tv_anchor');
      return `📺 ТВ-Новости: «${news}»`;
    }

    if (action === 'office_safe') {
      const bid = this.interiors.activeBuilding?.id ?? 'office';
      if (this.lootedBuildings.has(bid)) {
        return '🔐 Этот корпоративный сейф уже пуст!';
      }
      this.lootedBuildings.add(bid);
      this.cash += 450;
      this.setWantedLevel(Math.max(this.wantedLevel, 1), true);
      this.interiors.triggerAlarm();
      this.audio.playPickup();
      this.audio.speakDialogue('Внимание всем постам! Сработала сигнализация в бизнес-центре!', 'dispatcher', { isPhone: true });
      this.saveProgress();
      return '🔐 Сейф вскрыт! +$450 (сработала сигнализация, +1★)';
    }

    if (action === 'office_coffee') {
      this.player.hp = Math.min(this.player.maxHp, this.player.hp + 40);
      this.player.specialMeter = Math.min(100, this.player.specialMeter + 40);
      this.audio.playPickup();
      this.audio.speakDialogue('Отличный двойной эспрессо — то что нужно для продуктивного дня!', 'office_manager');
      return '☕ Двойной офисный эспрессо! +40 HP и +40% способности';
    }

    if (action === 'bar_drink') {
      if (this.cash < 40) return 'Нужно $40 за коктейль!';
      this.cash -= 40;
      this.player.hp = Math.min(this.player.maxHp, this.player.hp + 55);
      this.player.specialMeter = Math.min(100, this.player.specialMeter + 50);
      this.audio.playPickup();
      this.audio.speakDialogue('Держи, фирменный Закат восемьдесят шесть! За твоё здоровье!', 'bartender');
      return '🍸 Коктейль «Закат-86»! +55 HP и +50% способности';
    }

    if (action === 'bar_jukebox') {
      const st = this.audio.cycleRadio();
      this.audio.playUiClick();
      this.audio.speakDialogue('Переключаем пластинку! Погнали танцевать!', 'club_dj');
      return `🎵 Джукбокс переключён на волну: ${st.name}`;
    }

    if (action === 'police_fine') {
      if (this.wantedLevel <= 0) {
        this.audio.speakDialogue('По нашей базе вы чисты, гражданин. Штрафов нет!', 'police_sergeant');
        return '🚓 Ваше досье в SVPD чисто (0★)!';
      }
      if (this.cash < 450) return 'Нужно $450 для полного погашения штрафов SVPD!';
      this.cash -= 450;
      this.setWantedLevel(0);
      this.audio.playPayNSpray();
      this.audio.speakDialogue('Штрафы погашены, ориентировка снята. Больше не нарушайте!', 'police_sergeant');
      this.saveProgress();
      return '🚓 Все штрафы оплачены! Розыск полностью снят (0★)';
    }

    if (action === 'police_brief') {
      if (this.cash < 200) return 'Нужно $200 за тактический бронежилет!';
      this.cash -= 200;
      this.player.armor = Math.min(this.player.maxArmor, this.player.armor + 50);
      this.audio.playPickup();
      this.audio.speakDialogue('Держи тактический бронежилет, и будь осторожнее на улицах.', 'police_rookie');
      return '📋 Получен тактический бронежилет (+50 щита)!';
    }

    if (action === 'warehouse_stash') {
      const bid = this.interiors.activeBuilding?.id ?? 'warehouse';
      if (this.lootedBuildings.has(bid)) {
        return '📦 Этот ящик на верстаке уже осмотрен!';
      }
      this.lootedBuildings.add(bid);
      this.cash += 300;
      for (const wid of this.player.unlockedWeapons) {
        this.player.ammo[wid] = Math.max(this.player.ammo[wid] ?? 0, 120);
      }
      this.audio.playPickup();
      this.audio.speakDialogue('Забирай запасной ящик со снарягой — пригодится в деле!', 'warehouse_foreman');
      this.saveProgress();
      return '📦 Найден тайник на верстаке! +$300 и запас патронов!';
    }
  }

  private handlePlaySlots(stake: number): string {
    if (this.cash < stake) return `Недостаточно фишек (нужно $${stake})!`;
    this.cash -= stake;
    const symbols = ['🍒', '🍋', '🔔', '💎', '7️⃣'];
    const r1 = symbols[Math.floor(Math.random() * symbols.length)];
    const r2 = symbols[Math.floor(Math.random() * symbols.length)];
    const r3 = symbols[Math.floor(Math.random() * symbols.length)];
    const combo = `[ ${r1} | ${r2} | ${r3} ]`;

    if (r1 === '7️⃣' && r2 === '7️⃣' && r3 === '7️⃣') {
      const win = stake * 10;
      this.cash += win;
      this.audio.playMissionComplete();
      this.hud.showToast(`🎰 ДЖЕКПОТ 7-7-7! +$${win.toLocaleString('en-US')}!`, '#fbbf24');
      this.saveProgress();
      return `${combo} — ДЖЕКПОТ! Выигрыш +$${win.toLocaleString('en-US')}!`;
    }
    if (r1 === r2 && r2 === r3) {
      const win = stake * 4;
      this.cash += win;
      this.audio.playPickup();
      this.saveProgress();
      return `${combo} — ТРОЙКА! Выигрыш +$${win}!`;
    }
    if ((r1 === '7️⃣' && r2 === '7️⃣') || (r2 === '7️⃣' && r3 === '7️⃣') || (r1 === '7️⃣' && r3 === '7️⃣')) {
      const win = stake * 2;
      this.cash += win;
      this.audio.playPickup();
      this.saveProgress();
      return `${combo} — Две семёрки! Выигрыш +$${win}!`;
    }
    this.audio.playUiClick();
    this.saveProgress();
    return `${combo} — Повезёт в следующий раз (-$${stake})`;
  }

  // ==========================================
  // LIFECYCLE, PROTAGONISTS & ABILITIES
  // ==========================================

  private unlockProtagonist(id: ProtagonistId, silent = false): void {
    const already = this.unlockedProtagonists.has(id);
    this.unlockedProtagonists.add(id);
    if (!already && !silent) {
      const spec = PROTAGONISTS[id];
      this.audio.playMissionComplete();
      this.hud.showToast(
        `🔓 ОТКРЫТ НОВЫЙ ПЕРСОНАЖ: ${spec.name}! Переключение на [T] или в Смартфоне [Tab]`,
        spec.accent
      );
    }
    this.saveProgress();
  }

  private switchProtagonist(id: ProtagonistId, silent = false): void {
    // Story Mode Progressive Character Unlock Enforcement!
    if (!silent && !this.freeRoamMode && !this.unlockedProtagonists.has(id)) {
      const unlockHint =
        id === 'viki'
          ? '🔒 Вики Лоренц откроется после миссии M3 «Сервер на причале»!'
          : id === 'danny'
          ? '🔒 Дэнни Ковач откроется после миссии M6 «Архив Сталь-Сити»!'
          : '🔒 Персонаж ещё не открыт по сюжету!';
      this.audio.playUiClick();
      this.hud.showToast(unlockHint, '#f59e0b');
      return;
    }
    if (silent) {
      this.unlockedProtagonists.add(id);
    }
    if (this.player.protagonist === id) return;
    this.player.setProtagonist(id);
    this.player.specialActiveTimer = 0;
    if (!silent) {
      this.audio.playPickup();
      const spec = PROTAGONISTS[id];
      this.particles.spawnBurst(this.player.x, this.player.y + 1.2, this.player.z, new THREE.Color(spec.accent).getHex(), 12, 5, 0.55, 2, 0.45);
      this.hud.showToast(`Герой: ${spec.name} • [V] ${spec.abilityName}`, spec.accent);
    }
    this.saveProgress();
  }

  private cycleProtagonist(): void {
    const available = this.freeRoamMode
      ? PROTAGONIST_ORDER
      : PROTAGONIST_ORDER.filter((id) => this.unlockedProtagonists.has(id));
    if (available.length <= 1) {
      this.hud.showToast(
        '🔒 Пока доступен только Матео — пройди миссию M3 чтобы открыть Вики (и M6 для Дэнни)!',
        '#f59e0b'
      );
      return;
    }
    const idx = available.indexOf(this.player.protagonist);
    const next = available[(idx + 1) % available.length];
    this.switchProtagonist(next);
  }

  private activateSpecialAbility(): void {
    if (this.player.specialActiveTimer > 0) return;
    if (this.player.specialMeter < 45) {
      this.hud.showToast('Способность ещё заряжается!', '#94a3b8');
      return;
    }

    const hero = PROTAGONISTS[this.player.protagonist];
    this.player.specialActiveTimer = hero.duration;
    this.player.specialMeter = Math.max(0, this.player.specialMeter - 55);
    this.audio.playPayNSpray();

    if (this.player.protagonist === 'mateo') {
      if (this.player.vehicle) this.player.vehicle.nitro = 100;
      this.hud.showToast('⚡ УЛИЧНЫЙ АДРЕНАЛИН: Замедление времени и полный Нитро!', hero.accent);
    } else if (this.player.protagonist === 'viki') {
      this.particles.spawnBurst(this.player.x, this.player.y + 1.2, this.player.z, 0x05d9e8, 28, 16, 0.9, 0, 0.65);
      let empHits = 0;
      for (const v of this.vehicles) {
        if (v === this.player.vehicle || v.destroyed) continue;
        if (v.role === 'police' || v.role === 'syndicate_chase' || v.role === 'boss') {
          if (Math.hypot(v.x - this.player.x, v.z - this.player.z) < 68) {
            v.empDisabledTimer = 8.0;
            empHits++;
          }
        }
      }
      if (this.wantedLevel > 0) this.setWantedLevel(this.wantedLevel - 1);
      this.hud.showToast(`📡 ПРИЗРАК СЕТИ (ЭМИ): Вырублено машин: ${empHits}, VERA-ID взломан!`, hero.accent);
    } else if (this.player.protagonist === 'danny') {
      if (this.wantedLevel > 0) this.setWantedLevel(Math.max(0, this.wantedLevel - 2));
      for (const a of this.actors) {
        if (a.alive && (a.role === 'syndicate' || a.role === 'police')) {
          if (Math.hypot(a.x - this.player.x, a.z - this.player.z) < 28) {
            this.hitActor(a, 45);
          }
        }
      }
      this.hud.showToast('💼 СДЕЛКА С ДЬЯВОЛОМ: Розыск снижен, 2x доход на 10 сек!', hero.accent);
    }
  }

  private launchStoryMission(id: number, fastTravel: boolean): void {
    this.forceExitInteriorImmediate();
    const def = MISSIONS.find((m) => m.id === id);
    if (!def) return;

    if (fastTravel) {
      const dist = Math.hypot(this.player.x - def.startPos.x, this.player.z - def.startPos.z);
      if (dist > 38) {
        if (this.player.vehicle) this.player.exitVehicle(this.world);
        const safe = this.world.resolveCircleCollision(def.startPos.x, def.startPos.z + 3, 0.7);
        this.player.x = safe.x;
        this.player.z = safe.z;
        this.syncPlayerGround();
      }
    }

    this.stopSideActivities();
    const csKey = id === 1 ? 'intro_opening' : `m${id}_intro`;

    const begin = () => {
      this.missions.startMission(id, this.createMissionHost());
      this.audio.playPhoneRing();
    };

    if (CUTSCENES[csKey]) {
      this.playCutscene(csKey, begin);
    } else {
      this.setMode('playing');
      begin();
    }
  }

  private startMissionWithFastTravel(id: number): void {
    this.launchStoryMission(id, true);
  }

  private startNewGame(): void {
    this.forceExitInteriorImmediate();
    this.audio.unlock();
    this.audio.playUiClick();
    this.missions.abortMission(this.createMissionHost());
    this.stopSideActivities();
    this.freeRoamMode = false;
    this.unlockedProtagonists = new Set(['mateo']);
    this.sittingBench = null;
    this.lastHeadlightVehicle = null;
    this.customHeadlightsMode = 'auto';
    this.disablePlayerHeadlightSpots();
    this.missions.completedMissions.clear();
    this.completedSideMissions.clear();
    this.collectedBriefcases.clear();
    this.syncBriefcaseVisibility();
    this.ownedBusinesses.clear();
    this.ownedOutfits = new Set(['default']);
    this.hasStoryBook = false;
    this.foundSecretAerocar = false;
    this.campaignMinDifficulty = this.settings.difficulty;
    this.hud.setHasStoryBook(false);
    this.hud.closeStoryBook();
    this.audio.stopVoice();
    this.cash = 900;
    this.wantedLevel = 0;
    this.resetWantedEvidence();
    this.player.setDifficultyMaxHp(this.getDifficultyConfig().playerMaxHp, false);
    this.player.setPhysique(12, 18);
    this.player.setProtagonist('mateo');
    this.player.applyOutfit('default');
    this.player.unlockedWeapons = new Set(['fists', 'pistol']);
    this.player.ammo = { fists: 0, pistol: 90, smg: 0, rifle: 0, grenade: 0 };
    this.player.selectWeapon('fists');
    this.player.respawnAt(
      LANDMARKS.garageSpawn.x,
      LANDMARKS.garageSpawn.z,
      this.world.getGroundHeight(LANDMARKS.garageSpawn.x, LANDMARKS.garageSpawn.z)
    );
    this.player.armor = 25;
    this.camYaw = 0;
    this.world.timePreset = 'dynamic';
    this.world.setTimeOfDay(7.6);
    this.world.setWeather('clear');
    this.saveProgress();

    // Launch Grand Opening 3D Cutscene -> Mission 1!
    this.playCutscene('intro_opening', () => {
      this.missions.startMission(1, this.createMissionHost());
      this.audio.playPhoneRing();
    });
  }

  private continueSavedGame(): void {
    this.forceExitInteriorImmediate();
    this.audio.unlock();
    this.audio.playUiClick();
    this.freeRoamMode = false;
    this.sittingBench = null;
    this.loadProgress();
    this.player.respawnAt(
      LANDMARKS.safehouse.x,
      LANDMARKS.safehouse.z,
      this.world.getGroundHeight(LANDMARKS.safehouse.x, LANDMARKS.safehouse.z)
    );
    this.wantedLevel = 0;
    this.setMode('playing');
    const next = this.missions.getNextStoryMission();
    if (next) {
      this.hud.showToast(`Продолжение: Миссия ${next.id} «${next.title}»`, '#fbbf24');
    } else {
      this.hud.showToast(
        `Сюжет пройден! Пост-сюжетные контракты (${this.completedSideMissions.size}/${POST_STORY_MISSIONS.length}) открыты в Смартфоне [Tab]`,
        '#22d3ee'
      );
    }
  }

  private startFreeRoam(): void {
    this.forceExitInteriorImmediate();
    this.audio.unlock();
    this.audio.playUiClick();
    this.missions.abortMission(this.createMissionHost());
    this.stopSideActivities();
    this.freeRoamMode = true;
    this.unlockedProtagonists = new Set(['mateo', 'viki', 'danny']);
    this.sittingBench = null;
    this.syncBriefcaseVisibility();
    this.cash = Math.max(this.cash, 7500);
    this.player.unlockWeapon('pistol', 150);
    this.player.unlockWeapon('smg', 200);
    this.player.unlockWeapon('rifle', 150);
    this.player.unlockWeapon('grenade', 8);
    this.player.selectWeapon('rifle');
    this.player.respawnAt(
      LANDMARKS.centralPlaza.x,
      LANDMARKS.centralPlaza.z,
      this.world.getGroundHeight(LANDMARKS.centralPlaza.x, LANDMARKS.centralPlaza.z)
    );
    this.player.armor = 100;
    this.wantedLevel = 0;
    this.world.timePreset = 'dynamic';
    this.setMode('playing');
    this.hud.showToast(
      'Свободная Санта-Вера: 6 пост-сюжетных контрактов в Смартфоне [Tab], 12 золотых кейсов, такси [H] и интерактив [E]!',
      '#05d9e8'
    );
  }

  private setPlatformPaused(paused: boolean): void {
    this.platformPaused = paused;
    this.audio.setPlatformPaused(paused);
    if (paused) {
      this.keys.clear();
      this.mouseDown = false;
      this.touchMoveX = 0;
      this.touchMoveY = 0;
      this.touchNitro = false;
      this.isDraggingCamera = false;
      yandexSdk.setGameplayActive(false);
    } else {
      this.lastFrameTime = performance.now();
      yandexSdk.setGameplayActive(this.mode === 'playing');
    }
  }

  private initYandexPlatform(): void {
    // Mandatory tab visibility & focus audio/physics pause compliance for Yandex Games moderation!
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        this.setPlatformPaused(true);
      } else if (!yandexSdk.isAdShowing()) {
        this.setPlatformPaused(false);
      }
    });
    window.addEventListener('blur', () => {
      this.setPlatformPaused(true);
    });
    window.addEventListener('focus', () => {
      if (!document.hidden && !yandexSdk.isAdShowing()) {
        this.setPlatformPaused(false);
      }
    });
    window.addEventListener('contextmenu', (e) => e.preventDefault());

    const syncPlatformState = async () => {
      this.hud.setTouchControlsEnabled(yandexSdk.isMobileOrTablet);
      // Fast Turbo Multiplayer (GamePush 'fast' + Direct Binary WebRTC P2P UDP + 1ms Local Fast-Lane)
      // is always available in Yandex Games & desktop builds!
      this.hud.setYandexPlatformMode(false);
      // Apply GamePush / Yandex environment language if player hasn't manually picked one yet
      applyEnvironmentDefaultLanguage(yandexSdk.lang);
      this.hud.syncLanguageButtons();

      // Adopt Yandex / GamePush player display name when user hasn't customized one yet
      const platName = yandexSdk.getPlayerName();
      if (platName) {
        this.mp.adoptPlatformPlayerName(platName);
      }

      // Auto-join multiplayer room passed via Yandex Games invite payload (?payload=room=CODE)
      if (!this.mp.getHudSnapshot().connected && !this.mp.getHudSnapshot().connecting) {
        const yandexInviteRoom = yandexSdk.getInviteRoomFromPayload();
        if (yandexInviteRoom) {
          this.connectMultiplayer({
            mode: 'gamepush',
            roomCode: yandexInviteRoom,
            playerName: this.mp.getHudSnapshot().playerName,
          });
        }
      }

      // Merge cloud save if it has more progress than localStorage
      const cloud = await yandexSdk.loadCloudSave();
      if (cloud) {
        const cloudMissions = Array.isArray(cloud.completedMissions) ? cloud.completedMissions.length : 0;
        const cloudSide = Array.isArray(cloud.completedSideMissions) ? cloud.completedSideMissions.length : 0;
        const localScore =
          this.missions.completedMissions.size * 100 + this.completedSideMissions.size * 50 + this.cash * 0.001;
        const cloudScore = cloudMissions * 100 + cloudSide * 50 + (cloud.cash ?? 0) * 0.001;
        if (cloudScore > localScore) {
          try {
            localStorage.setItem(SAVE_KEY, JSON.stringify(cloud));
            this.loadProgress();
            this.hud.setHasSave(true);
          } catch {
            // ignore storage write error
          }
        }
      }
      // Signal Game Ready (gp.gameStart() / LoadingAPI.ready()) once game & cloud sync are ready!
      yandexSdk.signalGameReady();
    };

    void yandexSdk
      .init({
        onPauseRequired: () => this.setPlatformPaused(true),
        onResumeAllowed: () => {
          if (!document.hidden) this.setPlatformPaused(false);
        },
        onLanguageChanged: (nextLang) => {
          applyEnvironmentDefaultLanguage(nextLang);
          this.hud.syncLanguageButtons();
        },
        onLatePlatformReady: () => {
          void syncPlatformState();
        },
      })
      .then(syncPlatformState)
      .catch(() => {
        yandexSdk.signalGameReady();
      });
  }

  private triggerRewardedBonusAd(): void {
    this.audio.unlock();
    yandexSdk.showRewardedAd(
      () => {
        this.cash += 2500;
        this.player.hp = this.player.maxHp;
        this.player.armor = this.player.maxArmor;
        this.player.specialMeter = 100;
        for (const wid of this.player.unlockedWeapons) {
          if (wid !== 'fists') {
            this.player.ammo[wid] = Math.max(this.player.ammo[wid] ?? 0, wid === 'grenade' ? 8 : 120);
          }
        }
        this.saveProgress(true);
        this.audio.playMissionComplete();
        this.hud.showToast('📺 БОНУС ПОЛУЧЕН! +$2,500, 100% HP, 100% Броня и патроны!', '#fde047');
        if (this.mode === 'phone') {
          this.hud.setMode('phone');
        }
      },
      (rewarded) => {
        if (!rewarded) {
          this.hud.showToast('Досмотрите видео до конца, чтобы получить бонус!', '#f59e0b');
        }
      }
    );
  }

  private setMode(newMode: GameMode): void {
    this.mode = newMode;
    this.hud.setMode(newMode);
    yandexSdk.setGameplayActive(newMode === 'playing' && !this.platformPaused);
    if (newMode === 'menu' || newMode === 'cutscene') {
      this.disablePlayerHeadlightSpots();
    }
    if (newMode !== 'playing') {
      this.keys.clear();
      this.mouseDown = false;
      this.touchMoveX = 0;
      this.touchMoveY = 0;
      this.touchNitro = false;
      this.isDraggingCamera = false;
      this.exitPointerLock();
    }
  }

  private createMissionHost(): MissionHost {
    return {
      playerX: this.player.x,
      playerZ: this.player.z,
      playerVehicle: this.player.vehicle,
      wantedLevel: this.wantedLevel,
      getDifficulty: () => this.getDifficultyConfig(),
      getCoopPlayers: () => this.mp.getCoopPlayerPositions(this.player.x, this.player.z, !!this.player.vehicle),
      spawnVehicle: (type, x, z, yaw, role, color) => this.spawnVehicle(type, x, z, yaw, role, color),
      spawnActor: (role, x, z, weapon, hp, tag) => this.spawnActor(role, x, z, weapon, hp, tag),
      spawnPickup: (kind, x, z, val, tag) => this.spawnPickup(kind, x, z, val, tag),
      spawnExplosive: (x, z, kind, tag) => this.spawnExplosive(x, z, kind, tag),
      clearMissionEntities: () => this.clearMissionEntities(),
      setWantedLevel: (stars) => this.setWantedLevel(stars),
      setWeather: (w) => this.world.setWeather(w),
      setProtagonist: (p) => this.switchProtagonist(p, true),
      unlockProtagonist: (p) => this.unlockProtagonist(p),
      queueDialogue: (lines) => this.queueDialogue(lines),
      unlockWeapon: (w, ammo) => {
        this.player.unlockWeapon(w, ammo);
        this.player.selectWeapon(w);
      },
      grantArmor: (amount) => {
        this.player.armor = Math.min(this.player.maxArmor, Math.max(this.player.armor, amount));
      },
      addCash: (amount) => {
        const mult = this.player.protagonist === 'danny' && this.player.specialActiveTimer > 0 ? 2 : 1;
        this.cash += amount * mult;
      },
      playCheckpointSound: () => this.audio.playCheckpoint(),
      onMissionComplete: (mission: MissionDef, isFinal: boolean) => {
        this.audio.playMissionComplete();
        this.checkAndUnlockAchievements(isFinal);
        this.saveProgress();
        this.hud.setHasSave(true);
        if (this.mp.isConnected() && this.mp.isHostAuthority()) {
          this.mp.sendCoopMissionDone({
            missionId: mission.id,
            title: mission.title,
            rewardCash: mission.rewardCash,
            unlockWeapon:
              mission.id === 3 ? 'smg' : mission.id === 6 ? 'rifle' : mission.id === 12 ? 'grenade' : undefined,
            ammo: mission.id === 3 ? 160 : mission.id === 6 ? 160 : mission.id === 12 ? 10 : undefined,
            isFinal,
          });
          this.lastCoopMissionHash = '';
        }
        if (isFinal) {
          this.world.setWeather('clear');
          this.playCutscene('epilogue_sunrise', () => {
            this.mode = 'ending';
            this.hud.showBanner('ending', mission);
            this.exitPointerLock();
          });
        } else {
          this.mode = 'mission_complete';
          this.bannerTimer = 4.2;
          this.hud.showBanner('mission_complete', mission);
        }
        if (mission.id === 5) {
          this.spawnVehicle('supercar', LANDMARKS.garageCarBay.x, LANDMARKS.garageCarBay.z, 0, 'parked', 0x05d9e8);
        }
      },
      onMissionFailed: (reason: string) => {
        this.missionTriggerCooldown = 5;
        if (this.mp.isConnected() && this.mp.isHostAuthority()) {
          this.mp.sendCoopMissionState({
            active: false,
            title: '',
            objectiveText: '',
            subText: '',
            timerSeconds: null,
            bossName: null,
            bossHpRatio: null,
            markers: [],
          });
          this.lastCoopMissionHash = '';
        }
        this.hud.showToast(`МИССИЯ ПРОВАЛЕНА: ${reason}`, '#ef4444');
        this.audio.playWasted();
      },
    };
  }

  // ==========================================
  // EMPIRE, PET DOG, CASINO, RACE & COP PATROL
  // ==========================================

  private handleBuyBusiness(businessId: string): void {
    const biz = BUSINESSES.find((b) => b.id === businessId);
    if (!biz) return;
    if (this.ownedBusinesses.has(biz.id)) {
      this.hud.showToast(`Бизнес «${biz.name}» уже ваш!`, '#94a3b8');
      return;
    }
    if (this.cash < biz.price) {
      this.hud.showToast(`Нужно $${biz.price.toLocaleString('en-US')} для покупки!`, '#ef4444');
      return;
    }
    this.cash -= biz.price;
    this.ownedBusinesses.add(biz.id);
    this.audio.playMissionComplete();
    this.hud.showToast(`Куплен бизнес: ${biz.name} (+$${biz.incomePerTick}/20с)!`, '#4ade80');
    this.checkAndUnlockAchievements();
    this.saveProgress();
  }

  private handleAdoptDog(): void {
    if (this.petDog) {
      this.hud.showToast('Пёс «Рекс» уже с вами!', '#38bdf8');
      return;
    }
    if (this.cash < 800) {
      this.hud.showToast('Нужно $800 для питомца!', '#ef4444');
      return;
    }
    this.cash -= 800;
    this.spawnPetDog();
    this.audio.playPickup();
    this.hud.showToast('🐕 Пёс-компаньон «Рекс» теперь бегает с тобой и защищает в бою!', '#fbbf24');
    this.saveProgress();
  }

  private spawnPetDog(): void {
    if (this.petDog) return;
    this.petDog = new PetCompanion(this.player.x + 2, this.player.z + 2);
    this.petDog.y = this.interiors.isInside() ? 0 : this.world.getGroundHeight(this.petDog.x, this.petDog.z);
    this.petDog.rig.root.position.set(this.petDog.x, this.petDog.y, this.petDog.z);
    this.scene.add(this.petDog.rig.root);
  }

  private handleCasinoBet(bet: 'red' | 'black' | 'zero', stake: number): string {
    if (this.cash < stake) {
      this.hud.showToast(`Недостаточно фишек ($${stake})!`, '#ef4444');
      return `Недостаточно средств ($${stake})`;
    }
    this.cash -= stake;
    const roll = Math.floor(Math.random() * 19);
    const outcome = roll === 0 ? 'zero' : roll <= 9 ? 'red' : 'black';
    const outcomeRu = outcome === 'zero' ? 'ЗЕРО (0)' : outcome === 'red' ? `КРАСНОЕ (${roll})` : `ЧЁРНОЕ (${roll})`;

    if (bet === outcome) {
      const mult = bet === 'zero' ? 8 : 2;
      const win = stake * mult;
      this.cash += win;
      this.audio.playPickup();
      this.hud.showToast(`🎰 Казино «Сол-Бич»: выпало ${outcomeRu}! Выигрыш +$${win}!`, '#4ade80');
      this.saveProgress();
      return `Выпало ${outcomeRu} — ПОБЕДА +$${win}!`;
    } else {
      this.audio.playUiClick();
      this.saveProgress();
      return `Выпало ${outcomeRu} — ставка сгорела (-$${stake})`;
    }
  }

  private startStreetRace(): void {
    if (this.missions.activeMission) {
      this.hud.showToast('Сначала завершите текущую сюжетную миссию!', '#f59e0b');
      return;
    }
    this.stopSideActivities();
    this.streetRaceActive = true;
    this.streetRacePoints = [
      { x: 245, z: -105 },
      { x: 245, z: 105 },
      { x: 105, z: 175 },
      { x: 35, z: -35 },
    ];
    this.streetRaceIdx = 0;
    this.streetRaceTimer = 85;
    if (!this.player.vehicle) {
      const car = this.spawnVehicle('sports', this.player.x + 3, this.player.z + 3, 0, 'parked', 0xffbe0b);
      this.player.enterVehicle(car);
    }
    this.setMode('playing');
    this.audio.playCheckpoint();
    this.hud.showToast('🏁 СТРИТ-РЕЙСИНГ СТАРТОВАЛ! Пройди 4 маяка по Сол-Бич (приз $2,500)!', '#05d9e8');
  }

  private togglePolicePatrol(): void {
    if (!this.player.vehicle || this.player.vehicle.type !== 'police') {
      this.hud.showToast('Сядь в полицейский перехватчик «Центурион» для режима Патруля!', '#38bdf8');
      return;
    }
    if (this.missions.activeMission) {
      this.hud.showToast('Завершите сюжетную миссию перед началом Патруля!', '#f59e0b');
      return;
    }
    if (this.vigilanteActive) {
      this.stopSideActivities();
      this.hud.showToast('Режим «Патруль ДПС» завершён', '#94a3b8');
      return;
    }
    this.stopSideActivities();
    this.vigilanteActive = true;
    this.vigilanteLevel = 1;
    this.setWantedLevel(0);
    this.player.vehicle.sirenActive = true;
    this.spawnNextVigilanteCriminal();
    this.audio.playCheckpoint();
    this.hud.showToast('🚓 ПАТРУЛЬ «ЦЕНТУРИОН» АКТИВЕН! Перехвати и уничтожь авто преступников!', '#38bdf8');
  }

  private spawnNextVigilanteCriminal(): void {
    const roadX = ROAD_COORDS[Math.floor(Math.random() * ROAD_COORDS.length)];
    const roadZ = ROAD_COORDS[Math.floor(Math.random() * ROAD_COORDS.length)];
    const v = this.spawnVehicle('sedan', roadX, roadZ, 0, 'vigilante_target', 0x18181b);
    v.hp = 150 + this.vigilanteLevel * 25;
    v.maxHp = v.hp;
    v.aiAxis = 'x';
    v.aiRoadIndex = 3;
    this.vigilanteTargetCar = v;
  }

  private stopSideActivities(): void {
    this.streetRaceActive = false;
    this.vigilanteActive = false;
    this.mpRaceActive = false;
    this.taxiJob = null;
    if (this.vigilanteTargetCar) {
      this.scene.remove(this.vigilanteTargetCar.rig.root);
      const idx = this.vehicles.indexOf(this.vigilanteTargetCar);
      if (idx >= 0) this.vehicles.splice(idx, 1);
      this.vigilanteTargetCar = null;
    }
    this.cleanupActiveSideMission();
  }

  private cleanupActiveSideMission(): void {
    const sm = this.activeSideMission;
    if (!sm) return;
    for (const e of sm.enemies) {
      this.scene.remove(e.rig.root);
      const idx = this.actors.indexOf(e);
      if (idx >= 0) this.actors.splice(idx, 1);
    }
    for (const al of sm.allies) {
      this.scene.remove(al.rig.root);
      const idx = this.actors.indexOf(al);
      if (idx >= 0) this.actors.splice(idx, 1);
    }
    for (const p of sm.pickups) {
      this.scene.remove(p.mesh);
      const idx = this.pickups.indexOf(p);
      if (idx >= 0) this.pickups.splice(idx, 1);
    }
    if (sm.targetCar && sm.targetCar !== this.player.vehicle) {
      this.scene.remove(sm.targetCar.rig.root);
      const idx = this.vehicles.indexOf(sm.targetCar);
      if (idx >= 0) this.vehicles.splice(idx, 1);
    }
    if (sm.chaserCar && sm.chaserCar !== this.player.vehicle) {
      this.scene.remove(sm.chaserCar.rig.root);
      const idx = this.vehicles.indexOf(sm.chaserCar);
      if (idx >= 0) this.vehicles.splice(idx, 1);
    }
    this.activeSideMission = null;
  }

  private getFriendRosterMeta(id: CharacterId): {
    name: string;
    appearance: CharacterAppearance;
    weapon: WeaponId;
    voiceKey: string;
  } {
    switch (id) {
      case 'viki':
        return { name: 'Вики Лоренц', appearance: 'viki', weapon: 'smg', voiceKey: 'viki' };
      case 'danny':
        return { name: 'Дэнни Ковач', appearance: 'danny', weapon: 'rifle', voiceKey: 'danny' };
      case 'dima':
        return { name: 'Дима Соколов', appearance: 'dima', weapon: 'smg', voiceKey: 'dima' };
      case 'elena':
        return { name: 'Елена Вега', appearance: 'elena', weapon: 'pistol', voiceKey: 'elena' };
      default:
        return { name: 'Матео Дуарте', appearance: 'mateo', weapon: 'rifle', voiceKey: 'mateo' };
    }
  }

  private spawnSquadFriends(ids: CharacterId[], aroundX: number, aroundZ: number, tag: string): Actor[] {
    const out: Actor[] = [];
    for (let i = 0; i < ids.length; i++) {
      const meta = this.getFriendRosterMeta(ids[i]);
      const ang = (i / Math.max(1, ids.length)) * Math.PI * 2 + 0.6;
      const safe = this.world.resolveCircleCollision(
        aroundX + Math.sin(ang) * 3.4,
        aroundZ + Math.cos(ang) * 3.4,
        0.55
      );
      const ally = this.spawnActor(
        'ally',
        this.world.isInWater(safe.x, safe.z) ? aroundX : safe.x,
        this.world.isInWater(safe.x, safe.z) ? aroundZ : safe.z,
        meta.weapon,
        280,
        tag,
        undefined,
        meta.appearance
      );
      ally.allyName = meta.name;
      ally.allyVoiceKey = meta.voiceKey;
      ally.allySlot = i;
      out.push(ally);
    }
    return out;
  }

  private clearFreeRoamSquad(): void {
    for (const al of this.freeRoamSquad) {
      this.scene.remove(al.rig.root);
      const idx = this.actors.indexOf(al);
      if (idx >= 0) this.actors.splice(idx, 1);
    }
    this.freeRoamSquad = [];
  }

  private toggleFreeRoamSquad(): void {
    if (this.interiors.isInside()) {
      this.hud.showToast('👥 Выйди на улицу, чтобы позвать отряд друзей!', '#f59e0b');
      return;
    }
    if (this.freeRoamSquad.length > 0) {
      this.clearFreeRoamSquad();
      this.audio.playUiClick();
      if (this.squadExposed || this.wantedLevel > 0) {
        this.squadExposed = false;
        this.heat = Math.max(0, this.heat - 18);
        if (this.wantedLevel > 0 && this.wantedPhase === 'searching') {
          this.evadeTimer = Math.max(0.5, this.evadeTimer * 0.65);
        }
        this.hud.showToast('👥 РАЗДЕЛЕНИЕ С НАПАРНИКАМИ! Друзья увели патрули в сторону — Жара снижена!', '#22c55e');
      } else {
        this.hud.showToast('👋 Друзья разъехались по делам. Позвать снова — [G]', '#94a3b8');
      }
      return;
    }
    const roster: CharacterId[] =
      this.player.protagonist === 'viki'
        ? ['mateo', 'danny', 'dima', 'elena']
        : this.player.protagonist === 'danny'
        ? ['mateo', 'viki', 'dima', 'elena']
        : ['viki', 'danny', 'dima', 'elena'];
    this.freeRoamSquad = this.spawnSquadFriends(roster, this.player.x, this.player.z, 'freeroam_squad');
    this.audio.playPickup();
    this.unlockAchievement('street_crew');
    this.hud.showToast('👥 БАНДА В СБОРЕ! 4 друга идут и сражаются рядом с тобой! (Распустить — [G])', '#2dd4bf');
    if (!this.activeDialogue && !this.audio.isVoiceSpeaking()) {
      this.audio.speakDialogue('Все на месте, капитан! Погнали кататься и наводить порядок в Санта-Вере!', 'viki');
    }
  }

  private cleanupActiveWorldEvent(): void {
    const ev = this.activeWorldEvent;
    if (!ev) return;
    for (const e of ev.enemies) {
      this.scene.remove(e.rig.root);
      const idx = this.actors.indexOf(e);
      if (idx >= 0) this.actors.splice(idx, 1);
    }
    if (ev.pickup) {
      this.scene.remove(ev.pickup.mesh);
      const idx = this.pickups.indexOf(ev.pickup);
      if (idx >= 0) this.pickups.splice(idx, 1);
    }
    this.activeWorldEvent = null;
  }

  private updateDynamicWorldEvents(dt: number): void {
    if (
      this.interiors.isInside() ||
      this.missions.activeMission ||
      this.activeSideMission ||
      this.streetRaceActive ||
      this.taxiJob ||
      this.mp.isGuestMirrorMode()
    ) {
      return;
    }

    if (!this.activeWorldEvent) {
      this.worldEventCooldown -= dt;
      if (this.worldEventCooldown > 0) return;
      this.worldEventCooldown = 105 + Math.random() * 40;

      // Pick a clear dry road/sidewalk spot 55–85m ahead of player
      let spawnX = 0;
      let spawnZ = 0;
      let found = false;
      for (let attempt = 0; attempt < 16; attempt++) {
        const ang = Math.random() * Math.PI * 2;
        const dist = 54 + Math.random() * 34;
        const cx = THREE.MathUtils.clamp(this.player.x + Math.sin(ang) * dist, -540, 540);
        const cz = THREE.MathUtils.clamp(this.player.z + Math.cos(ang) * dist, -500, 440);
        if (this.world.isInWater(cx, cz)) continue;
        const res = this.world.resolveCircleCollision(cx, cz, 2.2);
        if (Math.hypot(res.x - cx, res.z - cz) < 0.3) {
          spawnX = cx;
          spawnZ = cz;
          found = true;
          break;
        }
      }
      if (!found) return;

      const roll = Math.floor(Math.random() * 3);
      if (roll === 0) {
        const e1 = this.spawnActor('syndicate', spawnX - 3, spawnZ + 2, 'smg', 75, 'world_event');
        const e2 = this.spawnActor('syndicate', spawnX + 3, spawnZ - 2, 'pistol', 75, 'world_event');
        const p = this.spawnPickup('mission_stash', spawnX, spawnZ, 0, 'world_event');
        this.activeWorldEvent = {
          kind: 'armored_drop',
          title: '💼 Событие: Тайный сброс груза (+$1,200)',
          x: spawnX,
          z: spawnZ,
          reward: 1200,
          enemies: [e1, e2],
          pickup: p,
          timer: 95,
        };
        this.hud.showToast('💼 СЛУЧАЙНОЕ СОБЫТИЕ: Рядом замечен сброс груза синдиката (+$1,200)!', '#fbbf24');
      } else if (roll === 1) {
        const enemies = [
          this.spawnActor('syndicate', spawnX - 3.5, spawnZ, 'pistol', 65, 'world_event'),
          this.spawnActor('syndicate', spawnX + 3.5, spawnZ + 2, 'smg', 65, 'world_event'),
          this.spawnActor('syndicate', spawnX, spawnZ - 3.5, 'pistol', 65, 'world_event'),
        ];
        this.activeWorldEvent = {
          kind: 'street_ambush',
          title: '🚨 Событие: Уличная засада банды (+$950)',
          x: spawnX,
          z: spawnZ,
          reward: 950,
          enemies,
          pickup: null,
          timer: 95,
        };
        this.hud.showToast('🚨 СОБЫТИЕ НА УЛИЦЕ: Бандиты устроили засаду поблизости — помоги кварталу (+$950)!', '#f97316');
      } else {
        this.activeWorldEvent = {
          kind: 'speed_gate',
          title: '⚡ Событие: Стрит-радар (>80 км/ч → +$800)',
          x: spawnX,
          z: spawnZ,
          reward: 800,
          enemies: [],
          pickup: null,
          timer: 75,
        };
        this.hud.showToast('⚡ СТРИТ-ЧЕЛЛЕНДЖ: Пролети через золотой маяк быстрее 80 км/ч и забери $800!', '#05d9e8');
      }
      return;
    }

    const ev = this.activeWorldEvent;
    ev.timer -= dt;
    if (ev.timer <= 0 || Math.hypot(this.player.x - ev.x, this.player.z - ev.z) > 220) {
      this.cleanupActiveWorldEvent();
      return;
    }

    if (ev.kind === 'armored_drop' && ev.pickup?.collected) {
      this.cash += ev.reward;
      this.audio.playMissionComplete();
      this.hud.showToast(`💼 Груз перехвачен! +$${ev.reward.toLocaleString('en-US')}`, '#4ade80');
      this.cleanupActiveWorldEvent();
      this.saveProgress();
    } else if (ev.kind === 'street_ambush' && ev.enemies.every((e) => !e.alive)) {
      this.cash += ev.reward;
      this.audio.playMissionComplete();
      this.hud.showToast(`🚨 Квартал спасён! Жители благодарят: +$${ev.reward.toLocaleString('en-US')}`, '#4ade80');
      if (!this.audio.isVoiceSpeaking()) {
        this.audio.speakDialogue('Огромное спасибо! Вы спасли наш квартал!', 'npc_civilian_f');
      }
      this.cleanupActiveWorldEvent();
      this.saveProgress();
    } else if (ev.kind === 'speed_gate' && this.player.vehicle) {
      const kmh = Math.abs(this.player.vehicle.speed) * 4.2;
      if (kmh >= 80 && Math.hypot(this.player.x - ev.x, this.player.z - ev.z) < 12) {
        this.cash += ev.reward;
        this.audio.playMissionComplete();
        this.hud.showToast(`⚡ РЕКОРД СКОРОСТИ (${Math.round(kmh)} км/ч)! +$${ev.reward}`, '#05d9e8');
        this.cleanupActiveWorldEvent();
        this.saveProgress();
      }
    }
  }

  // ==========================================
  // POST-STORY SIDE MISSIONS (6 CONTRACTS S1–S6)
  // ==========================================

  private isPostStoryUnlocked(): boolean {
    return this.freeRoamMode || this.missions.completedMissions.size >= MISSIONS.length;
  }

  private startPostStoryMission(id: PostStoryMissionId): void {
    if (!this.isPostStoryUnlocked()) {
      this.hud.showToast('🔒 Контракт откроется после завершения сюжета (или в Свободной игре)', '#f59e0b');
      return;
    }
    const def = POST_STORY_MISSIONS.find((s) => s.id === id);
    if (!def) return;

    this.forceExitInteriorImmediate();
    this.sittingBench = null;
    this.missions.abortMission(this.createMissionHost());
    this.stopSideActivities();
    this.cleanupActiveWorldEvent();
    this.clearFreeRoamSquad();
    this.audio.unlock();
    this.audio.playPhoneRing();

    if (def.cutsceneId) {
      this.playCutscene(def.cutsceneId, () => {
        this.beginPostStoryMissionGameplay(def);
      });
    } else {
      this.beginPostStoryMissionGameplay(def);
    }
  }

  private beginPostStoryMissionGameplay(def: PostStoryMissionDef): void {
    const id = def.id;
    this.setMode('playing');

    const sm: NonNullable<Game['activeSideMission']> = {
      def,
      stage: 0,
      wave: 0,
      holdTimer: 0,
      timer: null,
      checkpoints: [],
      cpIdx: 0,
      enemies: [],
      allies: [],
      pickups: [],
      targetCar: null,
      chaserCar: null,
      stuntTargets: [],
      objectiveText: `${def.icon} ${def.code}: «${def.title}»`,
      subText: def.description,
    };

    if (id === 'race_palma') {
      // Spawn a sleek turquoise GT Coupe if player is on foot or in slow/aquatic craft
      if (!this.player.vehicle || this.player.vehicle.spec.isAquatic) {
        const gt = this.spawnVehicle('sports', 214, -140, Math.PI / 2, 'parked', 0x06b6d4);
        this.player.enterVehicle(gt);
        this.camYaw = gt.yaw;
      } else {
        this.player.vehicle.x = 214;
        this.player.vehicle.z = -140;
        this.player.vehicle.y = 0;
        this.player.vehicle.yaw = Math.PI / 2;
        this.player.vehicle.speed = 0;
        this.player.vehicle.nitro = 100;
        this.camYaw = Math.PI / 2;
      }
      sm.timer = 140;
      sm.checkpoints = [
        { x: 356, z: -140, label: 'Мост Золотой Зари (Восток)' },
        { x: 515, z: -215, label: 'Северный бульвар Пальма-Кис' },
        { x: 604, z: -96, label: 'Гранд-Отель «Пальма-Кис»' },
        { x: 530, z: 22, label: 'Южный поворот острова' },
        { x: 468, z: -140, label: 'Выезд на Золотой Мост' },
        { x: 256, z: -140, label: 'Набережная Сол-Бич' },
        { x: 220, z: 120, label: 'Финиш — Казино-Палас' },
      ];
      sm.objectiveText = `🏎 ${def.code}: Гран-при «Золотой Мост» (0 / ${sm.checkpoints.length})`;
      sm.subText = `Мчись через Мост Золотой Зари к точке: ${sm.checkpoints[0].label}`;
      this.queueDialogue([
        {
          speaker: 'dima',
          speakerName: 'Дима Соколов',
          role: 'Автомеханик',
          text: 'Дорогу на Пальма-Кис расчистили! Пройди все 7 чекпоинтов через Золотой Мост на время — приз $4,500!',
          duration: 4.5,
          isPhone: true,
        },
      ]);
    } else if (id === 'raid_steelcity') {
      const guardCoords = [
        { x: -578, z: -24 },
        { x: -598, z: -8 },
        { x: -556, z: 4 },
        { x: -576, z: 22 },
        { x: -610, z: -28 },
      ];
      for (const gc of guardCoords) {
        sm.enemies.push(this.spawnActor('syndicate', gc.x, gc.z, 'smg', 66, 'side_mission'));
      }
      sm.pickups.push(this.spawnPickup('mission_stash', -586, -12, 500, 'side_mission'));
      sm.pickups.push(this.spawnPickup('mission_stash', -564, 14, 500, 'side_mission'));
      sm.objectiveText = `🏭 ${def.code}: Зачистка НПЗ «Сталь-Сити»`;
      sm.subText = 'Отправляйся в западную промзону «Сталь-Сити», разбей 5 контрабандистов и забери 2 ящика!';
      this.queueDialogue([
        {
          speaker: 'elena',
          speakerName: 'Элена Варгас',
          role: 'Журналист',
          text: 'Уцелевшая ячейка Синдиката осела среди цистерн «Сталь-Сити». Зачисти охрану и забери оба ящика с уликами!',
          duration: 4.8,
          isPhone: true,
        },
      ]);
    } else if (id === 'heist_palma_car') {
      const target = this.spawnVehicle('sports', 606, -162, -Math.PI / 2, 'mission_target', 0xfef3c7);
      sm.targetCar = target;
      sm.enemies.push(this.spawnActor('syndicate', 598, -156, 'pistol', 60, 'side_mission'));
      sm.enemies.push(this.spawnActor('syndicate', 612, -168, 'smg', 60, 'side_mission'));
      sm.objectiveText = `💎 ${def.code}: Угон суперкара с Пальма-Кис`;
      sm.subText = 'Пересеки Золотой Мост, забери белый спорткар у Гранд-Отеля «Пальма-Кис» и доставь в Гараж Димы!';
      this.queueDialogue([
        {
          speaker: 'viki',
          speakerName: 'Вики Леннокс',
          role: 'Пилот и угонщица',
          text: 'На стоянке Гранд-Отеля «Пальма-Кис» стоит заказной суперкар «Veloce GT». Забирай и гони к Диме!',
          duration: 4.8,
          isPhone: true,
        },
      ]);
    } else if (id === 'courier_sanvalley') {
      sm.timer = 165;
      sm.checkpoints = [
        { x: -162, z: -556, label: 'Кафе «Шоссе-66» (Сан-Валли)' },
        { x: 112, z: -560, label: 'АЗС «Вера-Ойл 24»' },
        { x: -340, z: -545, label: 'Ранчо на западном съезде' },
        { x: -42, z: -312, label: 'Вилла Серра-Альта (Доставка)' },
      ];
      sm.objectiveText = `🛣 ${def.code}: Экспресс Шоссе-66 (0 / ${sm.checkpoints.length})`;
      sm.subText = `Собери груз в точке: ${sm.checkpoints[0].label}`;
      this.queueDialogue([
        {
          speaker: 'danny',
          speakerName: 'Дэнни Коста',
          role: 'Финансист',
          text: 'Клиенты на Шоссе-66 ждут срочные пакеты! Прокатись по пригороду «Сан-Валли» и финишируй на Серра-Альте!',
          duration: 4.6,
          isPhone: true,
        },
      ]);
    } else if (id === 'raid_fortvera') {
      const dockGuards = [
        { x: 32, z: 458 },
        { x: 56, z: 454 },
        { x: 78, z: 468 },
        { x: 46, z: 478 },
        { x: 14, z: 468 },
      ];
      for (const dg of dockGuards) {
        sm.enemies.push(this.spawnActor('syndicate', dg.x, dg.z, 'rifle', 68, 'side_mission'));
      }
      sm.pickups.push(this.spawnPickup('mission_stash', 40, 464, 500, 'side_mission'));
      sm.pickups.push(this.spawnPickup('mission_stash', 66, 460, 500, 'side_mission'));
      sm.pickups.push(this.spawnPickup('mission_stash', 86, 470, 500, 'side_mission'));
      sm.objectiveText = `⚓ ${def.code}: Рейд на контейнеровоз «Форт-Вера»`;
      sm.subText = 'Штурмуй южный причал «Форт-Вера», забери 3 золотых кейса у сухогруза и доставь в Порт Сан-Ласаро!';
      this.queueDialogue([
        {
          speaker: 'mateo',
          speakerName: 'Матео Моралес',
          role: 'Уличный гонщик',
          text: 'На южном причале «Форт-Вера» стоит 88-метровый контейнеровоз контрабандистов. Заберём 3 кейса — и уходим!',
          duration: 4.8,
          isPhone: true,
        },
      ]);
    } else if (id === 'stunt_tour') {
      sm.stuntTargets = [
        { x: -422, z: 60, label: 'Трамплин ВПП Аэропорта SVX', done: false },
        { x: -565, z: 224, label: 'Промышленный трамплин «Сталь-Сити»', done: false },
        { x: -38, z: -338, label: 'Смотровой трамплин «Серра-Альта»', done: false },
        { x: 10, z: 466, label: 'Морской трамплин «Форт-Вера»', done: false },
      ];
      sm.objectiveText = `🚀 ${def.code}: Король трамплинов (0 / 4)`;
      sm.subText = 'Разгонись на машине с Нитро [Shift] и соверши эффектный прыжок с 4 главных трамплинов карты!';
      this.queueDialogue([
        {
          speaker: 'viki',
          speakerName: 'Вики Леннокс',
          role: 'Пилот и каскадёр',
          text: 'Докажи всему мегаполису, кто король дорог! Прыгни с трамплинов в SVX, Сталь-Сити, Серра-Альте и Форт-Вере!',
          duration: 4.8,
          isPhone: true,
        },
      ]);
    } else if (id === 'squad_heist_casino') {
      // S7: Squad Heist with 3 Friends (Viki + Danny + Dima) near Casino Palace!
      if (this.player.vehicle) this.player.exitVehicle(this.world);
      const sp = this.world.resolveCircleCollision(185, 112, 0.7);
      this.player.x = sp.x;
      this.player.z = sp.z;
      this.syncPlayerGround();
      sm.allies = this.spawnSquadFriends(['viki', 'danny', 'dima'], sp.x, sp.z, 'side_mission');
      sm.targetCar = this.spawnVehicle('supercar', 178, 118, 0.5, 'parked', 0xa855f7);
      const guardPts = [
        { x: 204, z: 112 },
        { x: 214, z: 124 },
        { x: 218, z: 102 },
        { x: 226, z: 116 },
        { x: 208, z: 96 },
        { x: 228, z: 106 },
        { x: 216, z: 132 },
      ];
      for (const gp of guardPts) {
        const sgp = this.world.resolveCircleCollision(gp.x, gp.z, 0.6);
        sm.enemies.push(this.spawnActor('syndicate', sgp.x, sgp.z, 'smg', 80, 'side_mission'));
      }
      for (const [px, pz] of [
        [212, 114],
        [222, 108],
        [220, 124],
      ]) {
        const spk = this.world.resolveCircleCollision(px, pz, 0.6);
        sm.pickups.push(this.spawnPickup('mission_stash', spk.x, spk.z, 500, 'side_mission'));
      }
      sm.holdTimer = 18;
      sm.objectiveText = `💎 ${def.code}: Штурм с 3 друзьями — Враги: 7 • Кейсы: 0/3`;
      sm.subText = 'Вики, Дэнни и Дима прикрывают тебя! Разбейте охрану у Казино и заберите 3 золотых кейса!';
      this.queueDialogue([
        {
          speaker: 'viki',
          speakerName: 'Вики Лоренц',
          role: 'Отряд из 4 друзей',
          text: 'Мы прямо за тобой, Матео! Зачищаем охрану у Казино и забираем все три золотых кейса!',
          duration: 4.4,
          voiceKey: 'viki',
        },
      ]);
    } else if (id === 'squad_starfish_siege') {
      // S8: 3-Wave Villa Defense on Starfish Island with Elena + Viki + Danny!
      if (this.player.vehicle) this.player.exitVehicle(this.world);
      const sp = this.world.resolveCircleCollision(540, 430, 0.7);
      this.player.x = sp.x;
      this.player.z = sp.z;
      this.syncPlayerGround();
      sm.allies = this.spawnSquadFriends(['elena', 'viki', 'danny'], sp.x, sp.z, 'side_mission');
      sm.wave = 1;
      for (const [gx, gz] of [
        [520, 424],
        [524, 438],
        [558, 424],
        [556, 440],
        [540, 412],
      ]) {
        const safe = this.world.resolveCircleCollision(gx, gz, 0.6);
        if (!this.world.isInWater(safe.x, safe.z)) {
          sm.enemies.push(this.spawnActor('syndicate', safe.x, safe.z, 'smg', 78, 'side_mission'));
        }
      }
      sm.objectiveText = `🛡️ ${def.code}: Оборона Острова Звёзд — Волна 1 / 3`;
      sm.subText = 'Держите периметр плечом к плечу с Еленой, Вики и Дэнни!';
      this.queueDialogue([
        {
          speaker: 'elena',
          speakerName: 'Елена Вега',
          role: 'Отряд обороны',
          text: 'Первая волна идёт с моста! Прикроем друг друга — ни шагу назад!',
          duration: 4.2,
          voiceKey: 'elena',
        },
      ]);
    } else if (id === 'squad_convoy_intercept') {
      // S9: Armored Convoy Intercept near Airport SVX with Dima + Danny!
      if (this.player.vehicle) this.player.exitVehicle(this.world);
      const sp = this.world.resolveCircleCollision(-348, 120, 0.7);
      this.player.x = sp.x;
      this.player.z = sp.z;
      this.syncPlayerGround();
      sm.allies = this.spawnSquadFriends(['dima', 'danny'], sp.x, sp.z, 'side_mission');
      sm.targetCar = this.spawnVehicle('muscle', -344, 124, Math.PI * 0.5, 'parked', 0xf59e0b);
      sm.chaserCar = this.spawnVehicle('swat', -396, 108, Math.PI * 0.5, 'mission_target', 0x1e293b);
      const convoyGuards = [
        { x: -392, z: 102 },
        { x: -392, z: 114 },
        { x: -404, z: 104 },
        { x: -404, z: 114 },
        { x: -384, z: 108 },
        { x: -410, z: 108 },
      ];
      for (const cg of convoyGuards) {
        const s = this.world.resolveCircleCollision(cg.x, cg.z, 0.6);
        sm.enemies.push(this.spawnActor('syndicate', s.x, s.z, 'rifle', 86, 'side_mission'));
      }
      for (const [px, pz] of [
        [-396, 104],
        [-402, 110],
        [-390, 112],
      ]) {
        sm.pickups.push(this.spawnPickup('mission_stash', px, pz, 600, 'side_mission'));
      }
      sm.objectiveText = `🚛 ${def.code}: Перехват конвоя (с Димой и Дэнни) • Груз: 0/3`;
      sm.subText = 'Атакуйте бронеколонну у трассы SVX втроём, заберите 3 слитка и доставьте в Гараж Димы!';
      this.queueDialogue([
        {
          speaker: 'dima',
          speakerName: 'Дима Соколов',
          role: 'Команда перехвата',
          text: 'Броневик прямо по курсу на трассе SVX! Запрыгивай в жёлтый маслкар — мы с Дэнни прикроем огнём!',
          duration: 4.5,
          voiceKey: 'dima',
        },
      ]);
    } else if (id === 'squad_grand_finale') {
      // S10: Grand Finale with ALL 4 FRIENDS (Viki + Danny + Dima + Elena)!
      const car = this.spawnVehicle('supercar', 240, 50, -Math.PI * 0.5, 'parked', 0xfacc15);
      if (this.player.vehicle) this.player.exitVehicle(this.world);
      this.player.enterVehicle(car);
      this.camYaw = car.yaw;
      sm.targetCar = car;
      sm.allies = this.spawnSquadFriends(['viki', 'danny', 'dima', 'elena'], 240, 54, 'side_mission');
      sm.checkpoints = [
        { x: 254, z: 16, label: 'Набережная Пирса Сол-Бич' },
        { x: 0, z: 24, label: 'Центральная площадь Санта-Веры' },
        { x: -92, z: -342, label: 'Вершина Обсерватории Серра-Альта' },
      ];
      sm.objectiveText = `👑 ${def.code}: Кортеж легенд с 4 друзьями (0 / 3)`;
      sm.subText = `Прокатись с друзьями к точке: ${sm.checkpoints[0].label}`;
      this.queueDialogue([
        {
          speaker: 'mateo',
          speakerName: 'Матео «Тигр» Дуарте',
          role: 'Вся команда в сборе',
          text: 'Вся пятёрка в сборе! Стартуем от Сол-Бич через Центр прямо к Обсерватории — покажем городу, кто здесь легенды!',
          duration: 4.8,
          voiceKey: 'mateo',
        },
      ]);
    }

    this.activeSideMission = sm;
    this.hud.showToast(`${def.icon} Контракт запущен: «${def.title}»`, def.color);
  }

  private abortPostStoryMission(): void {
    if (!this.activeSideMission) return;
    const title = this.activeSideMission.def.title;
    this.cleanupActiveSideMission();
    this.hud.showToast(`Контракт «${title}» прерван`, '#f59e0b');
    this.setMode('playing');
  }

  private completePostStoryMission(): void {
    const sm = this.activeSideMission;
    if (!sm) return;
    const def = sm.def;
    const wasAlreadyDone = this.completedSideMissions.has(def.id);
    this.completedSideMissions.add(def.id);

    const mult = this.player.protagonist === 'danny' && this.player.specialActiveTimer > 0 ? 2 : 1;
    const reward = def.rewardCash * mult;
    this.cash += reward;
    this.cleanupActiveSideMission();
    this.audio.playMissionComplete();
    this.particles.spawnBurst(this.player.x, this.player.y + 2.2, this.player.z, 0xfbbf24, 24, 10, 1.2, 5, 0.7);

    const doneCount = this.completedSideMissions.size;
    if (!wasAlreadyDone && doneCount === POST_STORY_MISSIONS.length) {
      this.cash += 25000;
      this.hud.showToast(
        `👑 ЛЕГЕНДА САНТА-ВЕРЫ! Все ${POST_STORY_MISSIONS.length} пост-сюжетных контрактов выполнены! Мега-бонус +$25,000!`,
        '#fbbf24'
      );
    } else {
      this.hud.showToast(
        `🏆 Контракт ${def.code} «${def.title}» выполнен! +$${reward.toLocaleString('en-US')} (${doneCount}/${POST_STORY_MISSIONS.length})`,
        '#4ade80'
      );
    }
    this.checkAndUnlockAchievements();
    this.saveProgress();

    // Play grand beach celebration cutscene after S10!
    if (def.id === 'squad_grand_finale') {
      this.playCutscene('side_s10_outro', () => {
        this.setMode('playing');
        void yandexSdk.maybeRequestReview();
      });
    } else {
      yandexSdk.showFullscreenAd();
      void yandexSdk.maybeRequestReview();
    }
  }

  private updatePostStoryMission(dt: number): void {
    const sm = this.activeSideMission;
    if (!sm) return;

    if (sm.timer !== null) {
      sm.timer -= dt;
      if (sm.timer <= 0) {
        const title = sm.def.title;
        this.cleanupActiveSideMission();
        this.hud.showToast(`⏱ Контракт «${title}» провален: время вышло!`, '#ef4444');
        return;
      }
    }

    const id = sm.def.id;
    if (id === 'race_palma' || id === 'courier_sanvalley') {
      const cp = sm.checkpoints[sm.cpIdx];
      if (cp && Math.hypot(this.player.x - cp.x, this.player.z - cp.z) < 12.5) {
        this.audio.playCheckpoint();
        sm.cpIdx++;
        if (sm.cpIdx >= sm.checkpoints.length) {
          this.completePostStoryMission();
          return;
        }
        const nextCp = sm.checkpoints[sm.cpIdx];
        sm.objectiveText = `${sm.def.icon} ${sm.def.code}: ${sm.def.title} (${sm.cpIdx} / ${sm.checkpoints.length})`;
        sm.subText = `Следующая точка: ${nextCp.label}`;
        this.hud.showToast(`✓ Чекпоинт ${sm.cpIdx}/${sm.checkpoints.length}: ${cp.label}`, sm.def.color);
      }
    } else if (id === 'raid_steelcity') {
      const aliveEnemies = sm.enemies.filter((e) => e.alive).length;
      const leftPickups = sm.pickups.filter((p) => !p.collected).length;
      sm.objectiveText = `🏭 ${sm.def.code}: Врагов: ${aliveEnemies} • Ящиков: ${2 - leftPickups}/2`;
      sm.subText =
        aliveEnemies > 0
          ? 'Устрани оставшихся контрабандистов на НПЗ «Сталь-Сити»!'
          : leftPickups > 0
          ? 'Собери оставшиеся ящики с уликами на базе!'
          : 'Зачистка завершена!';
      if (aliveEnemies === 0 && leftPickups === 0) {
        this.completePostStoryMission();
      }
    } else if (id === 'heist_palma_car') {
      const car = sm.targetCar;
      if (!car || car.destroyed) {
        this.cleanupActiveSideMission();
        this.hud.showToast('💥 Заказной суперкар уничтожен! Контракт провален.', '#ef4444');
        return;
      }
      if (sm.stage === 0) {
        if (this.player.vehicle === car) {
          sm.stage = 1;
          sm.objectiveText = `💎 ${sm.def.code}: Доставь суперкар в Гараж Димы`;
          sm.subText = 'Уходи с острова Пальма-Кис по Золотому Мосту и загони машину к гаражу!';
          sm.chaserCar = this.spawnVehicle('suv', 562, -142, -Math.PI / 2, 'syndicate_chase', 0x111827);
          this.hud.showToast('💎 Суперкар твой! Охрана бросилась в погоню — гони к Гаражу Димы!', '#ec4899');
        }
      } else {
        const distGarage = Math.hypot(car.x - LANDMARKS.garageSpawn.x, car.z - LANDMARKS.garageSpawn.z);
        if (distGarage < 12 && this.player.vehicle === car) {
          this.completePostStoryMission();
        }
      }
    } else if (id === 'raid_fortvera') {
      const leftPickups = sm.pickups.filter((p) => !p.collected).length;
      if (sm.stage === 0) {
        sm.objectiveText = `⚓ ${sm.def.code}: Собери золотые кейсы (${3 - leftPickups} / 3)`;
        sm.subText = 'Прорвись к 88-метровому сухогрузу у причала «Форт-Вера» и забери 3 кейса!';
        if (leftPickups === 0) {
          sm.stage = 1;
          sm.objectiveText = `⚓ ${sm.def.code}: Вывези добычу в Порт Сан-Ласаро`;
          sm.subText = 'Возвращайся по южному мосту на точку сдачи в Порту Сан-Ласаро!';
          this.hud.showToast('⚓ Все 3 кейса собраны! Вези груз к Порту Сан-Ласаро!', '#06b6d4');
        }
      } else {
        if (Math.hypot(this.player.x - LANDMARKS.docksEntry.x, this.player.z - LANDMARKS.docksEntry.z) < 13) {
          this.completePostStoryMission();
        }
      }
    } else if (id === 'stunt_tour') {
      const pv = this.player.vehicle;
      if (pv && pv.justLandedAirTime > 0.32) {
        for (const st of sm.stuntTargets) {
          if (st.done) continue;
          if (Math.hypot(this.player.x - st.x, this.player.z - st.z) < 42) {
            st.done = true;
            this.audio.playCheckpoint();
            const doneCount = sm.stuntTargets.filter((t) => t.done).length;
            this.hud.showToast(`🚀 ЗАСЧИТАН ПРЫЖОК (${doneCount}/4): ${st.label}!`, '#c084fc');
            if (doneCount >= sm.stuntTargets.length) {
              this.completePostStoryMission();
              return;
            }
          }
        }
      }
      const doneCount = sm.stuntTargets.filter((t) => t.done).length;
      const nextSt = sm.stuntTargets.find((t) => !t.done);
      sm.objectiveText = `🚀 ${sm.def.code}: Король трамплинов (${doneCount} / 4)`;
      sm.subText = nextSt ? `Ближайшая цель: ${nextSt.label} (прыгни на авто!)` : 'Завершено!';
    } else if (id === 'squad_heist_casino') {
      const aliveEnemies = sm.enemies.filter((e) => e.alive).length;
      const leftPickups = sm.pickups.filter((p) => !p.collected).length;
      if (sm.stage === 0) {
        sm.objectiveText = `💎 ${sm.def.code}: С 3 друзьями — Враги: ${aliveEnemies} • Кейсы: ${3 - leftPickups}/3`;
        sm.subText =
          aliveEnemies > 0
            ? 'Устраните охрану картеля с Вики, Дэнни и Димой и заберите 3 кейса!'
            : 'Соберите оставшиеся золотые кейсы!';
        if (aliveEnemies === 0 && leftPickups === 0) {
          sm.stage = 1;
          sm.objectiveText = `💎 ${sm.def.code}: Уйдите с друзьями в Гараж Димы!`;
          sm.subText = 'Садитесь в фиолетовый суперкар — друзья едут с тобой! Гони в Гараж!';
          this.audio.playCheckpoint();
          this.hud.showToast('💎 Все 3 кейса взяты! Мчимся с командой в Гараж Димы!', '#a855f7');
          this.audio.speakDialogue('Красота! Все кейсы у нас, уходим в гараж к Диме!', 'danny');
        }
      } else {
        if (Math.hypot(this.player.x - LANDMARKS.garageSpawn.x, this.player.z - LANDMARKS.garageSpawn.z) < 14) {
          this.completePostStoryMission();
        }
      }
    } else if (id === 'squad_starfish_siege') {
      const aliveEnemies = sm.enemies.filter((e) => e.alive).length;
      sm.objectiveText = `🛡️ ${sm.def.code}: Оборона Острова Звёзд — Волна ${sm.wave}/3 (Врагов: ${aliveEnemies})`;
      sm.subText = 'Елена, Вики и Дэнни держат строй рядом! Уничтожьте всех нападающих!';
      if (aliveEnemies === 0) {
        if (sm.wave === 1) {
          sm.wave = 2;
          this.audio.playCheckpoint();
          this.hud.showToast('🔥 ВОЛНА 2 / 3! Подкрепление «Эклипса» прорывается к вилле!', '#f97316');
          this.audio.speakDialogue('Вторая волна на подходе! Перезаряжаемся, ребята!', 'viki');
          for (const [gx, gz] of [
            [518, 420],
            [520, 444],
            [562, 420],
            [560, 444],
            [540, 408],
            [536, 452],
          ]) {
            const safe = this.world.resolveCircleCollision(gx, gz, 0.6);
            if (!this.world.isInWater(safe.x, safe.z)) {
              sm.enemies.push(this.spawnActor('syndicate', safe.x, safe.z, 'rifle', 92, 'side_mission'));
            }
          }
        } else if (sm.wave === 2) {
          sm.wave = 3;
          this.audio.playCheckpoint();
          this.hud.showToast('💀 ФИНАЛЬНАЯ ВОЛНА 3 / 3! Капитан наёмников «Эклипса» идёт в атаку!', '#ef4444');
          this.audio.speakDialogue('Сам капитан наёмников вышел! Завалим его всей командой!', 'danny');
          const bossPos = this.world.resolveCircleCollision(538, 410, 0.7);
          sm.enemies.push(this.spawnActor('boss', bossPos.x, bossPos.z, 'rifle', 340, 'side_mission'));
          for (const [gx, gz] of [
            [526, 416],
            [552, 416],
            [526, 442],
            [552, 442],
          ]) {
            const safe = this.world.resolveCircleCollision(gx, gz, 0.6);
            if (!this.world.isInWater(safe.x, safe.z)) {
              sm.enemies.push(this.spawnActor('syndicate', safe.x, safe.z, 'rifle', 96, 'side_mission'));
            }
          }
        } else {
          this.completePostStoryMission();
        }
      }
    } else if (id === 'squad_convoy_intercept') {
      const aliveEnemies = sm.enemies.filter((e) => e.alive).length;
      const leftPickups = sm.pickups.filter((p) => !p.collected).length;
      if (sm.stage === 0) {
        sm.objectiveText = `🚛 ${sm.def.code}: С Димой и Дэнни — Охрана: ${aliveEnemies} • Слитки: ${3 - leftPickups}/3`;
        sm.subText =
          leftPickups > 0
            ? 'Уничтожьте охрану бронеколонны у SVX и заберите 3 золотых слитка!'
            : 'Добивайте оставшуюся охрану!';
        if (leftPickups === 0 && aliveEnemies <= 1) {
          sm.stage = 1;
          sm.objectiveText = `🚛 ${sm.def.code}: Везите золото с друзьями в Гараж Димы!`;
          sm.subText = 'Возвращайтесь в Гараж Димы (Морро-Сол) — Дима и Дэнни едут с тобой!';
          this.audio.playCheckpoint();
          this.hud.showToast('🥇 Всё золото конвоя захвачено! Возвращаемся в Гараж Димы!', '#fbbf24');
          this.audio.speakDialogue('Блестяще сработано! Гоним золото в мой гараж!', 'dima');
        }
      } else {
        if (Math.hypot(this.player.x - LANDMARKS.garageSpawn.x, this.player.z - LANDMARKS.garageSpawn.z) < 14) {
          this.completePostStoryMission();
        }
      }
    } else if (id === 'squad_grand_finale') {
      if (sm.stage === 0) {
        const cp = sm.checkpoints[sm.cpIdx];
        if (cp && Math.hypot(this.player.x - cp.x, this.player.z - cp.z) < 15) {
          this.audio.playCheckpoint();
          sm.cpIdx++;
          if (sm.cpIdx >= sm.checkpoints.length) {
            sm.stage = 1;
            // Final epic 5 vs 9 battle at Serra Alta Observatory!
            const bossPt = this.world.resolveCircleCollision(-94, -365, 0.7);
            sm.enemies.push(this.spawnActor('boss', bossPt.x, bossPt.z, 'rifle', 420, 'side_mission'));
            for (const [gx, gz] of [
              [-108, -356],
              [-80, -356],
              [-112, -368],
              [-76, -368],
              [-100, -374],
              [-86, -374],
              [-104, -348],
              [-82, -348],
            ]) {
              const s = this.world.resolveCircleCollision(gx, gz, 0.6);
              if (!this.world.isInWater(s.x, s.z)) {
                sm.enemies.push(this.spawnActor('syndicate', s.x, s.z, 'rifle', 95, 'side_mission'));
              }
            }
            this.hud.showToast('👑 ФИНАЛЬНАЯ БИТВА У ОБСЕРВАТОРИИ! Вся пятёрка против отряда наёмников!', '#facc15');
            this.audio.speakDialogue('Выходим, команда! Пятеро против всех — покажем им мощь Санта-Веры!', 'mateo');
          } else {
            const nextCp = sm.checkpoints[sm.cpIdx];
            sm.objectiveText = `👑 ${sm.def.code}: Кортеж легенд (${sm.cpIdx} / ${sm.checkpoints.length})`;
            sm.subText = `Дальше с друзьями к точке: ${nextCp.label}`;
            this.hud.showToast(`✓ Пройдено: ${cp.label}!`, '#facc15');
          }
        }
      } else {
        const aliveEnemies = sm.enemies.filter((e) => e.alive).length;
        sm.objectiveText = `👑 ${sm.def.code}: Битва легенд (4 друга рядом!) • Врагов: ${aliveEnemies}`;
        sm.subText = 'Вики, Дэнни, Дима и Елена ведут огонь плечом к плечу! Добейте последнего босса наёмников!';
        if (aliveEnemies === 0) {
          this.completePostStoryMission();
        }
      }
    }
  }

  // ==========================================
  // LIVE TAXI FARE MINI-GAME (HORN [H] OR PHONE)
  // ==========================================

  private startTaxiJobFromPhone(): void {
    this.forceExitInteriorImmediate();
    this.sittingBench = null;
    this.missions.abortMission(this.createMissionHost());
    this.stopSideActivities();
    this.audio.unlock();
    this.setMode('playing');

    if (!this.player.vehicle || !this.player.vehicle.isTaxi) {
      const tx = this.player.x + Math.sin(this.player.yaw) * 4.2;
      const tz = this.player.z + Math.cos(this.player.yaw) * 4.2;
      const taxi = this.spawnVehicle('sedan', tx, tz, this.player.yaw, 'parked', 0xfacc15, true);
      this.player.enterVehicle(taxi);
      this.camYaw = taxi.yaw;
    }
    this.startNextTaxiFare(0);
  }

  private startNextTaxiFare(streak: number): void {
    const candidates = TAXI_DESTINATIONS.filter(
      (d) => Math.hypot(d.x - this.player.x, d.z - this.player.z) > 130
    );
    const pool = candidates.length > 0 ? candidates : TAXI_DESTINATIONS;
    const dest = pool[Math.floor(Math.random() * pool.length)];
    const dist = Math.hypot(dest.x - this.player.x, dest.z - this.player.z);
    const timeLimit = Math.max(40, Math.min(110, Math.round(dist / 7.5 + 22)));
    const fare = Math.round(350 + dist * 1.15 + streak * 120);

    this.taxiJob = {
      destName: dest.name,
      destX: dest.x,
      destZ: dest.z,
      timer: timeLimit,
      maxTimer: timeLimit,
      fare,
      streak,
    };
    this.audio.playPickup();
    this.hud.showToast(`🚕 Пассажир сел! Маршрут: «${dest.name}» (${timeLimit}с • $${fare})`, '#facc15');
    this.queueDialogue([
      {
        speaker: 'danny',
        speakerName: 'Пассажир такси',
        role: 'Заказ #0' + (streak + 1),
        text: `Шеф, вези быстрее в «${dest.name}»! Если успеем вовремя — оставлю щедрые чаевые!`,
        duration: 3.6,
      },
    ]);
  }

  private updateTaxiJob(dt: number): void {
    if (!this.taxiJob) return;
    if (!this.player.vehicle || !this.player.vehicle.isTaxi) {
      this.taxiJob = null;
      this.hud.showToast('🚕 Смена такси завершена (вы вышли из машины)', '#94a3b8');
      return;
    }

    this.taxiJob.timer -= dt;
    if (this.taxiJob.timer <= 0) {
      this.taxiJob = null;
      this.hud.showToast('🚕 Пассажир недоволен опозданием и вышел из такси!', '#ef4444');
      return;
    }

    const d = Math.hypot(this.player.x - this.taxiJob.destX, this.player.z - this.taxiJob.destZ);
    if (d < 12.0 && Math.abs(this.player.vehicle.speed) < 16) {
      const speedBonus = this.taxiJob.timer > this.taxiJob.maxTimer * 0.4 ? Math.round(this.taxiJob.fare * 0.35) : 0;
      const total = this.taxiJob.fare + speedBonus;
      const nextStreak = this.taxiJob.streak + 1;
      this.cash += total;
      this.audio.playMissionComplete();
      this.hud.showToast(
        `🚕 Пассажир доставлен! +$${total.toLocaleString('en-US')}${speedBonus > 0 ? ` (чаевые +$${speedBonus})` : ''} • Серия: ${nextStreak}`,
        '#4ade80'
      );
      this.saveProgress();
      this.startNextTaxiFare(nextStreak);
    }
  }

  // ==========================================
  // INTERACTIVE STREET PROPS, NPC DIALOGUE & 12 GOLDEN BRIEFCASES
  // ==========================================

  private getNearbyStreetInteractable(): StreetInteractableDef | null {
    if (this.interiors.isInside()) return null;
    let best: StreetInteractableDef | null = null;
    let bestD = Infinity;
    for (const item of STREET_INTERACTABLES) {
      // Gas pump is usable from inside a car or on foot; other props require being on foot!
      if (!item.allowInVehicle && this.player.vehicle) continue;
      const maxR = item.radius;
      const d = Math.hypot(this.player.x - item.x, this.player.z - item.z);
      if (d < maxR && d < bestD) {
        bestD = d;
        best = item;
      }
    }
    return best;
  }

  private getStreetInteractablePrompt(item: StreetInteractableDef): string {
    switch (item.kind) {
      case 'atm':
        return `Нажми [E] — 🏧 ${item.name} (Дивиденды / Обналичить)`;
      case 'vending':
        return `Нажми [E] — 🥤 ${item.name} ($25 → +35 HP)`;
      case 'gas_pump':
        return this.player.vehicle
          ? `Нажми [E] — ⛽ ${item.name} ($120 → Ремонт + 100% Нитро)`
          : `⛽ Подъедь на авто к «${item.name}» для заправки и ремонта`;
      case 'bench':
        return `Нажми [E] — 🪑 Присесть: ${item.name} (Панорама и отдых)`;
      case 'payphone':
        return `Нажми [E] — ☎️ ${item.name} (Ответить на уличный звонок)`;
    }
  }

  private interactWithStreetObject(item: StreetInteractableDef): void {
    this.audio.unlock();

    if (item.kind === 'atm') {
      const cd = this.atmCooldowns.get(item.id) ?? 0;
      if (cd > 0) {
        this.hud.showToast(`🏧 ${item.name}: операция доступна через ${Math.ceil(cd)}с`, '#94a3b8');
        return;
      }
      this.atmCooldowns.set(item.id, 45);
      const bizBonus = this.ownedBusinesses.size * 180;
      const payout = 350 + Math.floor(Math.random() * 260) + bizBonus;
      this.cash += payout;
      this.audio.playPickup();
      this.particles.spawnBurst(item.x, 1.5, item.z, 0x38bdf8, 12, 5, 0.7, 4, 0.35);
      this.hud.showToast(
        `🏧 ${item.name}: сняты городские дивиденды +$${payout.toLocaleString('en-US')}!`,
        '#38bdf8'
      );
      this.saveProgress();
      return;
    }

    if (item.kind === 'vending') {
      if (this.player.hp >= this.player.maxHp) {
        this.hud.showToast('🥤 Здоровье уже на максимуме — холодная Vera-Cola подождёт!', '#f43f5e');
        return;
      }
      if (this.cash < 25) {
        this.hud.showToast('🥤 Для банки Vera-Cola нужно $25!', '#f59e0b');
        return;
      }
      this.cash -= 25;
      this.player.hp = Math.min(this.player.maxHp, this.player.hp + 35);
      this.audio.playPickup();
      this.particles.spawnBurst(this.player.x, 1.4, this.player.z, 0xf43f5e, 10, 4, 0.65, 3, 0.3);
      this.hud.showToast('🥤 Выпита ледяная «Vera-Cola» (-$25 • +35 HP)!', '#4ade80');
      return;
    }

    if (item.kind === 'gas_pump') {
      const pv = this.player.vehicle;
      if (!pv) {
        this.hud.showToast('⛽ Заезжай сюда на машине — заправим нитро и починим кузов за $120!', '#f59e0b');
        return;
      }
      if (this.cash < 120) {
        this.hud.showToast('⛽ Для полной заправки и ТО нужно $120!', '#f59e0b');
        return;
      }
      this.cash -= 120;
      pv.hp = pv.maxHp;
      pv.nitro = 100;
      pv.empDisabledTimer = 0;
      this.audio.playPayNSpray();
      this.particles.spawnBurst(pv.x, 1.2, pv.z, 0xfbbf24, 16, 6, 0.85, 3, 0.45);
      this.hud.showToast('⛽ АЗС «Вера-Ойл»: Полный бак Нитро (100%) + ремонт авто (-$120)!', '#4ade80');
      return;
    }

    if (item.kind === 'bench') {
      this.sittingBench = item;
      this.sittingHealTimer = 0;
      this.player.x = item.x;
      this.player.z = item.z;
      this.player.yaw = item.yaw;
      this.camYaw = item.yaw;
      this.audio.playUiClick();
      this.hud.showToast(`🪑 ${item.name}: наслаждайся видом Санта-Веры (WASD или [E] чтобы встать)`, '#38bdf8');
      return;
    }

    if (item.kind === 'payphone') {
      this.audio.playPhoneRing();
      if (this.isPostStoryUnlocked() && !this.missions.activeMission && !this.activeSideMission) {
        const nextSide =
          POST_STORY_MISSIONS.find((s) => !this.completedSideMissions.has(s.id)) ??
          POST_STORY_MISSIONS[Math.floor(Math.random() * POST_STORY_MISSIONS.length)];
        this.startPostStoryMission(nextSide.id);
      } else {
        const bonus = 300 + Math.floor(Math.random() * 350);
        this.cash += bonus;
        this.queueDialogue([
          {
            speaker: 'elena',
            speakerName: 'Аноним по таксофону',
            role: 'Уличная наводка',
            text: `«Санта-Вера помнит своих героев. Перевёл тебе $${bonus} на счёт — ищи золотые кейсы по всем 17 районам!»`,
            duration: 4.5,
            isPhone: true,
          },
        ]);
        this.hud.showToast(`☎️ Звонок по таксофону: анонимная наводка +$${bonus}!`, '#ef4444');
      }
    }
  }

  private standUpFromBench(): void {
    if (!this.sittingBench) return;
    const b = this.sittingBench;
    this.player.x = b.x + Math.sin(b.yaw) * 1.45;
    this.player.z = b.z + Math.cos(b.yaw) * 1.45;
    this.sittingBench = null;
    this.audio.playUiClick();
  }

  private getNearbyTalkableNpc(): Actor | null {
    if (this.interiors.isInside() || this.player.vehicle) return null;
    let best: Actor | null = null;
    let bestD = 3.2;
    for (const a of this.actors) {
      if (!a.alive || a.role !== 'civilian' || a.panicTimer > 0) continue;
      const d = Math.hypot(a.x - this.player.x, a.z - this.player.z);
      if (d < bestD) {
        bestD = d;
        best = a;
      }
    }
    return best;
  }

  private talkToCivilian(npc: Actor): void {
    if (this.npcTalkCooldown > 0) return;
    this.npcTalkCooldown = 2.0;
    npc.yaw = Math.atan2(this.player.x - npc.x, this.player.z - npc.z);
    npc.rig.root.rotation.y = npc.yaw;
    this.activeTalkingNpc = { actor: npc, timer: 2.8 };
    this.audio.playUiClick();

    const district = getDistrictAt(this.player.x, this.player.z);
    const rolePool = NPC_STREET_LINES[npc.appearance] ?? NPC_STREET_LINES.civilian;
    const allLines = Object.values(NPC_STREET_LINES).flat();
    let line =
      (Math.random() < 0.72 && rolePool?.length
        ? rolePool[Math.floor(Math.random() * rolePool.length)]
        : allLines[Math.floor(Math.random() * allLines.length)]) ?? 'Хороший день в Санта-Вере!';
    if (this.missions.completedMissions.size >= MISSIONS.length && Math.random() < 0.4) {
      const heroLines = [
        'Эй, это же вы поставили точку в деле Красса! Весь город говорит о вас!',
        'На Острове Звёзд открыли ваш роскошный особняк «Старфиш-Пэлас» — настоящая легенда!',
        'В Северной Ривьере открылся Мега-Молл «Вайс-Пойнт Плаза» и отель «Оушен-Вью»!',
        `По всем 25 районам спрятано ${HIDDEN_BRIEFCASES.length} золотых кейсов — за каждый платят по $1,500!`,
      ];
      line = heroLines[Math.floor(Math.random() * heroLines.length)];
    }

    const femaleRoll = npc.id % 2 === 0;
    const npcVoiceKey = AudioSystem.pickVoiceForAppearance(npc.appearance, femaleRoll, npc.id);

    this.queueDialogue([
      {
        speaker: femaleRoll ? 'elena' : 'dima',
        speakerName: `Житель (${district.name})`,
        role: 'Разговор на улице',
        text: `«${line}»`,
        duration: 4.4,
        voiceKey: npcVoiceKey,
        voiceSeed: npc.id,
      },
    ]);
  }

  private updateSittingAndNpcTalk(dt: number): void {
    // Tick ATM cooldowns & NPC talk cooldown
    for (const [k, v] of this.atmCooldowns) {
      if (v - dt <= 0) this.atmCooldowns.delete(k);
      else this.atmCooldowns.set(k, v - dt);
    }
    this.npcTalkCooldown = Math.max(0, this.npcTalkCooldown - dt);

    // Talking NPC friendly gesture wave!
    if (this.activeTalkingNpc) {
      this.activeTalkingNpc.timer -= dt;
      const npc = this.activeTalkingNpc.actor;
      if (npc.alive) {
        npc.yaw = Math.atan2(this.player.x - npc.x, this.player.z - npc.z);
        npc.rig.root.rotation.y = npc.yaw;
        npc.rig.rightArm.rotation.x = -1.6 + Math.sin(this.elapsed * 9) * 0.35;
        npc.rig.rightArm.rotation.z = -0.35;
      }
      if (this.activeTalkingNpc.timer <= 0 || !npc.alive) {
        this.activeTalkingNpc = null;
      }
    }

    // Scenic Bench sitting: passive heal + stand up on WASD movement!
    if (this.sittingBench) {
      const moving =
        this.keys.has('KeyW') ||
        this.keys.has('KeyS') ||
        this.keys.has('KeyA') ||
        this.keys.has('KeyD') ||
        this.keys.has('Space');
      if (moving) {
        this.standUpFromBench();
        return;
      }
      this.player.x = this.sittingBench.x;
      this.player.z = this.sittingBench.z;
      this.player.yaw = this.sittingBench.yaw;
      const benchGroundY = this.world.getGroundHeight(this.player.x, this.player.z);
      this.player.y = benchGroundY;
      this.player.rootGroup.position.set(this.player.x, benchGroundY + 0.25, this.player.z);
      this.player.rootGroup.rotation.y = this.player.yaw;
      this.player.rig.animate(dt, 0, false, 0, 'bench_sit');

      this.sittingHealTimer += dt;
      if (this.sittingHealTimer >= 1.2 && this.player.hp < this.player.maxHp) {
        this.sittingHealTimer = 0;
        this.player.hp = Math.min(this.player.maxHp, this.player.hp + 5);
      }
    }
  }

  private syncBriefcaseVisibility(): void {
    for (const bc of HIDDEN_BRIEFCASES) {
      const mesh = this.world.briefcaseMeshes.get(bc.id);
      if (mesh) mesh.visible = !this.collectedBriefcases.has(bc.id);
    }
  }

  private updateBriefcaseCollectibles(): void {
    for (const bc of HIDDEN_BRIEFCASES) {
      if (this.collectedBriefcases.has(bc.id)) continue;
      if (Math.hypot(this.player.x - bc.x, this.player.z - bc.z) < 2.9 && this.player.y < 3.5) {
        this.collectedBriefcases.add(bc.id);
        const mesh = this.world.briefcaseMeshes.get(bc.id);
        if (mesh) mesh.visible = false;
        this.cash += bc.reward;
        this.audio.playMissionComplete();
        this.particles.spawnBurst(bc.x, 1.2, bc.z, 0xfbbf24, 18, 7, 1.0, 5, 0.55);

        const found = this.collectedBriefcases.size;
        if (found >= HIDDEN_BRIEFCASES.length) {
          this.cash += 15000;
          this.hud.showToast(
            `💼 ВСЕ ${HIDDEN_BRIEFCASES.length} ЗОЛОТЫХ КЕЙСОВ НАЙДЕНЫ! Клад Санта-Веры: +$15,000!`,
            '#fbbf24'
          );
        } else {
          this.hud.showToast(
            `💼 Найден Золотой кейс (${found}/${HIDDEN_BRIEFCASES.length}): «${bc.district}» +$${bc.reward.toLocaleString('en-US')}!`,
            '#fbbf24'
          );
        }
        this.checkAndUnlockAchievements();
        this.saveProgress();
      }
    }
  }

  private toggleVehicleLights(): void {
    const v = this.player.vehicle;
    if (!v) return;
    const fogBoost =
      this.world.weather === 'fog'
        ? 0.9
        : this.world.weather === 'storm'
        ? 0.85
        : this.world.weather === 'rain'
        ? 0.55
        : 0;
    const currentEffective: 'off' | 'low' | 'high' =
      this.customHeadlightsMode !== 'auto'
        ? this.customHeadlightsMode
        : this.world.nightFactor > 0.22 || fogBoost > 0.25
        ? 'low'
        : 'off';

    // Cycle: Off -> Low Beam -> High Beam -> Off
    if (currentEffective === 'off') {
      this.customHeadlightsMode = 'low';
      this.hud.showToast('💡 Ближний свет и подсветка ВКЛ [L]', '#fde047');
    } else if (currentEffective === 'low') {
      this.customHeadlightsMode = 'high';
      this.hud.showToast('🔦 Дальний свет ВКЛ [L]', '#7dd3fc');
    } else {
      this.customHeadlightsMode = 'off';
      this.hud.showToast('🌑 Фары и подсветка ВЫКЛ [L]', '#94a3b8');
    }
    this.audio.playUiClick();
  }

  private cycleCameraView(): void {
    this.cameraViewMode = ((this.cameraViewMode + 1) % 3) as 0 | 1 | 2;
    const labels = ['🎥 Камера: Классическая', '🎥 Камера: Ближний экшн', '🎥 Камера: Широкая панорама'];
    this.audio.playUiClick();
    this.hud.showToast(labels[this.cameraViewMode], '#38bdf8');
  }

  // ==========================================
  // ENTITY SPAWNING & CLEANUP
  // ==========================================

  private syncPlayerGround(dt?: number): void {
    const targetY = this.interiors.isInside()
      ? 0
      : this.world.getGroundHeight(this.player.x, this.player.z);
    if (dt === undefined || Math.abs(targetY - this.player.y) > 0.65 || targetY >= this.player.y) {
      this.player.y = targetY;
    } else {
      this.player.y = Math.max(targetY, this.player.y - dt * 5.5);
    }
    this.player.rootGroup.position.set(this.player.x, this.player.y, this.player.z);
  }

  private spawnVehicle(
    type: VehicleType,
    x: number,
    z: number,
    yaw: number,
    role: VehicleRole,
    color?: number,
    isTaxi = false
  ): Vehicle {
    const v = new Vehicle(this.nextEntityId++, type, x, z, yaw, role, color, isTaxi);
    v.snapToGround(this.world);
    this.vehicles.push(v);
    this.scene.add(v.rig.root);
    return v;
  }

  private spawnActor(
    role: Actor['role'],
    x: number,
    z: number,
    weapon: WeaponId,
    hp?: number,
    missionTag?: string,
    activityOverride?: CivilianActivity,
    appearanceOverride?: CharacterAppearance
  ): Actor {
    const a = new Actor(
      this.nextEntityId++,
      role,
      x,
      z,
      this.nextEntityId * 17,
      weapon,
      hp,
      missionTag,
      activityOverride,
      appearanceOverride
    );
    a.applyDifficulty(this.getDifficultyConfig());
    a.syncGround(this.world);
    this.actors.push(a);
    this.scene.add(a.rig.root);
    return a;
  }

  private spawnPickup(kind: PickupKind, x: number, z: number, value: number, missionTag?: string): WorldPickup {
    const p = new WorldPickup(this.nextEntityId++, kind, x, z, value, missionTag);
    p.baseY = this.world.getGroundHeight(x, z);
    p.mesh.position.y = p.baseY + 0.9;
    this.pickups.push(p);
    this.scene.add(p.mesh);
    return p;
  }

  private spawnExplosive(x: number, z: number, kind: 'barrel' | 'cargo_depot', missionTag?: string): ExplosiveProp {
    const e = new ExplosiveProp(this.nextEntityId++, x, z, kind, missionTag);
    e.mesh.position.y = this.world.getGroundHeight(x, z);
    this.explosives.push(e);
    this.scene.add(e.mesh);
    return e;
  }

  private clearMissionEntities(): void {
    for (let i = this.actors.length - 1; i >= 0; i--) {
      if (this.actors[i].missionTag) {
        this.scene.remove(this.actors[i].rig.root);
        this.actors.splice(i, 1);
      }
    }
    for (let i = this.pickups.length - 1; i >= 0; i--) {
      if (this.pickups[i].missionTag) {
        this.scene.remove(this.pickups[i].mesh);
        this.pickups.splice(i, 1);
      }
    }
    for (let i = this.explosives.length - 1; i >= 0; i--) {
      if (this.explosives[i].missionTag) {
        this.scene.remove(this.explosives[i].mesh);
        this.explosives.splice(i, 1);
      }
    }
    for (let i = this.vehicles.length - 1; i >= 0; i--) {
      const v = this.vehicles[i];
      if (
        v !== this.player.vehicle &&
        (v.role === 'mission_target' || v.role === 'syndicate_chase' || v.role === 'boss')
      ) {
        this.scene.remove(v.rig.root);
        this.vehicles.splice(i, 1);
      }
    }
  }

  // ==========================================
  // INPUT HANDLING
  // ==========================================

  private bindInputs(): void {
    window.addEventListener('resize', () => {
      this.camera.aspect = window.innerWidth / window.innerHeight;
      this.camera.updateProjectionMatrix();
      this.applyEffectivePixelRatio();
    });

    window.addEventListener('keydown', (e) => {
      const code = e.code;
      const tag = (e.target as HTMLElement | null)?.tagName;
      const typingInInput = tag === 'INPUT' || tag === 'TEXTAREA';
      if (
        !typingInInput &&
        (code === 'ArrowUp' || code === 'ArrowDown' || code === 'ArrowLeft' || code === 'ArrowRight' || code === 'Space')
      ) {
        e.preventDefault();
      }

      // Cutscene skip / advance controls
      if (this.mode === 'cutscene') {
        if (code === 'Space') {
          e.preventDefault();
          this.audio.stopVoice();
          this.cutscenes.advanceShot(this.world);
        } else if (code === 'Enter' || code === 'Escape') {
          e.preventDefault();
          this.audio.stopVoice();
          this.cutscenes.skip();
        }
        return;
      }

      if (this.hud.isAchievementsOpen()) {
        if (code === 'Escape' || code === 'KeyJ') {
          e.preventDefault();
          this.closeAchievementsPanel();
        }
        return;
      }

      if (this.hud.isStoryBookOpen()) {
        if (code === 'Escape' || code === 'KeyB') {
          e.preventDefault();
          this.closeStoryBookReader();
        }
        return;
      }

      if (this.mode === 'interior') {
        if (code === 'Escape' || code === 'KeyE' || code === 'KeyG') {
          e.preventDefault();
          this.audio.playUiClick();
          this.setMode('playing');
        }
        return;
      }

      if (code === 'Tab' || code === 'KeyP') {
        e.preventDefault();
        if (this.mode === 'playing') {
          this.setMode('phone');
          this.audio.playUiClick();
        } else if (this.mode === 'phone') {
          this.setMode('playing');
          this.audio.playUiClick();
        }
        return;
      }

      if (code === 'Escape') {
        if (this.hud.isChatInputOpen()) {
          e.preventDefault();
          this.hud.closeChatInput();
          return;
        }
        if (this.hud.isMultiplayerOpen()) {
          e.preventDefault();
          this.closeMultiplayerPanel();
          return;
        }
        if (this.hud.isSettingsOpen()) {
          e.preventDefault();
          this.closeSettingsPanel();
          return;
        }
        if (this.activeGymWorkout) {
          e.preventDefault();
          this.stopGymWorkout();
          return;
        }
        if (this.mode === 'phone') this.setMode('playing');
        else if (this.mode === 'playing') this.setMode('paused');
        else if (this.mode === 'paused') this.setMode('playing');
        return;
      }

      if (this.hud.isChatInputOpen()) return;

      if (code === 'KeyM' && (this.mode === 'playing' || this.mode === 'paused' || this.mode === 'menu' || this.mode === 'phone')) {
        if (!this.hud.isSettingsOpen()) {
          e.preventDefault();
          if (this.hud.isMultiplayerOpen()) {
            this.closeMultiplayerPanel();
          } else {
            this.openMultiplayerPanel();
          }
          return;
        }
      }

      if (code === 'KeyO' && (this.mode === 'playing' || this.mode === 'paused' || this.mode === 'menu' || this.mode === 'phone')) {
        if (!this.hud.isMultiplayerOpen()) {
          e.preventDefault();
          if (this.hud.isSettingsOpen()) {
            this.closeSettingsPanel();
          } else {
            this.openSettingsPanel();
          }
          return;
        }
      }

      if (code === 'KeyJ' && (this.mode === 'playing' || this.mode === 'paused' || this.mode === 'menu' || this.mode === 'phone')) {
        if (!this.hud.isMultiplayerOpen() && !this.hud.isSettingsOpen()) {
          e.preventDefault();
          if (this.hud.isAchievementsOpen()) {
            this.closeAchievementsPanel();
          } else {
            this.openAchievementsPanel();
          }
          return;
        }
      }

      if (this.hud.isSettingsOpen() || this.hud.isMultiplayerOpen()) return;

      if (code === 'KeyY' && this.mode === 'playing') {
        if (this.mp.isConnected()) {
          e.preventDefault();
          this.keys.clear();
          this.exitPointerLock();
          this.hud.openChatInput();
        } else {
          e.preventDefault();
          this.openMultiplayerPanel();
        }
        return;
      }

      if (this.mode !== 'playing') return;
      this.audio.unlock();

      // Active Interactive Gym Equipment Controls!
      if (this.activeGymWorkout) {
        if (code === 'Space' || (code === 'KeyW' && this.activeGymWorkout.exercise === 'treadmill')) {
          e.preventDefault();
          if (!e.repeat) this.pumpGymWorkout();
          this.keys.add(code);
          return;
        }
        if (code === 'KeyQ') {
          e.preventDefault();
          this.cycleGymWeight();
          return;
        }
        if (code === 'KeyF' || code === 'KeyE' || code === 'Backspace') {
          e.preventDefault();
          this.stopGymWorkout();
          return;
        }
        return;
      }

      // Train boarding / exiting with [E]
      if (code === 'KeyE' && !this.player.vehicle) {
        if (this.isRidingTrain) {
          this.isRidingTrain = false;
          const info = this.world.getTrainRideInfo(this.player.x, this.player.z);
          this.player.y = this.world.getGroundHeight(this.player.x, this.player.z);
          this.hud.showToast(
            info.stationName
              ? `🚆 Вы вышли на станции «${info.stationName}»`
              : '🚆 Вы сошли с поезда!'
          );
          e.preventDefault();
          return;
        }
        const trainInfo = this.world.getTrainRideInfo(this.player.x, this.player.z);
        if (trainInfo.nearTrain) {
          this.isRidingTrain = true;
          this.hud.showToast(
            trainInfo.stationName
              ? `🚆 Вы сели в поезд (станция «${trainInfo.stationName}»). [E] — выйти`
              : '🚆 Вы сели в поезд! Нажмите [E], чтобы выйти.'
          );
          e.preventDefault();
          return;
        }
      }

      // Context-sensitive E / G for Buildings, Street Props (ATM/Vending/Gas/Bench/Payphone), NPCs & Interiors!
      if (code === 'KeyG' || code === 'KeyE') {
        if (this.interiors.isInside()) {
          const station = this.interiors.getNearestStation(this.player.x, this.player.z);
          if (station) {
            e.preventDefault();
            this.handleContextualInteract();
            return;
          }
        } else if (
          this.sittingBench ||
          this.getNearbyInteractiveBuilding() ||
          this.getNearbyStreetInteractable() ||
          this.getNearbyTalkableNpc()
        ) {
          e.preventDefault();
          this.handleContextualInteract();
          return;
        }
      }

      if (code === 'Backspace' && this.interiors.isInside()) {
        e.preventDefault();
        this.exitBuildingRoom();
        return;
      }

      this.keys.add(code);

      if (code === 'KeyF' && !this.interiors.isInside()) {
        this.sittingBench = null;
        this.handleVehicleToggle();
      } else if (code === 'Space' && !this.player.vehicle && !this.mpPassenger && !this.carjackState && this.player.alive) {
        e.preventDefault();
        if (this.sittingBench) this.standUpFromBench();
        else this.triggerOnFootJumpOrRoll(false);
      } else if (code === 'AltLeft' && !this.player.vehicle && !this.mpPassenger && !this.carjackState && this.player.alive) {
        e.preventDefault();
        if (!this.sittingBench) this.triggerOnFootJumpOrRoll(true);
      } else if (code === 'KeyH' && this.player.vehicle) {
        this.handleCarHorn();
      } else if (code === 'KeyL' && this.player.vehicle) {
        this.toggleVehicleLights();
      } else if (code === 'KeyC') {
        if (!this.player.vehicle?.spec.canFly) {
          this.cycleCameraView();
        }
      } else if (code === 'KeyT') {
        this.cycleProtagonist();
      } else if (code === 'KeyG') {
        this.toggleFreeRoamSquad();
      } else if (code === 'KeyX' && !this.player.vehicle?.spec.canFly && !this.player.vehicle?.spec.isAquatic) {
        this.toggleMask();
      } else if (code === 'KeyK') {
        this.changeOutfitFromTrunk();
      } else if (code === 'KeyZ') {
        this.dropHotWeapon();
      } else if (code === 'KeyV') {
        this.activateSpecialAbility();
      } else if (code === 'KeyB') {
        if (this.player.vehicle?.role === 'police' || this.vigilanteActive) {
          this.togglePolicePatrol();
        } else if (this.hasStoryBook) {
          this.openStoryBookReader();
        } else {
          this.hud.showToast('📖 Зайди в Ночной клуб «Мираж» (или «Тропикана») и возьми у бармена книгу с сюжетом!', '#fbbf24');
        }
      } else if (code === 'KeyR' && this.player.vehicle) {
        const st = this.audio.cycleRadio();
        this.hud.showToast(`♫ ${st.name} — ${st.genre}`, st.accent);
      } else if (code === 'KeyR' && !this.player.vehicle && !this.carjackState && this.player.alive) {
        this.triggerWeaponReload();
      } else if (code === 'KeyN') {
        this.updateSettings({ muted: !this.settings.muted }, true);
        this.hud.showToast(this.settings.muted ? '🔇 Звук выключен' : '🔊 Звук включён', '#94a3b8');
      } else if (code === 'Digit1') this.trySelectWeapon('fists');
      else if (code === 'Digit2') this.trySelectWeapon('pistol');
      else if (code === 'Digit3') this.trySelectWeapon('smg');
      else if (code === 'Digit4') this.trySelectWeapon('rifle');
      else if (code === 'Digit5') this.trySelectWeapon('grenade');
    });

    window.addEventListener('keyup', (e) => {
      this.keys.delete(e.code);
    });

    const canvas = this.renderer.domElement;
    canvas.addEventListener('mousedown', (e) => {
      if (this.mode !== 'playing') return;
      this.audio.unlock();
      if (this.activeGymWorkout) {
        if (e.button === 0) {
          this.pumpGymWorkout();
        }
        return;
      }
      if (e.button === 0) {
        this.mouseDown = true;
        if (!this.isPointerLocked && !this.player.vehicle) {
          try {
            canvas.requestPointerLock?.();
          } catch {
            // fallback camera stays active
          }
        }
        if (!this.player.vehicle) {
          this.tryPlayerFire();
        }
      } else if (e.button === 2) {
        this.isDraggingCamera = true;
        this.lastMouseX = e.clientX;
        this.lastMouseY = e.clientY;
      }
    });

    window.addEventListener('mouseup', (e) => {
      if (e.button === 0) this.mouseDown = false;
      if (e.button === 2) this.isDraggingCamera = false;
    });

    canvas.addEventListener('contextmenu', (e) => e.preventDefault());

    window.addEventListener('mousemove', (e) => {
      if (this.mode !== 'playing' || this.hud.isSettingsOpen()) return;
      const sens = this.settings.mouseSensitivity / 100;
      const ySign = this.settings.invertY ? -1 : 1;
      if (this.isPointerLocked) {
        this.camYaw -= e.movementX * 0.0028 * sens;
        this.camPitch = THREE.MathUtils.clamp(this.camPitch + e.movementY * 0.0022 * sens * ySign, -0.15, 0.78);
      } else if (this.isDraggingCamera) {
        const dx = e.clientX - this.lastMouseX;
        const dy = e.clientY - this.lastMouseY;
        this.lastMouseX = e.clientX;
        this.lastMouseY = e.clientY;
        this.camYaw -= dx * 0.005 * sens;
        this.camPitch = THREE.MathUtils.clamp(this.camPitch + dy * 0.004 * sens * ySign, -0.1, 0.78);
      }
    });

    canvas.addEventListener('wheel', (e) => {
      if (this.mode !== 'playing' || this.player.vehicle) return;
      const unlocked = WEAPON_ORDER.filter((w) => this.player.unlockedWeapons.has(w));
      if (unlocked.length <= 1) return;
      const curIdx = unlocked.indexOf(this.player.weapon);
      const nextIdx = (curIdx + (e.deltaY > 0 ? 1 : -1) + unlocked.length) % unlocked.length;
      this.trySelectWeapon(unlocked[nextIdx]);
    });

    document.addEventListener('pointerlockchange', () => {
      this.isPointerLocked = document.pointerLockElement === canvas;
    });
  }

  private exitPointerLock(): void {
    if (document.pointerLockElement) {
      try {
        document.exitPointerLock();
      } catch {
        // ignore
      }
    }
    this.isPointerLocked = false;
  }

  private trySelectWeapon(id: WeaponId): void {
    if (this.player.selectWeapon(id)) {
      this.audio.playUiClick();
    }
  }

  private handleCarHorn(): void {
    this.audio.playCarHorn();
    const pv = this.player.vehicle;

    // Honking inside a Taxi toggles / picks up a live Taxi Fare job!
    if (pv?.isTaxi && !this.missions.activeMission && !this.activeSideMission) {
      if (this.taxiJob) {
        this.taxiJob = null;
        this.hud.showToast('🚕 Смена такси остановлена [H — снова на линию]', '#94a3b8');
      } else {
        this.stopSideActivities();
        this.startNextTaxiFare(0);
      }
      return;
    }

    const isShowCar = pv?.type === 'sports' || pv?.type === 'hovercar';
    this.mp.sendHorn(this.player.x, this.player.z, isShowCar);
    let reacted = 0;
    for (const a of this.actors) {
      if (!a.alive || a.role !== 'civilian') continue;
      const d = Math.hypot(a.x - this.player.x, a.z - this.player.z);
      if (d < 16) {
        if (isShowCar) {
          a.yaw = Math.atan2(this.player.x - a.x, this.player.z - a.z);
          a.rig.root.rotation.y = a.yaw;
          a.rig.rightArm.rotation.x = -2.2;
        } else {
          a.panicTimer = 3.2;
        }
        reacted++;
      }
    }
    if (reacted > 0) {
      this.hud.showToast(
        isShowCar
          ? '📯 Би-бип! Прохожие в восторге от вашей тачки!'
          : '📯 Би-бип! Прохожие уступают дорогу',
        isShowCar ? '#05d9e8' : '#fde047'
      );
    }
  }

  private handleVehicleToggle(): void {
    // 0. If riding as a multiplayer passenger -> hop out cleanly!
    if (this.mpPassenger) {
      this.exitPassengerSeat(false);
      return;
    }

    // Cancel in-progress carjacking if player presses F again
    if (this.carjackState) {
      this.carjackState.vehicle.closeDriverDoor();
      this.carjackState = null;
      return;
    }

    if (this.player.vehicle) {
      const v = this.player.vehicle;
      if (v.y > 2.5) {
        this.hud.showToast('Сначала снизься к земле [X], чтобы выйти из летающего авто!', '#fbbf24');
        return;
      }
      if (!v.waterlogged && this.world.isDeepWater(v.x, v.z)) {
        this.hud.showToast('🌊 Вы посреди океана! Подплывите ближе к берегу или пирсу, чтобы выйти!', '#38bdf8');
        return;
      }
      const fastBailout = !v.spec.isAquatic && Math.abs(v.speed) >= 11;
      v.hasNpcDriver = false;
      if (v.rig.motoRider) v.rig.motoRider.root.visible = false;
      this.player.exitVehicle(this.world, fastBailout);
      this.audio.playCarDoor(true);
      if (fastBailout) {
        this.audio.playDodgeRoll();
        this.particles.spawnSmoke(this.player.x, 0.35, this.player.z, 0xcbd5e1, 0.9, 0.45);
        this.screenShake = Math.max(this.screenShake, 0.22);
        this.hud.showToast('💨 Прыжок из машины на ходу!', '#f97316');
      }
      return;
    }

    // 1. MULTI-PASSENGER: Priority boarding into an online teammate's car!
    if (this.mp.isConnected()) {
      const nearFriendCar = this.mp.findNearbyRemoteDriverCar(this.player.x, this.player.z, 5.8);
      if (nearFriendCar) {
        this.mpPassenger = {
          driverId: nearFriendCar.driverId,
          driverName: nearFriendCar.driverName,
          seatIdx: nearFriendCar.seatIdx,
          leanTimer: 0,
        };
        this.player.dodgeRollTimer = 0;
        this.player.jumpTimer = 0;
        this.player.reloadTimer = 0;
        this.player.bailoutTimer = 0;
        // Auto-equip a firearm for drive-by window shooting if holding fists!
        if (this.player.weapon === 'fists') {
          if (this.player.unlockedWeapons.has('smg') && (this.player.ammo.smg ?? 0) > 0) {
            this.player.selectWeapon('smg');
          } else if (this.player.unlockedWeapons.has('rifle') && (this.player.ammo.rifle ?? 0) > 0) {
            this.player.selectWeapon('rifle');
          } else if (this.player.unlockedWeapons.has('pistol')) {
            this.player.selectWeapon('pistol');
          }
        }
        this.snapLocalPassengerToDriver();
        this.audio.playCarDoor(false);
        this.hud.showToast(
          `🚗 Вы сели пассажиром к ${nearFriendCar.driverName} (место #${nearFriendCar.seatIdx})! ЛКМ — стрельба из окна • [F] — выйти`,
          '#4ade80'
        );
        return;
      }

      // 2. GUEST MIRROR: Allow stealing/driving any Host-synced shared city vehicle!
      if (this.mp.isGuestMirrorMode()) {
        const syncedVeh = this.mp.findNearbySyncedVehicle(this.player.x, this.player.z, 5.6);
        if (syncedVeh) {
          this.mp.sendClaimVehicle(syncedVeh.id);
          const localCopy = this.spawnVehicle(
            syncedVeh.type,
            syncedVeh.x,
            syncedVeh.z,
            syncedVeh.yaw,
            'parked',
            syncedVeh.colorHex,
            syncedVeh.isTaxi
          );
          localCopy.y = syncedVeh.y;
          this.guestClaimedVehicleIds.add(localCopy.id);
          this.completeVehicleEntry(localCopy);
          if (syncedVeh.isPolice) {
            this.mp.sendCrime(2, syncedVeh.x, syncedVeh.z);
          }
          return;
        }
      }
    }

    let best: Vehicle | null = null;
    let bestD = 6.8;
    for (const v of this.vehicles) {
      if (v.destroyed || v.waterlogged || v.locked || !v.rig.root.visible) continue;
      const d = Math.hypot(v.x - this.player.x, v.z - this.player.z);
      const maxReach = v.spec.isAquatic ? 8.8 : bestD;
      if (d < maxReach && (best === null || d < bestD)) {
        bestD = d;
        best = v;
      }
    }
    if (!best) return;

    // Abort roll/jump/reload
    this.player.dodgeRollTimer = 0;
    this.player.jumpTimer = 0;
    this.player.reloadTimer = 0;
    this.player.bailoutTimer = 0;

    // Direct pier-boarding into aquatic subs/boats moored in water!
    if (best.spec.isAquatic) {
      this.completeVehicleEntry(best);
      this.audio.playCarDoor(false);
      return;
    }

    // Slow occupied car to a stop as the player grabs the door handle
    if (Math.abs(best.speed) < 16) {
      best.speed *= 0.25;
    }

    const occupied =
      best.hasNpcDriver || best.role === 'traffic' || best.role === 'vigilante_target' || best.role === 'police';
    this.carjackState = {
      vehicle: best,
      stage: 'approach',
      timer: 0,
      duration: 0.65,
      wasOccupied: occupied && !best.spec.isAquatic,
      driverEjected: false,
      climbStartX: this.player.x,
      climbStartZ: this.player.z,
    };
  }

  private completeVehicleEntry(v: Vehicle): void {
    this.player.enterVehicle(v);
    v.hasNpcDriver = false;
    if (v.rig.motoRider) v.rig.motoRider.root.visible = false;
    v.closeDriverDoor();
    this.camYaw = v.yaw;
    this.audio.playCarDoor(false);
    this.exitPointerLock();

    if (v.spec.canFly) {
      if (!this.foundSecretAerocar) {
        this.foundSecretAerocar = true;
        this.checkAndUnlockAchievements();
        this.saveProgress();
      }
      this.audio.playMissionComplete();
      this.hud.showToast(
        '🚀 СЕКРЕТНЫЙ АЭРОКАР «Вера-Аэро X-86»! [ПРОБЕЛ] — взлёт вверх • [C / X / Ctrl] — снижение • [Shift] — форсаж!',
        '#22d3ee'
      );
    } else if (v.type === 'police_boat') {
      this.hud.showToast('🚤 Патрульный катер «Шторм-ПД»! Перехватывайте цели на воде!', '#38bdf8');
    } else if (v.spec.isAquatic) {
      this.hud.showToast('🌊 Субмарина «Нептун-7»: X — Погружение, Пробел — Всплытие!', '#facc15');
    } else if (v.role === 'police') {
      this.flaggedVehicles.add(v);
      this.activeTrackerVehicle = v;
      this.vehicleTrackerTimer = 2.4;
      this.hud.showToast('🚨 Угон патрульной машины! Спутниковый маяк передаст сигнал через 2.4с! ([B] — Патруль)', '#38bdf8');
    } else if (v.role === 'traffic' || v.role === 'parked') {
      const wasTraffic = v.role === 'traffic';
      v.role = 'parked';
      // 1. Satellite GPS anti-theft tracker on luxury/sports/super/boss/hovercar vehicles!
      if (v.spec.hasTracker && !this.trackerReportedVehicles.has(v)) {
        this.activeTrackerVehicle = v;
        this.vehicleTrackerTimer = 5.0;
        this.hud.showToast(
          `📡 В «${v.spec.name}» установлен GPS-трекер! Сигнал об угоне уйдёт через 5.0с (перекрась в сервисе или смени авто)!`,
          '#f59e0b'
        );
      } else if (wasTraffic) {
        // Non-tracked vehicle: only reported if police, CCTV, or a witness actually sees the theft!
        this.addCrime(1, `Угон автомобиля «${v.spec.name}»!`, false, 'witness_or_cctv');
      }
    }
  }

  private updateCarjackSequence(dt: number): void {
    const cj = this.carjackState;
    if (!cj) return;
    const v = cj.vehicle;
    if (!this.player.alive || v.destroyed || this.player.vehicle) {
      v.closeDriverDoor();
      this.carjackState = null;
      return;
    }

    // Hold vehicle stationary during active door pull / hijack
    v.speed *= Math.pow(0.05, dt);
    const doorPos = v.getDriverDoorWorldPos(0.68);
    const distToDoor = Math.hypot(doorPos.x - this.player.x, doorPos.z - this.player.z);

    if (distToDoor > 9.5) {
      v.closeDriverDoor();
      this.carjackState = null;
      return;
    }

    cj.timer += dt;

    if (cj.stage === 'approach') {
      if (distToDoor > 0.42 && cj.timer < 0.72) {
        const moveSpd = 8.4;
        const dx = (doorPos.x - this.player.x) / distToDoor;
        const dz = (doorPos.z - this.player.z) / distToDoor;
        const step = Math.min(distToDoor, moveSpd * dt);
        this.player.x += dx * step;
        this.player.z += dz * step;
        this.player.yaw += normalizeAngle(Math.atan2(dx, dz) - this.player.yaw) * Math.min(1, dt * 16);
        this.syncPlayerGround(dt);
        this.player.rootGroup.rotation.y = this.player.yaw;
        this.player.rig.animate(dt, moveSpd, false, 0, 'idle');
      } else {
        this.player.x = doorPos.x;
        this.player.z = doorPos.z;
        this.player.yaw = doorPos.faceYaw;
        if (v.spec.isAquatic) {
          cj.stage = 'climb';
          cj.timer = 0;
          cj.duration = 0.28;
          cj.climbStartX = this.player.x;
          cj.climbStartZ = this.player.z;
        } else {
          cj.stage = 'open';
          cj.timer = 0;
          cj.duration = 0.24;
          v.openDriverDoor();
          this.audio.playCarDoor(true);
        }
      }
      return;
    }

    if (cj.stage === 'open') {
      this.player.x = doorPos.x;
      this.player.z = doorPos.z;
      this.player.yaw += normalizeAngle(doorPos.faceYaw - this.player.yaw) * Math.min(1, dt * 18);
      this.syncPlayerGround(dt);
      this.player.rootGroup.rotation.y = this.player.yaw;
      const prog = Math.min(1, cj.timer / cj.duration);
      this.player.rig.animate(dt, 0, false, 0, 'door_open', prog);

      if (cj.timer >= cj.duration) {
        if (cj.wasOccupied) {
          cj.stage = 'hijack';
          cj.timer = 0;
          cj.duration = 0.5;
        } else {
          cj.stage = 'climb';
          cj.timer = 0;
          cj.duration = 0.28;
          cj.climbStartX = this.player.x;
          cj.climbStartZ = this.player.z;
        }
      }
      return;
    }

    if (cj.stage === 'hijack') {
      this.player.x = doorPos.x;
      this.player.z = doorPos.z;
      this.player.yaw = doorPos.faceYaw;
      this.syncPlayerGround(dt);
      this.player.rootGroup.rotation.y = this.player.yaw;
      const prog = Math.min(1, cj.timer / cj.duration);
      this.player.rig.animate(dt, 0, false, 0, 'hijack', prog);

      // At 42% of the yank animation: throw the actual 3D NPC driver onto the asphalt!
      if (!cj.driverEjected && prog >= 0.42) {
        cj.driverEjected = true;
        v.hasNpcDriver = false;
        if (v.rig.motoRider) v.rig.motoRider.root.visible = false;
        const sideX = Math.cos(v.yaw);
        const sideZ = -Math.sin(v.yaw);
        const dropPos = this.world.resolveCircleCollision(
          doorPos.x + sideX * 0.55,
          doorPos.z + sideZ * 0.55,
          0.55
        );
        const isCop = v.role === 'police';
        const ejected = this.spawnActor(
          isCop ? 'police' : 'civilian',
          dropPos.x,
          dropPos.z,
          isCop ? 'pistol' : 'fists',
          isCop ? 60 : 45,
          undefined,
          'walk',
          isCop ? 'police' : undefined
        );
        ejected.yaw = Math.atan2(sideX, sideZ);
        ejected.triggerTumble(sideX * 7.6, sideZ * 7.6, 1.15);
        this.audio.playWeaponSound('fists', 0.9);
        this.particles.spawnSmoke(dropPos.x, 0.35, dropPos.z, 0xdbeafe, 0.85, 0.45);
        this.alertNearbyCivilians(v.x, v.z, 26);
        this.hud.showToast(
          isCop ? '💥 Вышвырнул копа из перехватчика!' : '🚗 Водитель выкинут из машины — угон!',
          isCop ? '#38bdf8' : '#fb923c'
        );
      }

      if (cj.timer >= cj.duration) {
        cj.stage = 'climb';
        cj.timer = 0;
        cj.duration = 0.28;
        cj.climbStartX = this.player.x;
        cj.climbStartZ = this.player.z;
      }
      return;
    }

    if (cj.stage === 'climb') {
      const prog = Math.min(1, cj.timer / cj.duration);
      const tx = THREE.MathUtils.lerp(cj.climbStartX, v.x, prog);
      const tz = THREE.MathUtils.lerp(cj.climbStartZ, v.z, prog);
      this.player.x = tx;
      this.player.z = tz;
      this.player.y = THREE.MathUtils.lerp(this.world.getGroundHeight(cj.climbStartX, cj.climbStartZ), v.y, prog);
      this.player.yaw += normalizeAngle(v.yaw - this.player.yaw) * Math.min(1, dt * 12);
      this.player.rootGroup.position.set(tx, this.player.y, tz);
      this.player.rootGroup.rotation.y = this.player.yaw;
      this.player.rig.animate(dt, 0, false, 0, 'climb_in', prog);

      if (cj.timer >= cj.duration) {
        this.carjackState = null;
        this.completeVehicleEntry(v);
      }
    }
  }

  private triggerOnFootJumpOrRoll(forceRoll = false): void {
    if (this.player.dodgeRollTimer > 0 || this.player.jumpTimer > 0 || this.player.bailoutTimer > 0) return;

    let forward = 0;
    let strafe = 0;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) forward += 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) forward -= 1;
    if (this.keys.has('KeyA')) strafe += 1;
    if (this.keys.has('KeyD')) strafe -= 1;

    // Combat Dodge Roll triggers ONLY when actively firing/aiming while moving, or explicitly via Left Alt!
    // Normal Spacebar while standing OR running ALWAYS executes a clean athletic Jump!
    const wantsRoll = (forceRoll || this.mouseDown) && (forward !== 0 || strafe !== 0);
    if (wantsRoll) {
      const len = Math.hypot(forward, strafe);
      const nf = forward / len;
      const ns = strafe / len;
      const fwdX = Math.sin(this.camYaw);
      const fwdZ = Math.cos(this.camYaw);
      const leftX = Math.cos(this.camYaw);
      const leftZ = -Math.sin(this.camYaw);
      this.player.dodgeDirX = fwdX * nf + leftX * ns;
      this.player.dodgeDirZ = fwdZ * nf + leftZ * ns;
      this.player.yaw = Math.atan2(this.player.dodgeDirX, this.player.dodgeDirZ);
      this.player.dodgeRollTimer = this.player.dodgeRollDuration;
      this.player.reloadTimer = 0;
      this.audio.playDodgeRoll();
      this.particles.spawnSmoke(this.player.x, 0.25, this.player.z, 0xcbd5e1, 0.65, 0.35);
    } else {
      // Athletic Standing OR Running Jump (scaled by Physique: fat reduces height, muscle boosts it!)
      const phys = this.player.getPhysiqueModifiers();
      this.player.jumpDuration = 0.62 * phys.jumpMul;
      this.player.jumpTimer = this.player.jumpDuration;
      this.player.reloadTimer = 0;
      this.audio.playDodgeRoll();
      this.particles.spawnSmoke(this.player.x, 0.15, this.player.z, 0xdbeafe, 0.45, 0.24);
    }
  }

  private triggerWeaponReload(): void {
    if (this.player.weapon === 'fists' || this.player.weapon === 'grenade') return;
    if (this.player.reloadTimer > 0 || this.player.dodgeRollTimer > 0) return;
    if ((this.player.ammo[this.player.weapon] ?? 0) <= 0) {
      this.hud.showToast('Нет патронов для перезарядки!', '#f59e0b');
      return;
    }
    this.player.reloadTimer = this.player.reloadDuration;
    this.player.fireCooldown = Math.max(this.player.fireCooldown, this.player.reloadDuration * 0.9);
    this.audio.playReload();
  }

  // ==========================================
  // SHOP & CHEATS
  // ==========================================

  private handleShopPurchase(item: 'heal' | 'armor' | 'ammo' | 'sports_car' | 'hovercar' | WeaponId): void {
    const prices: Record<string, number> = {
      heal: 250,
      armor: 420,
      ammo: 350,
      sports_car: 900,
      hovercar: 1500,
      pistol: WEAPONS.pistol.price,
      smg: WEAPONS.smg.price,
      rifle: WEAPONS.rifle.price,
      grenade: WEAPONS.grenade.price,
    };
    const cost = prices[item] ?? 0;
    if (this.cash < cost) {
      this.hud.showToast('Недостаточно денег!', '#ef4444');
      return;
    }

    if (item === 'heal') {
      this.cash -= cost;
      this.player.hp = this.player.maxHp;
      this.hud.showToast('Здоровье восстановлено на 100%', '#22c55e');
    } else if (item === 'armor') {
      this.cash -= cost;
      this.player.armor = this.player.maxArmor;
      this.hud.showToast('Бронежилет надет (+100%)', '#3b82f6');
    } else if (item === 'ammo') {
      this.cash -= cost;
      for (const w of this.player.unlockedWeapons) {
        if (w !== 'fists') this.player.ammo[w] = WEAPONS[w].maxAmmo;
      }
      this.hud.showToast('Боезапас пополнен на максимум!', '#f59e0b');
    } else if (item === 'sports_car' || item === 'hovercar') {
      this.cash -= cost;
      const sx = this.player.x + Math.sin(this.camYaw) * 6.5;
      const sz = this.player.z + Math.cos(this.camYaw) * 6.5;
      const safe = this.world.resolveCircleCollision(sx, sz, 2.6);
      this.spawnVehicle(
        item === 'hovercar' ? 'hovercar' : 'sports',
        safe.x,
        safe.z,
        this.camYaw,
        'parked',
        0x05d9e8
      );
      this.hud.showToast(
        item === 'hovercar'
          ? '🏁 Классик-купе «Вера GT» доставлено рядом!'
          : 'Спорткар «Аврора GT Turbo» доставлен рядом!',
        '#05d9e8'
      );
    } else if (item === 'pistol' || item === 'smg' || item === 'rifle' || item === 'grenade') {
      this.cash -= cost;
      const bonus = item === 'grenade' ? 5 : WEAPONS[item].ammoPerClip * 4;
      this.player.unlockWeapon(item, bonus);
      this.player.selectWeapon(item);
      this.hud.showToast(`Куплено: ${WEAPONS[item].name}`, '#fbbf24');
    }
    this.audio.playPickup();
    this.saveProgress();
  }

  private applyCheat(code: 'HESOYAM' | 'AEZAKMI' | 'TURBO' | 'ARSENAL' | 'CLASSIC' | 'HURRICANE'): void {
    this.audio.playPayNSpray();
    if (code === 'HESOYAM') {
      this.player.hp = this.player.maxHp;
      this.player.armor = this.player.maxArmor;
      this.player.specialMeter = 100;
      this.cash += 5000;
      this.hud.showToast('ЧИТ HESOYAM: 100% HP/Броня/Способность + $5,000!', '#fbbf24');
    } else if (code === 'AEZAKMI') {
      this.setWantedLevel(0);
      this.hud.showToast('ЧИТ AEZAKMI: Розыск полностью снят!', '#38bdf8');
    } else if (code === 'TURBO' || code === 'CLASSIC') {
      const sx = this.player.x + Math.sin(this.camYaw) * 6.5;
      const sz = this.player.z + Math.cos(this.camYaw) * 6.5;
      const safe = this.world.resolveCircleCollision(sx, sz, 2.6);
      this.spawnVehicle(
        code === 'CLASSIC' ? 'hovercar' : 'sports',
        safe.x,
        safe.z,
        this.camYaw,
        'parked',
        code === 'CLASSIC' ? 0x05d9e8 : 0xff2a6d
      );
      this.hud.showToast(
        code === 'CLASSIC'
          ? 'ЧИТ CLASSIC: Классическое купе «Вера GT» перед тобой!'
          : 'ЧИТ TURBO: Спорткар «Аврора GT» заспавнен!',
        '#05d9e8'
      );
    } else if (code === 'ARSENAL') {
      for (const w of WEAPON_ORDER) {
        this.player.unlockWeapon(w, WEAPONS[w].maxAmmo);
      }
      this.player.selectWeapon('rifle');
      this.hud.showToast('ЧИТ ARSENAL: Открыто всё оружие и максимум патронов!', '#f59e0b');
    } else if (code === 'HURRICANE') {
      const next: WeatherType = this.world.weather === 'storm' ? 'clear' : 'storm';
      this.world.setWeather(next);
      this.hud.showToast(
        next === 'storm' ? '⛈ Тропический шторм включён!' : '☀ Погода снова ясная!',
        '#60a5fa'
      );
    }
    this.saveProgress();
  }

  // ==========================================
  // COMBAT, EXPLOSIONS & WANTED SYSTEM
  // ==========================================

  private tryPlayerFire(): void {
    if (
      !this.player.alive ||
      this.player.vehicle ||
      this.carjackState ||
      this.player.dodgeRollTimer > 0 ||
      this.player.bailoutTimer > 0 ||
      this.player.reloadTimer > 0 ||
      this.player.fireCooldown > 0 ||
      this.interiors.isInside()
    ) {
      return;
    }

    const spec = WEAPONS[this.player.weapon];
    if (this.player.weapon !== 'fists' && (this.player.ammo[this.player.weapon] ?? 0) <= 0) {
      this.hud.showToast('Нет патронов! Купи в Оружейной [E] или Смартфоне [Tab]', '#f59e0b');
      this.player.fireCooldown = 0.4;
      return;
    }

    const adrenalineBoost = this.player.protagonist === 'mateo' && this.player.specialActiveTimer > 0 ? 1.55 : 1.0;
    this.player.fireCooldown = 1 / (spec.fireRate * adrenalineBoost);
    this.player.yaw = this.camYaw;

    if (this.player.weapon === 'fists') {
      // 3-Hit Combo: Left Jab (0) -> Right Cross (1) -> Spinning High Kick Finisher (2)!
      // Muscle buff boosts melee punch damage up to +115%!
      const phys = this.player.getPhysiqueModifiers();
      this.player.punchTimer = 1.0;
      const isFinisher = this.player.comboStep === 2;
      this.player.comboStep = (this.player.comboStep + 1) % 3;
      this.player.comboResetTimer = 1.1;
      this.audio.playWeaponSound('fists');
      for (const a of this.actors) {
        if (!a.alive) continue;
        if (Math.hypot(a.x - this.player.x, a.z - this.player.z) < (isFinisher ? 3.7 : 3.2)) {
          const baseDmg = isFinisher ? spec.damage * 1.45 : spec.damage;
          this.hitActor(a, Math.round(baseDmg * phys.meleeDamageMul));
          if (isFinisher) {
            const kx = Math.sin(this.player.yaw);
            const kz = Math.cos(this.player.yaw);
            a.triggerTumble(kx * 6.4, kz * 6.4, 0.85);
          }
          break;
        }
      }
      return;
    }

    this.player.recoilTimer = this.player.weapon === 'rifle' ? 0.19 : 0.14;
    this.player.ammo[this.player.weapon] = Math.max(0, this.player.ammo[this.player.weapon] - 1);
    this.audio.playWeaponSound(this.player.weapon);
    this.alertNearbyCivilians(this.player.x, this.player.z, 34);

    if (this.player.weapon === 'grenade') {
      const fwdX = Math.sin(this.camYaw);
      const fwdZ = Math.cos(this.camYaw);
      const g = new GrenadeProjectile(
        this.player.x + fwdX * 0.9,
        this.player.y + 1.5,
        this.player.z + fwdZ * 0.9,
        fwdX * 19 + this.netVelX * 0.65,
        6.5,
        fwdZ * 19 + this.netVelZ * 0.65
      );
      this.grenades.push(g);
      this.scene.add(g.mesh);
      return;
    }

    const muzzle = new THREE.Vector3(
      this.player.x + Math.sin(this.camYaw) * 0.65,
      this.player.y + 1.35,
      this.player.z + Math.cos(this.camYaw) * 0.65
    );
    this.particles.spawnMuzzleFlash(muzzle);
    this.screenShake = Math.max(this.screenShake, this.player.weapon === 'rifle' ? 0.14 : 0.08);

    const camDir = new THREE.Vector3();
    this.camera.getWorldDirection(camDir);
    const effSpread = spec.spread * this.player.getPhysiqueModifiers().recoilMul;
    camDir.x += (Math.random() - 0.5) * effSpread;
    camDir.y += (Math.random() - 0.5) * effSpread * 0.7;
    camDir.z += (Math.random() - 0.5) * effSpread;
    camDir.normalize();

    const wallDist = this.world.raycastColliders(muzzle, camDir, spec.range);

    let bestDist = wallDist;
    let hitType: 'none' | 'actor' | 'vehicle' | 'prop' = 'none';
    let hitActorRef: Actor | null = null;
    let hitVehicleRef: Vehicle | null = null;
    let hitPropRef: ExplosiveProp | null = null;
    const hitPoint = muzzle.clone().addScaledVector(camDir, wallDist);

    const testSphere = (tx: number, ty: number, tz: number, radius: number): number | null => {
      const toT = new THREE.Vector3(tx - muzzle.x, ty - muzzle.y, tz - muzzle.z);
      const proj = toT.dot(camDir);
      if (proj < 0.5 || proj > bestDist) return null;
      const closestPt = muzzle.clone().addScaledVector(camDir, proj);
      const perp = Math.hypot(closestPt.x - tx, (closestPt.y - ty) * 0.65, closestPt.z - tz);
      return perp <= radius ? proj : null;
    };

    const guestMirror = this.mp.isGuestMirrorMode();

    if (!guestMirror) {
      for (const a of this.actors) {
        if (!a.alive) continue;
        const d = testSphere(a.x, 1.1, a.z, a.role === 'boss' ? 1.7 : 1.35);
        if (d !== null && d < bestDist) {
          bestDist = d;
          hitType = 'actor';
          hitActorRef = a;
          hitPoint.set(a.x, 1.15, a.z);
        }
      }
    }

    for (const prop of this.explosives) {
      if (prop.destroyed) continue;
      const d = testSphere(prop.x, 1.0, prop.z, 2.3);
      if (d !== null && d < bestDist) {
        bestDist = d;
        hitType = 'prop';
        hitPropRef = prop;
        hitPoint.set(prop.x, 1.0, prop.z);
      }
    }

    // Shootable 3D CCTV street cameras — knock them out before committing a crime!
    let hitCctvRef: (typeof this.cctvCameras)[number] | null = null;
    for (const cam of this.cctvCameras) {
      if (this.elapsed < cam.disabledUntil) continue;
      const d = testSphere(cam.x, 4.95, cam.z, 1.35);
      if (d !== null && d < bestDist) {
        bestDist = d;
        hitType = 'prop';
        hitPropRef = null;
        hitCctvRef = cam;
        hitPoint.set(cam.x, 4.95, cam.z);
      }
    }

    if (!guestMirror) {
      for (const v of this.vehicles) {
        if (v.destroyed) continue;
        const d = testSphere(v.x, v.y + 1.0, v.z, v.getRadius() * 1.05);
        if (d !== null && d < bestDist) {
          bestDist = d;
          hitType = 'vehicle';
          hitVehicleRef = v;
          hitPoint.set(v.x, v.y + 1.0, v.z);
        }
      }
    }

    // Co-Op Synced World Raycast (Guests & Drive-By Passengers shooting Host's shared police/enemies/bosses/cars!)
    if (guestMirror) {
      const syncedHit = this.mp.raycastSyncedWorld(muzzle, camDir, bestDist);
      if (syncedHit) {
        bestDist = syncedHit.dist;
        hitPoint.copy(syncedHit.hitPoint);
        this.particles.spawnBulletTracer(muzzle, hitPoint, 0xffe484);
        this.mp.sendFire(muzzle, hitPoint, this.player.weapon);
        this.mp.sendWorldHit(syncedHit.kind, syncedHit.id, spec.damage, this.player.weapon);
        const fxCol = syncedHit.kind === 'actor' ? 0xef4444 : 0xfbbf24;
        this.particles.spawnBurst(hitPoint.x, hitPoint.y, hitPoint.z, fxCol, 6, 6, 0.38, 9, 0.28);
        if (syncedHit.kind === 'actor') {
          this.mp.sendCrime(syncedHit.isEnemyOrPolice ? 1 : 1, hitPoint.x, hitPoint.z);
        }
        return;
      }
    }

    // Multiplayer PvP raycast against online players (excludes own car driver & co-passengers during drive-by!)
    let excludePvp: Set<string> | undefined;
    if (this.mpPassenger) {
      excludePvp = new Set<string>([this.mpPassenger.driverId]);
      for (const p of this.mp.getPassengersOfDriver(this.mpPassenger.driverId)) {
        excludePvp.add(p.id);
      }
    }
    const mpHit = this.mp.raycastRemotePlayers(muzzle, camDir, bestDist, excludePvp);
    if (mpHit) {
      bestDist = mpHit.dist;
      hitPoint.copy(mpHit.hitPoint);
      this.particles.spawnBulletTracer(muzzle, hitPoint, 0xffe484);
      this.mp.sendFire(muzzle, hitPoint, this.player.weapon);
      this.mp.sendHit(mpHit.id, spec.damage, this.player.weapon);
      this.particles.spawnBurst(hitPoint.x, hitPoint.y, hitPoint.z, 0xf43f5e, 6, 6, 0.4, 9, 0.3);
      return;
    }

    this.particles.spawnBulletTracer(muzzle, hitPoint, 0xffe484);
    this.mp.sendFire(muzzle, hitPoint, this.player.weapon);

    if (hitType === 'actor' && hitActorRef) {
      this.hitActor(hitActorRef, spec.damage);
    } else if (hitCctvRef) {
      hitCctvRef.disabledUntil = this.elapsed + 120;
      hitCctvRef.alertTimer = 0;
      hitCctvRef.rig.ledMat.color.setHex(0x334155);
      hitCctvRef.rig.coneMesh.visible = false;
      this.particles.spawnBurst(hitPoint.x, hitPoint.y, hitPoint.z, 0x38bdf8, 8, 6, 0.45, 9, 0.25);
      this.audio.playCrash(0.35);
      this.hud.showToast('📹 КАМЕРА CCTV ВЫВЕДЕНА ИЗ СТРОЯ! Сектор слеп на 2 минуты!', '#22d3ee');
    } else if (hitType === 'prop' && hitPropRef) {
      this.damageExplosive(hitPropRef, spec.damage);
    } else if (hitType === 'vehicle' && hitVehicleRef) {
      this.particles.spawnBurst(hitPoint.x, hitPoint.y, hitPoint.z, 0xfbbf24, 4, 5, 0.35, 10, 0.25);
      const boom = hitVehicleRef.applyDamage(spec.damage);
      if (boom) this.triggerExplosion(hitVehicleRef.x, hitVehicleRef.z, 1.35);
      if (hitVehicleRef.role === 'police' && !this.vigilanteActive) {
        this.addCrime(2, 'Обстрел патрульного автомобиля «Центурион»!', true);
      }
    } else if (wallDist < spec.range) {
      this.particles.spawnBurst(hitPoint.x, hitPoint.y, hitPoint.z, 0xe2e8f0, 4, 4, 0.3, 10, 0.25);
    }
  }

  private hitActor(a: Actor, damage: number): void {
    if (a.role === 'ally') return;
    const wasWitnessCalling = a.witnessCallTimer > 0;
    if (wasWitnessCalling) {
      a.cancelWitnessCall();
      this.hud.showToast('📵 ЗВОНОК ОЧЕВИДЦА СОРВАН! Полиция не получила сигнал!', '#22c55e');
    }
    const killed = a.damage(damage, this.particles);
    if (a.role === 'civilian') {
      a.panicTimer = 12;
      if (!wasWitnessCalling) {
        this.addCrime(
          1,
          'Нападение на гражданина — очевидец передал приметы!',
          this.player.weapon !== 'fists',
          'witness_or_cctv',
          a
        );
      }
    } else if (a.role === 'police') {
      this.addCrime(2, '10-99! Нападение на офицера полиции! Огонь на поражение!', true, 'direct_police');
    }

    if (killed) {
      this.player.specialMeter = Math.min(100, this.player.specialMeter + 18);
      if (a.role === 'syndicate' || a.role === 'boss') {
        const mult = this.player.protagonist === 'danny' && this.player.specialActiveTimer > 0 ? 2 : 1;
        const drop = (a.role === 'boss' ? 2500 : 120) * mult;
        this.cash += drop;
        this.hud.showToast(
          `+$${drop} (${a.role === 'boss' ? 'Виктор Красс повержен!' : 'Боевик картеля'})`,
          '#10b981'
        );
      } else if (a.role === 'police') {
        this.addCrime(1, 'Офицер полиции выведен из строя! Запрашиваем усиление!', true, 'direct_police');
      }
    }
  }

  private damageExplosive(prop: ExplosiveProp, damage: number): void {
    if (prop.destroyed) return;
    prop.hp -= damage;
    this.particles.spawnBurst(prop.x, 1.1, prop.z, 0xf97316, 5, 6, 0.45, 9, 0.3);
    if (prop.hp <= 0) {
      prop.destroyed = true;
      this.scene.remove(prop.mesh);
      this.triggerExplosion(prop.x, prop.z, 1.45);
      this.hud.showToast(`Уничтожено: ${prop.label}!`, '#f97316');
    }
  }

  private triggerExplosion(x: number, z: number, scale = 1.0): void {
    this.particles.spawnExplosion(x, 0.3, z, scale);
    this.mp.sendExplosion(x, 0.3, z, scale);
    const dPlayer = Math.hypot(x - this.player.x, z - this.player.z);
    this.audio.playExplosion(Math.max(0.2, 1 - dPlayer / 130));
    this.screenShake = Math.max(this.screenShake, Math.max(0.15, (1 - dPlayer / 75) * 0.9 * scale));
    this.alertNearbyCivilians(x, z, 50);

    const blastR = 11.5 * scale;

    if (this.mp.isGuestMirrorMode()) {
      const syncedHits = this.mp.getSyncedEntitiesInRadius(x, z, blastR);
      for (const sh of syncedHits) {
        const dmg = (sh.kind === 'vehicle' ? 240 : 185) * (1 - sh.dist / blastR);
        this.mp.sendWorldHit(sh.kind, sh.id, dmg, 'grenade');
      }
      if (dPlayer < 45) {
        this.mp.sendCrime(1, x, z);
      }
    } else {
      for (const a of this.actors) {
        if (!a.alive) continue;
        const d = Math.hypot(a.x - x, a.z - z);
        if (d < blastR) this.hitActor(a, 185 * (1 - d / blastR));
      }

      for (const v of this.vehicles) {
        if (v.destroyed) continue;
        const d = Math.hypot(v.x - x, v.z - z);
        if (d < blastR) {
          const justBoom = v.applyDamage(240 * (1 - d / blastR));
          if (justBoom) {
            setTimeout(() => this.particles.spawnExplosion(v.x, v.y + 0.4, v.z, 1.25), 140);
            if (v === this.player.vehicle) {
              this.player.exitVehicle(this.world);
              this.damagePlayer(55);
            }
          }
        }
      }
    }

    for (const p of this.explosives) {
      if (p.destroyed) continue;
      const d = Math.hypot(p.x - x, p.z - z);
      if (d < blastR) this.damageExplosive(p, 160);
    }

    if (dPlayer < blastR * 0.8 && this.player.y < 6) {
      const dmg = (1 - dPlayer / (blastR * 0.8)) * (this.player.vehicle ? 32 : 65);
      this.damagePlayer(dmg);
    }

    if (dPlayer < 45 && !this.vigilanteActive) {
      this.addCrime(1);
    }
  }

  private damagePlayer(amount: number): void {
    if (this.mode !== 'playing' || !this.player.alive) return;
    // Combat dodge-roll grants brief tactical i-frame mitigation
    const effective = this.player.dodgeRollTimer > 0.08 ? amount * 0.15 : amount;
    const died = this.player.takeDamage(effective);
    if (died) this.triggerWasted();
  }

  private triggerWasted(): void {
    if (this.lastAttackerMp && this.lastAttackerMp.timer > 0) {
      this.mp.sendKilled(this.lastAttackerMp.id, this.lastAttackerMp.name);
      this.lastAttackerMp = null;
    }
    this.carjackState = null;
    this.mode = 'wasted';
    yandexSdk.setGameplayActive(false);
    this.bannerTimer = 3.8;
    this.audio.playWasted();
    this.exitPointerLock();
    this.missions.abortMission(this.createMissionHost());
    this.stopSideActivities();
    this.cash = Math.max(0, this.cash - 100);
    this.setWantedLevel(0);
    this.hud.showBanner('wasted');
  }

  private triggerBusted(): void {
    if (this.mode !== 'playing') return;
    this.carjackState = null;
    this.mode = 'busted';
    yandexSdk.setGameplayActive(false);
    this.bannerTimer = 3.8;
    this.arrestTimer = 0;
    this.audio.playBusted();
    this.exitPointerLock();
    this.missions.abortMission(this.createMissionHost());
    this.stopSideActivities();
    if (this.player.vehicle) {
      this.player.exitVehicle(this.world);
    }
    this.cash = Math.max(0, this.cash - 200);
    this.setWantedLevel(0);
    this.resetWantedEvidence();
    this.hud.showBanner('busted');
  }

  private pushPoliceDispatch(code: string, text: string): void {
    this.dispatchCode = code;
    this.dispatchText = text;
    this.dispatchTimer = 6.2;
    this.audio.playPoliceRadioBeep();
  }

  private clearPoliceRoadblocksAndChopper(): void {
    if (this.pursuitChopper) {
      this.scene.remove(this.pursuitChopper.rig.root);
      this.pursuitChopper = null;
    }
    for (const rb of this.roadblocks) {
      this.scene.remove(rb.group);
    }
    this.roadblocks = [];
  }

  private resetWantedEvidence(): void {
    this.heat = 0;
    this.faceKnown = false;
    this.faceOnlyFromCctv = false;
    this.knownOutfitId = null;
    this.flaggedVehicles.clear();
    this.activeTrackerVehicle = null;
    this.vehicleTrackerTimer = 0;
    this.trackerReportedVehicles.clear();
    this.armedExposed = false;
    this.squadExposed = false;
    this.cctvRecordings = 0;
    this.maskedDuringCrime = false;
    this.crimeZones = [];
    this.pendingReports = [];
    this.crimeZoneReAlertCooldown = 0;
    this.player.setMask(false);
    for (const a of this.actors) {
      if (a.witnessCallTimer > 0) a.cancelWitnessCall();
    }
  }

  private getCordonRadius(stars: number): number {
    if (stars >= 6) return 900; // State-wide lockdown!
    if (stars === 5) return 440;
    if (stars === 4) return 310;
    if (stars === 3) return 220; // Whole district cordoned off!
    if (stars === 2) return 145;
    if (stars === 1) return 95;
    return 0;
  }

  private getCordonLabel(stars: number): string {
    if (stars >= 6) return 'ВЕСЬ ШТАТ (ОБЛАВА 6★)';
    if (stars === 5) return 'ПОЛГОРОДА + ВОЗДУХ';
    if (stars === 4) return 'ОЦЕПЛЕНИЕ СВАТ';
    if (stars === 3) return 'РАЙОН ОЦЕПЛЕН';
    if (stars === 2) return 'СЕКТОР ПОИСКА';
    if (stars === 1) return 'КВАРТАЛ';
    return '';
  }

  private spawnSurveillanceNetwork(): void {
    // 14 Strategic 3D Street CCTV Cameras covering banks, stores, casino, intersections, docks & Chinatown!
    const camCoords: Array<[number, number, number]> = [
      [18, 16, -Math.PI * 0.75],     // Downtown Central Plaza
      [-64, 18, Math.PI * 0.25],     // Centurion Police Precinct approach
      [82, -24, -Math.PI * 0.5],     // Vera-Mart / Downtown Bank
      [212, 16, Math.PI * 0.85],     // Sol-Beach Casino Entrance
      [234, -68, -Math.PI * 0.65],   // Sol-Beach Promenade
      [-122, 146, Math.PI * 0.15],   // Safehouse Avenue
      [-152, -74, Math.PI * 0.4],    // Chinatown Neon Arch
      [135, 132, -Math.PI * 0.85],   // Docks Checkpoint
      [-40, -140, Math.PI * 0.05],   // Vista Hills Boulevard
      [152, -138, -Math.PI * 0.35],  // Vice Point Boutique Row
      [-148, 22, Math.PI * 0.5],     // West Expressway Junction
      [12, 142, Math.PI],            // South Harbor Bridge
      [148, 24, -Math.PI * 0.5],     // East Financial District
      [-18, -72, 0],                 // Central Metro Crossing
    ];
    for (let i = 0; i < camCoords.length; i++) {
      const [cx, cz, baseYaw] = camCoords[i];
      if (this.world.isInWater(cx, cz)) continue;
      const safe = this.world.resolveCircleCollision(cx, cz, 0.7);
      const rig = createCctvCameraMesh();
      rig.root.position.set(safe.x, this.world.getGroundHeight(safe.x, safe.z), safe.z);
      rig.root.rotation.y = baseYaw;
      this.scene.add(rig.root);
      this.cctvCameras.push({
        id: `cctv_${i + 1}`,
        x: safe.x,
        z: safe.z,
        baseYaw,
        curYaw: baseYaw,
        range: 34,
        halfAngle: 1.05,
        disabledUntil: 0,
        alertTimer: 0,
        rig,
      });
    }

    // 5 Hackable 3D CCTV Server Terminals (wipe recorded surveillance footage with [E]!)
    const termSpecs: Array<[string, number, number]> = [
      ['Сервер CCTV «Центр-1»', 26, -22],
      ['Сервер CCTV «Участок Центурион»', -76, 44],
      ['Сервер CCTV «Сол-Бич»', 228, -28],
      ['Сервер CCTV «Доки Порта»', 124, 144],
      ['Сервер CCTV «Чайнатаун»', -144, -84],
    ];
    for (let i = 0; i < termSpecs.length; i++) {
      const [name, tx, tz] = termSpecs[i];
      if (this.world.isInWater(tx, tz)) continue;
      const safe = this.world.resolveCircleCollision(tx, tz, 0.9);
      const mesh = createCctvTerminalMesh();
      mesh.position.set(safe.x, 0, safe.z);
      this.scene.add(mesh);
      this.cctvTerminals.push({ id: `term_${i + 1}`, name, x: safe.x, z: safe.z, mesh });
    }
  }

  private getNearbyCctvTerminal(): (typeof this.cctvTerminals)[number] | null {
    if (this.interiors.isInside() || this.player.vehicle) return null;
    let best: (typeof this.cctvTerminals)[number] | null = null;
    let bestD = 3.8;
    for (const t of this.cctvTerminals) {
      const d = Math.hypot(t.x - this.player.x, t.z - this.player.z);
      if (d < bestD) {
        bestD = d;
        best = t;
      }
    }
    return best;
  }

  private getNearbyTrunkVehicle(): Vehicle | null {
    if (this.interiors.isInside()) return null;
    if (this.player.vehicle && Math.abs(this.player.vehicle.speed) < 1.5 && !this.player.vehicle.spec.isMoto) {
      return this.player.vehicle;
    }
    if (this.player.vehicle) return null;
    let best: Vehicle | null = null;
    let bestD = 4.6;
    for (const v of this.vehicles) {
      if (v.destroyed || v.spec.isMoto || !v.rig.root.visible) continue;
      const d = Math.hypot(v.x - this.player.x, v.z - this.player.z);
      if (d < bestD) {
        bestD = d;
        best = v;
      }
    }
    return best;
  }

  private toggleMask(): void {
    const next = !this.player.wearingMask;
    this.player.setMask(next);
    this.audio.playUiClick();
    if (next) {
      this.hud.showToast(
        '🎭 МАСКА НАДЕТА! Свидетели и камеры CCTV не распознают твоё лицо во время дела! ([X] — снять)',
        '#34d399'
      );
    } else {
      // Taking OFF a mask out of police sight breaks "masked suspect" profile & speeds up evasion!
      if (!this.playerInPoliceSight && (this.maskedDuringCrime || this.wantedPhase === 'searching')) {
        this.maskedDuringCrime = false;
        this.heat = Math.max(0, this.heat - 14);
        if (this.wantedLevel > 0 && this.wantedPhase === 'searching') {
          this.evadeTimer = Math.max(0.5, this.evadeTimer * 0.62);
          this.hud.showToast('🕶️ МАСКА СНЯТА ВНЕ ПОЛЯ ЗРЕНИЯ! Патрули ищут человека в маске — уход ускорен!', '#22c55e');
          return;
        }
      }
      this.hud.showToast('👤 Маска снята. Надеть перед делом — [X]', '#94a3b8');
    }
  }

  private changeOutfitFromTrunk(): void {
    const car = this.getNearbyTrunkVehicle();
    if (!car) {
      this.hud.showToast('🧳 Подойди к багажнику любой машины (или остановись в авто) и нажми [K], чтобы переодеться!', '#f59e0b');
      return;
    }
    if (this.playerInPoliceSight && this.wantedLevel > 0) {
      this.hud.showToast('👀 Полиция видит тебя прямо сейчас! Скройся за углом перед сменой одежды!', '#ef4444');
      return;
    }
    const trunkWardrobe: OutfitStyleId[] = ['default', 'street', 'neon', 'tuxedo', 'tactical', 'gold'];
    const pool = trunkWardrobe.filter((o) => o !== this.player.activeOutfit);
    const nextOutfit = pool[Math.floor(Math.random() * pool.length)] ?? 'street';
    this.player.applyOutfit(nextOutfit);
    this.audio.playPickup();

    const clearedOutfitClue = this.knownOutfitId !== null && this.knownOutfitId !== nextOutfit;
    if (clearedOutfitClue) {
      this.knownOutfitId = null;
      this.heat = Math.max(0, this.heat - 24);
      if (this.wantedLevel > 0 && this.wantedPhase === 'searching') {
        this.evadeTimer = Math.max(0.5, this.evadeTimer * 0.55);
      }
      this.hud.showToast(
        `🧳 ПЕРЕОДЕЛСЯ ИЗ БАГАЖНИКА («${OUTFIT_STYLES[nextOutfit].name}»)! Улика одежды стерта, Жара -24%!`,
        '#22c55e'
      );
    } else {
      this.hud.showToast(`🧳 Запасная одежда из багажника надета: «${OUTFIT_STYLES[nextOutfit].name}»!`, '#38bdf8');
    }
  }

  private dropHotWeapon(): void {
    if (this.player.weapon === 'fists') {
      if (this.armedExposed) {
        this.armedExposed = false;
        this.heat = Math.max(0, this.heat - 12);
        this.hud.showToast('🕶️ Оружие скрыто в кобуре — улика вооружения ослаблена!', '#22c55e');
      } else {
        this.hud.showToast('🔫 Выбери огнестрельное оружие [2–4], чтобы сбросить его как улику [Z], или ходи без ствола [1].', '#94a3b8');
      }
      return;
    }
    const w = this.player.weapon;
    if (w !== 'grenade') {
      this.player.ammo[w] = Math.max(0, (this.player.ammo[w] ?? 0) - 15);
    }
    this.player.selectWeapon('fists');
    this.armedExposed = false;
    this.heat = Math.max(0, this.heat - 22);
    if (this.wantedLevel > 0 && this.wantedPhase === 'searching' && !this.playerInPoliceSight) {
      this.evadeTimer = Math.max(0.5, this.evadeTimer * 0.72);
    }
    this.audio.playUiClick();
    this.hud.showToast('🗑️ ЗАСВЕЧЕННЫЙ СТВОЛ СБРОШЕН! Баллистическая улика уничтожена, Жара -22%!', '#22c55e');
  }

  private tryWipeCctvFootage(): void {
    const term = this.getNearbyCctvTerminal();
    if (!term) {
      if (this.cctvRecordings > 0) {
        this.hud.showToast(
          `💻 Подойди к любому бирюзовому серверу CCTV на карте (записей: ${this.cctvRecordings}) и нажми [E]!`,
          '#38bdf8'
        );
      } else {
        this.hud.showToast('💻 На серверах CCTV нет записей с твоим участием.', '#94a3b8');
      }
      return;
    }
    if (this.cctvRecordings <= 0) {
      this.hud.showToast(`💻 ${term.name}: база записей уже чиста!`, '#38bdf8');
      return;
    }
    const wiped = this.cctvRecordings;
    this.cctvRecordings = 0;
    this.heat = Math.max(0, this.heat - 35);
    if (this.faceOnlyFromCctv) {
      this.faceKnown = false;
      this.faceOnlyFromCctv = false;
    }
    if (this.wantedLevel > 0 && this.wantedPhase === 'searching') {
      this.evadeTimer = Math.max(0.5, this.evadeTimer * 0.5);
    }
    this.audio.playPickup();
    this.hud.showToast(
      `💻 ${term.name}: удалено записей CCTV (${wiped})! Видеоулики стёрты, Жара -35%!`,
      '#22d3ee'
    );
  }

  private recordEvidenceAndCrimeZone(opts: {
    starsDelta: number;
    reason?: string;
    lethalCrime: boolean;
    x: number;
    z: number;
    source: 'direct_police' | 'witness' | 'cctv' | 'alarm' | 'tracker';
    sawFace: boolean;
    sawOutfit: OutfitStyleId | null;
    vehicle: Vehicle | null;
  }): void {
    const prev = this.wantedLevel;
    const target = Math.min(6, Math.max(this.wantedLevel, this.wantedLevel + opts.starsDelta));
    if (opts.lethalCrime || target >= 2) {
      this.policeLethalAuthorized = true;
    }

    // Collect realistic police intel & persistent Heat!
    const wearingMaskNow = !opts.sawFace;
    if (opts.sawFace) {
      this.faceKnown = true;
      if (opts.source !== 'cctv') this.faceOnlyFromCctv = false;
      else if (!this.faceKnown) this.faceOnlyFromCctv = true;
    } else {
      this.maskedDuringCrime = true;
    }
    if (opts.sawOutfit) this.knownOutfitId = opts.sawOutfit;
    if (opts.vehicle) this.flaggedVehicles.add(opts.vehicle);
    if (this.player.weapon !== 'fists') this.armedExposed = true;
    if (this.freeRoamSquad.length > 0) this.squadExposed = true;

    const heatGain = (opts.starsDelta * 16 + (opts.lethalCrime ? 10 : 0)) * (wearingMaskNow ? 0.55 : 1.0);
    this.heat = Math.min(100, this.heat + heatGain);

    // Record persistent Crime Zone on minimap (stays 180s even after wanted stars drop!)
    const distInfo = getDistrictAt(opts.x, opts.z);
    const zoneRadius = Math.max(46, Math.min(130, 42 + target * 16));
    const existing = this.crimeZones.find((cz) => Math.hypot(cz.x - opts.x, cz.z - opts.z) < 42);
    if (existing) {
      existing.severity = Math.max(existing.severity, target);
      existing.radius = Math.max(existing.radius, zoneRadius);
      existing.outfitId = opts.sawOutfit ?? existing.outfitId;
      existing.vehicle = opts.vehicle ?? existing.vehicle;
      existing.expiresAt = this.elapsed + 180;
    } else {
      this.crimeZones.push({
        id: `cz_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        x: opts.x,
        z: opts.z,
        radius: zoneRadius,
        severity: target,
        districtName: distInfo.name,
        outfitId: opts.sawOutfit,
        vehicle: opts.vehicle,
        expiresAt: this.elapsed + 180,
      });
      if (this.crimeZones.length > 6) this.crimeZones.shift();
    }

    this.setWantedLevel(target, true);
    this.lastKnownPos = { x: opts.x, z: opts.z };
    this.wantedPhase = opts.source === 'direct_police' ? 'pursuit' : 'searching';
    this.timeSincePoliceSawPlayer = opts.source === 'direct_police' ? 0 : 2.0;
    this.evadeTimer = this.evadeDuration;

    if (opts.reason && (target > prev || this.dispatchTimer <= 1.0)) {
      const code =
        target >= 6
          ? 'ОБЛАВА-6'
          : target >= 4
          ? 'СВАТ'
          : target === 3
          ? 'ОЦЕПЛЕНИЕ'
          : opts.source === 'cctv'
          ? 'CCTV'
          : opts.source === 'tracker'
          ? 'GPS-УГОН'
          : opts.source === 'alarm'
          ? 'СИГНАЛ'
          : opts.lethalCrime
          ? '10-71'
          : '10-31';
      const descNote = wearingMaskNow ? ' (подозреваемый в маске!)' : '';
      this.pushPoliceDispatch(code, `${opts.reason}${descNote}`);
    }
  }

  private addCrime(
    starsDelta: number,
    reason?: string,
    lethalCrime = false,
    sourceMode: 'witness_or_cctv' | 'direct_police' | 'alarm' | 'tracker' = 'witness_or_cctv',
    ignoreWitnessActor?: Actor
  ): void {
    if (this.vigilanteActive) return;

    const px = this.interiors.isInside() ? this.interiors.returnPos.x : this.player.x;
    const pz = this.interiors.isInside() ? this.interiors.returnPos.z : this.player.z;
    const sawFace = !this.player.wearingMask;
    const sawOutfit = this.player.activeOutfit;
    const veh = this.player.vehicle;

    // 1. Direct alarm (store robbery) or vehicle GPS tracker -> queued dispatch report!
    if (sourceMode === 'alarm') {
      this.pendingReports.push({
        timer: 2.6,
        stars: starsDelta,
        reason: reason ?? 'Сработала охранная сигнализация!',
        lethal: lethalCrime,
        x: px,
        z: pz,
        source: 'alarm',
        sawFace,
        sawOutfit,
        vehicle: veh,
      });
      return;
    }
    if (sourceMode === 'tracker') {
      this.recordEvidenceAndCrimeZone({
        starsDelta,
        reason: reason ?? 'Спутниковый GPS-трекер сообщил об угоне автомобиля!',
        lethalCrime,
        x: px,
        z: pz,
        source: 'tracker',
        sawFace: false, // tracker only flags the vehicle, not your face!
        sawOutfit: null,
        vehicle: veh,
      });
      return;
    }

    // 2. Direct Police eyewitness (already in active pursuit/sight OR officer/cruiser nearby!)
    const copDirectlySees =
      sourceMode === 'direct_police' ||
      (this.wantedLevel > 0 && this.playerInPoliceSight) ||
      this.actors.some(
        (a) =>
          a.alive &&
          a.role === 'police' &&
          Math.hypot(a.x - px, a.z - pz) < 52 &&
          this.world.hasLineOfSight(a.x, 1.5, a.z, px, 1.3, pz)
      ) ||
      this.vehicles.some(
        (pv) =>
          !pv.destroyed &&
          pv.role === 'police' &&
          pv !== veh &&
          Math.hypot(pv.x - px, pv.z - pz) < 58 &&
          this.world.hasLineOfSight(pv.x, 1.5, pv.z, px, 1.3, pz)
      );

    if (copDirectlySees) {
      this.recordEvidenceAndCrimeZone({
        starsDelta,
        reason: reason ?? 'Полицейский патруль зафиксировал преступление!',
        lethalCrime,
        x: px,
        z: pz,
        source: 'direct_police',
        sawFace,
        sawOutfit,
        vehicle: veh,
      });
      return;
    }

    // 3. Street CCTV Camera Detection (34m cone with LOS)
    if (!this.interiors.isInside()) {
      for (const cam of this.cctvCameras) {
        if (this.elapsed < cam.disabledUntil) continue;
        const dx = px - cam.x;
        const dz = pz - cam.z;
        const dist = Math.hypot(dx, dz);
        if (dist < cam.range) {
          const fwdX = Math.sin(cam.curYaw);
          const fwdZ = Math.cos(cam.curYaw);
          const dot = (dx * fwdX + dz * fwdZ) / Math.max(0.01, dist);
          if (dist < 10 || dot > Math.cos(cam.halfAngle)) {
            if (this.world.hasLineOfSight(cam.x, 4.7, cam.z, px, 1.3, pz)) {
              cam.alertTimer = 8.0;
              this.cctvRecordings++;
              if (sawFace && !this.faceKnown) this.faceOnlyFromCctv = true;
              this.pendingReports.push({
                timer: 2.0,
                stars: starsDelta,
                reason: `Камера CCTV зафиксировала преступление (${getDistrictAt(px, pz).name})!`,
                lethal: lethalCrime,
                x: px,
                z: pz,
                source: 'cctv',
                sawFace,
                sawOutfit,
                vehicle: veh,
              });
              this.hud.showToast(
                '📹 КАМЕРА CCTV ЗАСНЯЛА ПРЕСТУПЛЕНИЕ! Сотри запись на бирюзовом сервере CCTV [E] или сбей камеру!',
                '#f97316'
              );
              return;
            }
          }
        }
      }
    }

    // 4. Civilian Eyewitness Phone Call (4.2s window — stop the witness or escape before they finish calling!)
    if (!this.interiors.isInside()) {
      let bestWitness: Actor | null = null;
      let bestDist = 46;
      for (const a of this.actors) {
        if (!a.alive || a.role !== 'civilian' || a === ignoreWitnessActor || a.witnessCallTimer > 0) continue;
        const d = Math.hypot(a.x - px, a.z - pz);
        if (d < bestDist && this.world.hasLineOfSight(a.x, 1.45, a.z, px, 1.3, pz)) {
          bestDist = d;
          bestWitness = a;
        }
      }
      if (bestWitness) {
        bestWitness.startWitnessCall({
          duration: 4.2,
          stars: starsDelta,
          reason: reason ?? 'Очевидец позвонил в полицию с описанием подозреваемого!',
          lethal: lethalCrime,
          crimeX: px,
          crimeZ: pz,
          sawFace,
          sawOutfit,
          sawVehicleId: veh ? veh.id : -1,
        });
        this.audio.playPoliceRadioBeep();
        this.hud.showToast(
          '📞 ОЧЕВИДЕЦ ВИДЕЛ ПРЕСТУПЛЕНИЕ И ЗВОНИТ В 911 (4.2с)! Останови его (жёлтый маркер) или смени приметы!',
          '#facc15'
        );
        return;
      }
    }

    // 5. Nobody saw, no CCTV, no alarm, no tracker -> CLEAN GETAWAY (0★)!
    if (this.wantedLevel === 0) {
      this.hud.showToast('🕶️ ЧИСТАЯ РАБОТА! Ни полиции, ни свидетелей, ни камер CCTV — 0★!', '#22c55e');
    }
  }

  private setWantedLevel(stars: number, fromCrime = false): void {
    const prev = this.wantedLevel;
    this.wantedLevel = Math.max(0, Math.min(6, stars));
    this.evadeDuration = 9 + this.wantedLevel * 3.0;
    this.wantedCooldown = this.wantedLevel > 0 ? this.evadeDuration : 0;
    this.evadeTimer = this.evadeDuration;
    this.wantedCooling = false;

    if (this.wantedLevel === 0) {
      this.wantedPhase = 'none';
      this.lastKnownPos = null;
      this.timeSincePoliceSawPlayer = 0;
      this.arrestTimer = 0;
      this.policeLethalAuthorized = false;
      this.playerInPoliceSight = false;
      this.hiddenBonusActive = false;
      this.lastVisionCones = [];
      this.clearPoliceRoadblocksAndChopper();

      for (let i = this.vehicles.length - 1; i >= 0; i--) {
        if (this.vehicles[i].role === 'police' && this.vehicles[i] !== this.player.vehicle) {
          this.scene.remove(this.vehicles[i].rig.root);
          this.vehicles.splice(i, 1);
        }
      }
      for (let i = this.actors.length - 1; i >= 0; i--) {
        if (this.actors[i].role === 'police' && !this.actors[i].missionTag) {
          this.scene.remove(this.actors[i].rig.root);
          this.actors.splice(i, 1);
        }
      }
    } else {
      this.wantedPhase = 'pursuit';
      this.lastKnownPos = { x: this.player.x, z: this.player.z };
      this.timeSincePoliceSawPlayer = 0;
      if (this.wantedLevel >= 2) this.policeLethalAuthorized = true;

      // Escalation Russian Police Dispatch Callouts (1★–6★ severity scaling!)
      if (this.wantedLevel > prev) {
        // Trigger fast initial dispatch so police respond immediately anywhere on the map!
        this.policeSpawnTimer = Math.min(this.policeSpawnTimer, 0.35);
        if (this.wantedLevel === 1 && !fromCrime) {
          this.pushPoliceDispatch('10-31', 'Патрулю: провести задержание нарушителя без стрельбы.');
        } else if (this.wantedLevel === 2) {
          this.pushPoliceDispatch('10-78', 'Уровень 2★ — подключён второй экипаж, патрульным разрешён огонь.');
        } else if (this.wantedLevel === 3) {
          this.pushPoliceDispatch('ОЦЕПЛЕНИЕ', 'Уровень 3★ — ПОЛИЦИЯ ОЦЕПИЛА ВЕСЬ РАЙОН! Перекрыты выезды и блокпосты!');
        } else if (this.wantedLevel === 4) {
          this.pushPoliceDispatch('СВАТ', 'Уровень 4★ — выставлены блокпосты и вызван броневик спецназа СВАТ.');
        } else if (this.wantedLevel === 5) {
          this.pushPoliceDispatch('ОРЁЛ-1', 'Уровень 5★ — в воздух поднят вертолёт полиции! Прячься в переулках и смени авто!');
        } else if (this.wantedLevel >= 6) {
          this.pushPoliceDispatch('ОБЛАВА-6', 'Уровень 6★ — ТОТАЛЬНАЯ ОБЛАВА ПО ВСЕМУ ШТАТУ! Все силы, 2 СВАТ и вертолёт в поиске!');
        }
      }
    }
  }

  private alertNearbyCivilians(x: number, z: number, radius: number): void {
    for (const a of this.actors) {
      if (a.alive && a.role === 'civilian' && Math.hypot(a.x - x, a.z - z) < radius) {
        a.panicTimer = 9;
      }
    }
    for (const v of this.vehicles) {
      if (
        !v.destroyed &&
        v.role === 'traffic' &&
        v !== this.player.vehicle &&
        Math.hypot(v.x - x, v.z - z) < radius * 1.15
      ) {
        v.triggerPanic(5.5);
      }
    }
  }

  private queueDialogue(lines: DialogueLine[]): void {
    this.dialogueQueue.push(...lines);
  }

  // ==========================================
  // MAIN SIMULATION LOOP
  // ==========================================

  private renderFrame(): void {
    // Half-rate (30Hz) shadow map refresh cuts shadow-pass GPU cost in HALF while texel snapping prevents flicker!
    if (this.renderer.shadowMap.enabled && (this.frameCounter & 1) === 0) {
      this.renderer.shadowMap.needsUpdate = true;
    }

    if (this.bloomEnabled && !this.autoBloomDisabled && this.composer && this.bloomPass) {
      // Crisp, selective HDR bloom: ONLY genuine neon signs, headlights & explosions glow — zero milky haze on daylight geometry!
      const h = this.world.timeOfDay;
      const sunsetBoost = Math.max(0, 1 - Math.abs(h - 18.6) / 2.2) * 0.06;
      const nightBoost = this.world.nightFactor * 0.12;
      const stormBoost = this.world.weather === 'storm' ? 0.05 : this.world.weather === 'rain' ? 0.03 : 0;
      this.bloomPass.strength = 0.07 + sunsetBoost + nightBoost + stormBoost;
      this.bloomPass.radius = 0.22;
      this.bloomPass.threshold = THREE.MathUtils.lerp(1.18, 1.02, Math.min(1, this.world.nightFactor + sunsetBoost * 2.0));
      this.composer.render();
    } else {
      this.renderer.render(this.scene, this.camera);
    }
  }

  private loop(now: number): void {
    requestAnimationFrame((t) => this.loop(t));
    if (this.platformPaused) {
      this.lastFrameTime = now;
      return;
    }
    const rawDt = (now - this.lastFrameTime) / 1000;
    this.lastFrameTime = now;
    const dt = Math.min(0.05, Math.max(0.001, rawDt));
    this.elapsed += dt;
    this.frameCounter++;

    if (this.lastAttackerMp) {
      this.lastAttackerMp.timer -= dt;
      if (this.lastAttackerMp.timer <= 0) this.lastAttackerMp = null;
    }

    // Live FPS + WebGL Draw Calls readout + Smart Auto-FPS Dynamic Resolution Scaler!
    if (rawDt > 0.0005 && rawDt < 1) {
      this.fpsFrames++;
      this.fpsAccum += rawDt;
      if (this.fpsAccum >= 0.35) {
        const curFps = this.fpsFrames / this.fpsAccum;
        if (this.settings.showFps) {
          this.hud.updateFps(curFps, this.renderer.info.render.calls);
        }
        this.fpsFrames = 0;
        this.fpsAccum = 0;
      }

      if (this.settings.autoFps && this.mode === 'playing') {
        this.autoFpsFrames++;
        this.autoFpsAccum += rawDt;
        if (this.autoFpsAccum >= 1.25) {
          const avgFps = this.autoFpsFrames / this.autoFpsAccum;
          this.autoFpsFrames = 0;
          this.autoFpsAccum = 0;
          let changed = false;
          if (avgFps < 42) {
            if (this.bloomEnabled && !this.autoBloomDisabled) {
              this.autoBloomDisabled = true;
            } else if (this.dynamicDprScale > 0.68) {
              this.dynamicDprScale = Math.max(0.68, this.dynamicDprScale - 0.08);
              changed = true;
            }
          } else if (avgFps >= 55) {
            if (this.dynamicDprScale < 1.0) {
              this.dynamicDprScale = Math.min(1.0, this.dynamicDprScale + 0.06);
              changed = true;
            } else if (avgFps >= 58 && this.autoBloomDisabled) {
              this.autoBloomDisabled = false;
            }
          }
          if (changed) this.applyEffectivePixelRatio();
        }
      }
    }

    if (this.mode === 'menu') {
      this.updateMenuOrbit(dt);
      this.world.update(dt, this.elapsed, 40, -10);
      this.updateTrafficOnly(dt);
      this.audio.update(dt, false, 0, false, false, 0, true);
      this.renderFrame();
      return;
    }

    if (this.mode === 'cutscene') {
      this.disablePlayerHeadlightSpots();
      const snap = this.cutscenes.update(dt, this.elapsed, this.camera, this.world);
      this.hud.updateCutscene(snap);
      const spokenKey = snap.active && snap.subtitle ? `${snap.chapterLabel}:${snap.shotIndex}:${snap.subtitle}` : '';
      if (spokenKey && spokenKey !== this.lastCutsceneSpokenKey) {
        this.lastCutsceneSpokenKey = spokenKey;
        this.audio.speakDialogue(snap.subtitle, snap.speaker ?? 'mateo');
      } else if (!snap.active && this.lastCutsceneSpokenKey) {
        this.lastCutsceneSpokenKey = '';
        this.audio.stopVoice();
      }
      this.updateTrafficOnly(dt);
      this.particles.update(dt, this.elapsed);
      this.audio.update(dt, false, 0, false, false, 0, true);
      this.renderFrame();
      return;
    }

    if (
      this.hud.isSettingsOpen() ||
      this.hud.isMultiplayerOpen() ||
      this.hud.isStoryBookOpen() ||
      this.hud.isAchievementsOpen() ||
      this.mode === 'paused' ||
      this.mode === 'phone' ||
      this.mode === 'interior' ||
      this.mode === 'ending'
    ) {
      if (this.mp.isConnected()) {
        this.mp.update(dt, this.elapsed, this.buildLocalNetSnapshot(), this.world.timeOfDay, this.world.weather);
      }
      this.world.update(dt * 0.15, this.elapsed, this.player.x, this.player.z);
      this.audio.update(dt, false, 0, false, false, 0, true);
      this.renderFrame();
      return;
    }

    if (this.mode === 'wasted' || this.mode === 'busted' || this.mode === 'mission_complete') {
      this.bannerTimer -= dt;
      this.particles.update(dt, this.elapsed);
      this.world.update(dt, this.elapsed, this.player.x, this.player.z);
      this.audio.update(dt, false, 0, false, false, 0, true);

      if (this.mode === 'wasted' || this.mode === 'busted') {
        this.camPos.y += dt * (this.mode === 'busted' ? 2.2 : 3.5);
        this.camera.position.copy(this.camPos);
        this.camera.lookAt(this.player.x, 1, this.player.z);
      }

      if (this.bannerTimer <= 0) {
        const prevBannerMode = this.mode;
        if (this.mode === 'wasted') {
          this.player.respawnAt(
            LANDMARKS.hospitalRespawn.x,
            LANDMARKS.hospitalRespawn.z,
            this.world.getGroundHeight(LANDMARKS.hospitalRespawn.x, LANDMARKS.hospitalRespawn.z)
          );
        } else if (this.mode === 'busted') {
          this.player.respawnAt(
            LANDMARKS.policeImpoundEntrance.x,
            LANDMARKS.policeImpoundEntrance.z,
            this.world.getGroundHeight(LANDMARKS.policeImpoundEntrance.x, LANDMARKS.policeImpoundEntrance.z)
          );
          this.hud.showToast('Вы выпущены под залог из участка «Центурион» (-$200)', '#60a5fa');
        }
        this.hud.hideBanner();
        this.setMode('playing');
        if (prevBannerMode === 'wasted' || prevBannerMode === 'busted' || prevBannerMode === 'mission_complete') {
          yandexSdk.showFullscreenAd();
          if (prevBannerMode === 'mission_complete' && this.missions.completedMissions.size >= 3) {
            void yandexSdk.maybeRequestReview();
          }
        }
      }
      this.renderFrame();
      return;
    }

    this.updateGameplay(dt);
    this.renderFrame();
  }

  private updateMenuOrbit(dt: number): void {
    const r = 215;
    const ang = this.elapsed * 0.11;
    this.camera.position.set(45 + Math.cos(ang) * r, 78 + Math.sin(ang * 1.4) * 14, -10 + Math.sin(ang) * r);
    this.camera.lookAt(55, 16, -15);
  }

  private updateTrafficOnly(dt: number): void {
    for (const v of this.vehicles) {
      v.setNightFactor(this.world.nightFactor);
      if (v.role === 'traffic') {
        v.updateTrafficAI(dt, this.world, this.particles, this.vehicles, 9999, 9999);
      }
    }
  }

  private updateGameplay(realDt: number): void {
    const isSlowMo = this.player.protagonist === 'mateo' && this.player.specialActiveTimer > 0;
    const worldDt = isSlowMo ? realDt * 0.45 : realDt;
    const playerDt = isSlowMo ? realDt * 0.85 : realDt;

    if (this.player.specialActiveTimer > 0) {
      this.player.specialActiveTimer = Math.max(0, this.player.specialActiveTimer - realDt);
    } else {
      const specRate = 4.5 * this.player.getPhysiqueModifiers().specialChargeMul;
      this.player.specialMeter = Math.min(100, this.player.specialMeter + realDt * specRate);
    }

    if (this.ownedBusinesses.size > 0) {
      this.passiveIncomeTimer -= realDt;
      if (this.passiveIncomeTimer <= 0) {
        this.passiveIncomeTimer = 20;
        const baseIncome = BUSINESSES.filter((b) => this.ownedBusinesses.has(b.id)).reduce(
          (sum, b) => sum + b.incomePerTick,
          0
        );
        const mult = this.player.protagonist === 'danny' && this.player.specialActiveTimer > 0 ? 2 : 1;
        const payout = baseIncome * mult;
        this.cash += payout;
        this.audio.playPickup();
        this.hud.showToast(`💰 Доход от бизнесов Санта-Веры: +$${payout.toLocaleString('en-US')}`, '#4ade80');
        this.saveProgress();
      }
    }

    this.payNSprayCooldown = Math.max(0, this.payNSprayCooldown - realDt);
    this.missionTriggerCooldown = Math.max(0, this.missionTriggerCooldown - realDt);
    this.screenShake = Math.max(0, this.screenShake - realDt * 2.2);
    this.player.fireCooldown = Math.max(0, this.player.fireCooldown - realDt);
    this.player.punchTimer = Math.max(0, this.player.punchTimer - realDt * 4.5);
    this.player.damageFlash = Math.max(0, this.player.damageFlash - realDt);
    this.player.recoilTimer = Math.max(0, this.player.recoilTimer - realDt);
    if (this.player.comboResetTimer > 0) {
      this.player.comboResetTimer -= realDt;
      if (this.player.comboResetTimer <= 0) this.player.comboStep = 0;
    }

    if (this.keys.has('KeyQ') || (!this.player.vehicle && this.keys.has('ArrowLeft'))) {
      this.camYaw += realDt * 2.3;
    }
    if (this.keys.has('KeyE') || (!this.player.vehicle && this.keys.has('ArrowRight'))) {
      this.camYaw -= realDt * 2.3;
    }

    const insideRoom = this.interiors.isInside();

    if (this.player.vehicle) {
      this.sittingBench = null;
      if (this.mpPassenger) this.exitPassengerSeat(true);
      this.updatePlayerDriving(playerDt);
    } else if (this.mpPassenger) {
      this.sittingBench = null;
      this.updatePlayerAsPassenger(playerDt);
    } else if (!this.sittingBench) {
      this.updatePlayerOnFoot(playerDt);
    }

    if (insideRoom) {
      this.interiors.update(realDt, this.elapsed, this.player.x, this.player.z);
      if (this.interiors.activeBuilding?.type === 'club') {
        this.clubBeatTimer -= realDt;
        if (this.clubBeatTimer <= 0) {
          this.clubBeatTimer = 0.46;
          this.audio.playClubPulse(this.clubBeatStep++);
        }
      }
    }

    if (this.petDog) {
      this.petDog.update(
        worldDt,
        this.elapsed,
        this.world,
        this.player.x,
        this.player.z,
        !!this.player.vehicle || !!this.mpPassenger,
        this.actors,
        (enemy) => {
          this.hitActor(enemy, 32);
          this.particles.spawnBurst(enemy.x, 0.9, enemy.z, 0xfbbf24, 5, 5, 0.4, 8, 0.3);
        },
        insideRoom ? (x, z, r) => this.interiors.resolveCollision(x, z, r) : undefined
      );
    }

    this.updateVehicles(worldDt);
    this.updateSurveillanceAndHeat(worldDt, insideRoom);
    this.updatePoliceSystem(worldDt, insideRoom);
    if (!insideRoom) {
      this.updateActors(worldDt);
      this.updatePickupsAndGrenades(worldDt);
      this.updateBriefcaseCollectibles();
      this.updateSittingAndNpcTalk(realDt);
      this.checkPayNSpray();

      if (!this.mp.isGuestMirrorMode()) {
        this.missions.update(worldDt, this.createMissionHost());
        this.syncCoopMissionBroadcast(realDt);
      }
      this.updateSideActivities(worldDt);
      this.updateMpRace(worldDt);
      this.updateBeaconsAndMissionTriggers();
      this.updateLivingCityEvents(worldDt);
    }

    if (this.mp.isConnected()) {
      const localVehT = this.player.vehicle
        ? {
            x: this.player.vehicle.x,
            y: this.player.vehicle.y,
            z: this.player.vehicle.z,
            yaw: this.player.vehicle.yaw,
            type: this.player.vehicle.type,
          }
        : null;
      const hostWorldSrc = this.mp.isHostAuthority() ? this.buildHostWorldSyncSource(worldDt) : null;
      this.mp.update(
        realDt,
        this.elapsed,
        this.buildLocalNetSnapshot(),
        this.world.timeOfDay,
        this.world.weather,
        localVehT,
        hostWorldSrc
      );
      // Re-snap local passenger transform right after remote driver interpolated -> ZERO 1-frame jitter!
      if (this.mpPassenger) {
        this.snapLocalPassengerToDriver();
      }
    }

    this.updateDialogue(realDt);
    this.particles.update(worldDt, this.elapsed);
    const focusX = insideRoom ? this.interiors.returnPos.x : this.player.x;
    const focusZ = insideRoom ? this.interiors.returnPos.z : this.player.z;
    this.world.update(worldDt, this.elapsed, focusX, focusZ);
    if (this.isRidingTrain && !this.player.vehicle) {
      const info = this.world.getTrainRideInfo(this.player.x, this.player.z);
      this.player.x = info.carPos.x;
      this.player.y = info.carPos.y;
      this.player.z = info.carPos.z;
    }
    this.updateCamera(realDt);

    const nearPolice = insideRoom ? 0 : this.getClosestPoliceProximity();
    const pv = this.player.vehicle;
    this.audio.update(
      realDt,
      !!pv,
      pv ? pv.speed / pv.spec.maxSpeed : 0,
      pv ? pv.isDrifting : false,
      pv ? pv.isNitroActive : false,
      nearPolice,
      false
    );

    this.updateHudAndMinimap(realDt);
  }

  private updateLivingCityEvents(dt: number): void {
    // Active night fireworks bursts over Grand Sunset Pier!
    if (this.fireworkBurstsLeft > 0) {
      this.fireworkTimer -= dt;
      if (this.fireworkTimer <= 0) {
        this.fireworkBurstsLeft--;
        this.fireworkTimer = 0.75 + Math.random() * 0.55;
        const colors = [0xff2a6d, 0x05d9e8, 0xfbbf24, 0x4ade80, 0xc084fc];
        const col = colors[Math.floor(Math.random() * colors.length)];
        const fx = 345 + (Math.random() - 0.5) * 60;
        const fy = 28 + Math.random() * 22;
        const fz = (Math.random() - 0.5) * 65;
        this.particles.spawnBurst(fx, fy, fz, col, 26, 14, 1.35, 3.5, 0.75);
      }
    }

    if (
      this.missions.activeMission ||
      this.streetRaceActive ||
      this.vigilanteActive ||
      this.activeSideMission ||
      this.taxiJob
    )
      return;

    this.livingEventTimer -= dt;
    if (this.livingEventTimer > 0) return;
    this.livingEventTimer = 28 + Math.random() * 18;

    const roll = Math.random();
    if (this.world.nightFactor > 0.35 && roll < 0.45) {
      this.fireworkBurstsLeft = 6;
      this.fireworkTimer = 0.1;
      this.hud.showToast('🎆 Над Гранд-Пирсом Сол-Бич и Островом Звёзд начался праздничный салют!', '#f472b6');
    } else if (roll < 0.72) {
      // Spawn a passing bonus Armored Cash Pickup near major vibrant hubs!
      const spots = [
        { x: 35, z: -35, label: 'Центральном проспекте' },
        { x: 245, z: -20, label: 'Набережной Сол-Бич' },
        { x: 544, z: 415, label: 'Бульваре Острова Звёзд' },
        { x: -490, z: 415, label: 'Плазе Маленькой Гаваны' },
        { x: 565, z: -455, label: 'Проспекте Вайс-Пойнт' },
      ];
      const spot = spots[Math.floor(Math.random() * spots.length)];
      this.spawnPickup('cash', spot.x + 8, spot.z + 8, 950);
      this.hud.showToast(`💼 Уличное событие: инкассатор уронил кейс ($950) на ${spot.label}!`, '#facc15');
    } else {
      // Ambient Vice City street life pulse
      const flavors = [
        '✈️ Над Сол-Бич и Островом Звёзд пролетает рекламный самолёт с баннером «VICE VERA 1986»!',
        '🌴 На Плазе Тропикана в Маленькой Гаване кипит уличная дискотека и открыт клуб «Тропикана» [E]!',
        '🛍️ В Северной Ривьере открылся Мега-Молл «Вайс-Пойнт Плаза» и автокинотеатр «Сансет Драйв-Ин»!',
        '🏛️ По мосту из Форт-Веры теперь можно проехать прямо к Особняку «Старфиш-Пэлас» на Острове Звёзд!',
        '🎬 На Киностудии «Вера Интерглобал» на северо-западе идут съёмки боевика!',
      ];
      this.hud.showToast(flavors[Math.floor(Math.random() * flavors.length)], '#38bdf8');
    }
  }

  private updateSideActivities(dt: number): void {
    if (this.activeSideMission) {
      this.updatePostStoryMission(dt);
    }
    if (this.allyVoiceCooldown > 0) {
      this.allyVoiceCooldown = Math.max(0, this.allyVoiceCooldown - dt);
    }
    this.updateDynamicWorldEvents(dt);

    if (this.taxiJob) {
      this.updateTaxiJob(dt);
    }

    if (this.streetRaceActive) {
      this.streetRaceTimer -= dt;
      if (this.streetRaceTimer <= 0) {
        this.streetRaceActive = false;
        this.hud.showToast('🏁 Стрит-рейсинг провален: время вышло!', '#ef4444');
      } else {
        const cp = this.streetRacePoints[this.streetRaceIdx];
        if (Math.hypot(this.player.x - cp.x, this.player.z - cp.z) < 11.0) {
          this.audio.playCheckpoint();
          this.streetRaceIdx++;
          if (this.streetRaceIdx >= this.streetRacePoints.length) {
            this.streetRaceActive = false;
            const prize = this.player.protagonist === 'danny' && this.player.specialActiveTimer > 0 ? 5000 : 2500;
            this.cash += prize;
            this.audio.playMissionComplete();
            this.hud.showToast(`🏆 ПОБЕДА В СТРИТ-РЕЙСИНГЕ! Приз +$${prize.toLocaleString('en-US')}!`, '#4ade80');
            this.saveProgress();
          }
        }
      }
    }

    if (this.vigilanteActive) {
      if (!this.player.vehicle || this.player.vehicle.type !== 'police') {
        this.stopSideActivities();
        this.hud.showToast('Патруль ДПС завершён (вы покинули патрульную машину)', '#94a3b8');
      } else if (this.vigilanteTargetCar && this.vigilanteTargetCar.destroyed) {
        const reward = 1200 + this.vigilanteLevel * 300;
        this.cash += reward;
        this.vigilanteLevel++;
        this.audio.playMissionComplete();
        this.hud.showToast(`🚓 Преступник обезврежен! Премия +$${reward} • Уровень ${this.vigilanteLevel}`, '#38bdf8');
        this.scene.remove(this.vigilanteTargetCar.rig.root);
        const idx = this.vehicles.indexOf(this.vigilanteTargetCar);
        if (idx >= 0) this.vehicles.splice(idx, 1);
        this.spawnNextVigilanteCriminal();
        this.saveProgress();
      }
    }
  }

  // ==========================================
  // INTERACTIVE 3D GYM WORKOUT SYSTEM (FREE REAL TRAINING ON ALL 4 MACHINES!)
  // ==========================================

  private getGymExerciseMeta(exercise: GymExerciseType, weightTier: 0 | 1 | 2): {
    title: string;
    actionLabel: string;
    metricLabel: string;
    weightLabel: string;
    startHint: string;
  } {
    if (exercise === 'bench') {
      const weights = ['60 кг (Лёгкий)', '100 кг (Средний)', '150 кг (Титан)'];
      return {
        title: '🏋️ ЖИМ ШТАНГИ ЛЁЖА',
        actionLabel: '💪 ЖАТЬ! [ПРОБЕЛ / ЛКМ]',
        metricLabel: 'ПОВТОРЫ',
        weightLabel: weights[weightTier],
        startHint: 'Быстро жми [ПРОБЕЛ] или [ЛКМ], чтобы выжать штангу вверх! [Q] — сменить вес',
      };
    }
    if (exercise === 'dumbbells') {
      const weights = ['16 кг (Разминка)', '28 кг (Памп)', '42 кг (Зверь)'];
      return {
        title: '💪 ГАНТЕЛИ НА БИЦЕПС',
        actionLabel: '💪 ПОДНЯТЬ! [ПРОБЕЛ / ЛКМ]',
        metricLabel: 'ПОВТОРЫ',
        weightLabel: weights[weightTier],
        startHint: 'Жми [ПРОБЕЛ] / [ЛКМ] — качай бицепсы и силу удара! [Q] — вес гантелей',
      };
    }
    if (exercise === 'treadmill') {
      const modes = ['Трусца', 'Кардио-темп', 'Спринт ×1.6'];
      return {
        title: '🏃 БЕГОВАЯ ДОРОЖКА',
        actionLabel: '🏃 БЕЖАТЬ! [ПРОБЕЛ / W]',
        metricLabel: 'ДИСТАНЦИЯ',
        weightLabel: modes[weightTier],
        startHint: 'Держи ритм [ПРОБЕЛ] / [W] / [ЛКМ] — сжигай живот в реальном времени!',
      };
    }
    const modes = ['Спарринг', 'Ринг-темп', 'Нокаут'];
    return {
      title: '🥊 БОКСЁРСКАЯ ГРУША',
      actionLabel: '🥊 УДАР! [ПРОБЕЛ / ЛКМ]',
      metricLabel: 'УДАРЫ',
      weightLabel: modes[weightTier],
      startHint: 'Бей комбо [ПРОБЕЛ] / [ЛКМ]: Джеб → Кросс → Хук → Апперкот!',
    };
  }

  private startGymWorkout(exercise: GymExerciseType): void {
    if (!this.interiors.isInside() || this.interiors.activeBuilding?.type !== 'gym') return;
    if (this.activeGymWorkout) {
      this.stopGymWorkout(true);
    }

    // Close gym menu modal if launched from Coach Dima
    if (this.mode === 'interior') {
      this.hud.closeInterior();
      this.setMode('playing');
    }
    this.exitPointerLock();
    this.keys.clear();
    this.mouseDown = false;
    this.gymWorkoutTimer = 0;

    const anchor = this.interiors.getGymStationAnchor(exercise);
    const defaultTier: 0 | 1 | 2 = this.player.muscle >= 65 ? 2 : this.player.muscle >= 30 ? 1 : 0;
    const meta = this.getGymExerciseMeta(exercise, defaultTier);

    this.activeGymWorkout = {
      exercise,
      returnX: this.player.x,
      returnZ: this.player.z,
      returnYaw: this.player.yaw,
      savedWeapon: this.player.weapon,
      anchor,
      weightTier: defaultTier,
      progress: exercise === 'treadmill' ? 0.25 : 0,
      visualProgress: 0,
      peakHoldTimer: 0,
      stamina: 100,
      exhausted: false,
      reps: 0,
      distanceAcc: 0,
      boxingAcc: 0,
      combo: 1,
      comboDecayTimer: 0,
      strikeIndex: 0,
      treadmillPace: exercise === 'treadmill' ? 0.3 : 0,
      muscleGained: 0,
      fatBurned: 0,
      feedback: meta.startHint,
      feedbackColor: '#6ee7b7',
    };

    // Put player on equipment, switch to bare-arm gym tank & equip matching 3D gear!
    this.player.selectWeapon('fists');
    this.player.setGymTankVisual(true);
    this.player.setBarbellWeightTier(defaultTier);
    this.player.setGymGear(
      exercise === 'bench'
        ? 'barbell'
        : exercise === 'dumbbells'
        ? 'dumbbells'
        : exercise === 'boxing'
        ? 'gloves'
        : 'none'
    );
    this.interiors.setGymMarkersVisible(false);
    if (exercise === 'bench') {
      this.interiors.setGymBenchBarbellVisible(false);
    }
    if (exercise === 'treadmill') {
      this.interiors.setGymTreadmillSpeed(2.0);
    }

    this.player.x = anchor.x;
    this.player.y = anchor.y;
    this.player.z = anchor.z;
    this.player.yaw = anchor.yaw;
    this.player.rootGroup.position.set(anchor.x, anchor.y, anchor.z);
    this.player.rootGroup.rotation.set(0, anchor.yaw, 0);

    this.audio.playUiClick();
    this.syncGymWorkoutHud();
  }

  private cycleGymWeight(): void {
    const w = this.activeGymWorkout;
    if (!w) return;
    w.weightTier = ((w.weightTier + 1) % 3) as 0 | 1 | 2;
    this.player.setBarbellWeightTier(w.weightTier);
    const meta = this.getGymExerciseMeta(w.exercise, w.weightTier);
    w.feedback = `⚖️ Режим: ${meta.weightLabel}!`;
    w.feedbackColor = '#38bdf8';
    this.audio.playUiClick();
    this.syncGymWorkoutHud();
  }

  private pumpGymWorkout(): void {
    const w = this.activeGymWorkout;
    if (!w || !this.player.alive) return;
    if (w.exhausted) {
      w.feedback = '😮‍💨 Дай мышцам 1 секунду передышки!';
      w.feedbackColor = '#fbbf24';
      this.syncGymWorkoutHud();
      return;
    }

    const tierMul = [0.85, 1.15, 1.55][w.weightTier];
    const musclePower = 1 + (this.player.muscle / 100) * 0.45;

    if (w.exercise === 'bench' || w.exercise === 'dumbbells') {
      if (w.peakHoldTimer > 0.04) return;
      const stepGain = [0.35, 0.27, 0.21][w.weightTier] * musclePower;
      const stamCost = [6.5, 9.5, 13.0][w.weightTier];
      w.progress = Math.min(1, w.progress + stepGain);
      w.stamina = Math.max(0, w.stamina - stamCost);
      this.screenShake = Math.max(this.screenShake, 0.045);

      if (w.progress >= 0.995) {
        w.progress = 1;
        w.peakHoldTimer = 0.2;
        w.reps += 1;
        w.strikeIndex += 1;
        w.combo = Math.min(3, w.comboDecayTimer > 0 ? w.combo + 1 : 1);
        w.comboDecayTimer = 4.6;
        const comboMul = 1 + (w.combo - 1) * 0.22;
        const dMus = (w.exercise === 'bench' ? 2.5 : 2.2) * tierMul * comboMul;
        const dFat = (w.exercise === 'bench' ? 1.0 : 0.85) * tierMul;
        const prevM = this.player.muscle;
        const prevF = this.player.fat;
        this.player.setPhysique(prevF - dFat, prevM + dMus);
        this.player.specialMeter = Math.min(100, this.player.specialMeter + 3.5);
        w.muscleGained += Math.max(0, this.player.muscle - prevM);
        w.fatBurned += Math.max(0, prevF - this.player.fat);

        this.audio.playPickup();
        this.screenShake = Math.max(this.screenShake, 0.14);
        this.particles.spawnBurst(
          this.player.x,
          w.exercise === 'bench' ? 1.15 : 1.24,
          this.player.z,
          0x10b981,
          10,
          2.2,
          0.14,
          2.6,
          0.34
        );
        w.feedback = `🔥 ПОВТОР #${w.reps}! +${dMus.toFixed(1)}% мышц (ПАМП ×${w.combo})`;
        w.feedbackColor = '#4ade80';
      } else {
        this.audio.playUiClick();
        w.feedback = w.exercise === 'bench' ? '💪 Выжимаем вверх! Ещё!' : '💪 Тяни на бицепс до пика!';
        w.feedbackColor = '#38bdf8';
      }

      if (w.stamina <= 0.5) {
        w.exhausted = true;
        w.feedback = '😮‍💨 Выносливость на нуле — передышка 1.5 сек!';
        w.feedbackColor = '#f97316';
      }
      this.syncGymWorkoutHud();
      return;
    }

    if (w.exercise === 'treadmill') {
      const paceBoost = [0.24, 0.28, 0.34][w.weightTier];
      w.treadmillPace = Math.min(1.35, w.treadmillPace + paceBoost);
      w.stamina = Math.max(0, w.stamina - (2.6 + w.weightTier * 1.1));
      if (w.stamina <= 0.5) {
        w.exhausted = true;
        w.feedback = '😮‍💨 Переведи дыхание на секунду!';
        w.feedbackColor = '#f97316';
      } else if (w.treadmillPace >= 0.72) {
        w.feedback = '🔥 ОПТИМАЛЬНЫЙ КАРДИО-ТЕМП — ЖИР ГОРИТ ×1.5!';
        w.feedbackColor = '#4ade80';
      } else {
        w.feedback = '🏃 Разгоняй темп бега! [ПРОБЕЛ / W]';
        w.feedbackColor = '#38bdf8';
      }
      this.syncGymWorkoutHud();
      return;
    }

    // Punching bag 4-strike combo!
    if (w.progress > 0.08 && w.progress < 0.52) return; // short punch cooldown
    w.strikeIndex = (w.strikeIndex + 1) % 4;
    w.progress = 0.01;
    w.reps += 1;
    w.boxingAcc += 1;
    w.combo = Math.min(3, w.comboDecayTimer > 0 ? w.combo + 1 : 1);
    w.comboDecayTimer = 2.8;
    w.stamina = Math.max(0, w.stamina - (5.5 + w.weightTier * 1.8));

    const strikeNames = ['ЛЕВЫЙ ДЖЕБ!', 'ПРАВЫЙ КРОСС!', 'МОЩНЫЙ ХУК!', 'ВЗРЫВНОЙ АППЕРКОТ!'];
    const isFinisher = w.strikeIndex === 3;
    const hitPower = (0.85 + w.weightTier * 0.32) * (isFinisher ? 1.45 : 1.0);
    const sideDir = w.strikeIndex === 2 ? 1.35 : w.strikeIndex === 3 ? -0.9 : 0.25;
    this.interiors.kickGymPunchingBag(hitPower, sideDir);
    this.audio.playWeaponSound('fists');
    this.screenShake = Math.max(this.screenShake, isFinisher ? 0.2 : 0.11);

    const hp = w.anchor.hitPoint;
    if (hp) {
      this.particles.spawnBurst(
        hp.x,
        hp.y,
        hp.z,
        isFinisher ? 0xfacc15 : 0xef4444,
        isFinisher ? 14 : 8,
        3.4,
        0.35,
        5,
        0.18
      );
    }

    if (w.boxingAcc >= 3 || isFinisher) {
      w.boxingAcc = 0;
      const comboMul = 1 + (w.combo - 1) * 0.22;
      const dMus = 1.9 * tierMul * comboMul;
      const dFat = 1.45 * tierMul;
      const prevM = this.player.muscle;
      const prevF = this.player.fat;
      this.player.setPhysique(prevF - dFat, prevM + dMus);
      this.player.specialMeter = Math.min(100, this.player.specialMeter + 5);
      w.muscleGained += Math.max(0, this.player.muscle - prevM);
      w.fatBurned += Math.max(0, prevF - this.player.fat);
      if (isFinisher) this.audio.playPickup();
      w.feedback = `🥊 ${strikeNames[w.strikeIndex]} +${dMus.toFixed(1)}% мышц, -${dFat.toFixed(1)}% жира!`;
      w.feedbackColor = isFinisher ? '#facc15' : '#4ade80';
    } else {
      w.feedback = `🥊 ${strikeNames[w.strikeIndex]} (Серия ×${w.combo})`;
      w.feedbackColor = '#fb7185';
    }

    if (w.stamina <= 0.5) {
      w.exhausted = true;
      w.feedback = '😮‍💨 Руки забились — передышка 1.5 сек!';
      w.feedbackColor = '#f97316';
    }
    this.syncGymWorkoutHud();
  }

  private stopGymWorkout(silent = false): void {
    const w = this.activeGymWorkout;
    if (!w) return;
    this.activeGymWorkout = null;

    this.interiors.setGymMarkersVisible(true);
    this.interiors.setGymBenchBarbellVisible(true);
    this.interiors.setGymTreadmillSpeed(0);
    this.player.setGymGear('none');
    this.player.setGymTankVisual(this.player.wearingGymTank);
    this.player.selectWeapon(w.savedWeapon);

    // Return player safely to standing floor next to the machine & reset body transforms
    this.player.x = w.returnX;
    this.player.y = 0;
    this.player.z = w.returnZ;
    this.player.yaw = w.returnYaw;
    this.player.rootGroup.position.set(w.returnX, 0, w.returnZ);
    this.player.rootGroup.rotation.set(0, w.returnYaw, 0);
    this.player.rig.body.position.set(0, 0, 0);
    this.player.rig.body.rotation.set(0, 0, 0);
    this.hud.updateGymWorkoutHud(null);

    if (!silent) {
      this.audio.playUiClick();
      if (w.muscleGained >= 0.4 || w.fatBurned >= 0.4) {
        const phys = this.player.getPhysiqueModifiers();
        const buffNote = phys.buffs.length > 0 ? ` • ${phys.buffs[0]}` : '';
        this.hud.showToast(
          `🏆 Подход завершён! +${w.muscleGained.toFixed(1)}% мышц, -${w.fatBurned.toFixed(1)}% живота${buffNote}`,
          '#10b981'
        );
        this.saveProgress();
      }
    }
  }

  private updateGymWorkout(dt: number): void {
    const w = this.activeGymWorkout;
    if (!w) return;

    // Keep player pinned cleanly on the station anchor
    this.player.x = w.anchor.x;
    this.player.y = w.anchor.y;
    this.player.z = w.anchor.z;
    this.player.yaw = w.anchor.yaw;
    this.player.rootGroup.position.set(w.anchor.x, w.anchor.y, w.anchor.z);
    this.player.rootGroup.rotation.set(0, w.anchor.yaw, 0);

    // Combo decay
    if (w.comboDecayTimer > 0) {
      w.comboDecayTimer = Math.max(0, w.comboDecayTimer - dt);
      if (w.comboDecayTimer === 0) w.combo = 1;
    }

    // Stamina recovery (pauses smoothly for ~1.4s when exhausted!)
    const stamRegen = w.exhausted ? 28 : 19;
    w.stamina = Math.min(100, w.stamina + stamRegen * dt);
    if (w.exhausted && w.stamina >= 40) {
      w.exhausted = false;
      w.feedback = '💪 Силы восстановились — жми дальше!';
      w.feedbackColor = '#6ee7b7';
    }

    let pose: 'gym_bench' | 'gym_dumbbells' | 'gym_treadmill' | 'gym_boxing' = 'gym_bench';
    let strain = 0;

    if (w.exercise === 'bench' || w.exercise === 'dumbbells') {
      pose = w.exercise === 'bench' ? 'gym_bench' : 'gym_dumbbells';
      if (w.peakHoldTimer > 0) {
        w.peakHoldTimer = Math.max(0, w.peakHoldTimer - dt);
        if (w.peakHoldTimer === 0) {
          w.progress = 0; // smoothly lower weight back down for next rep!
        }
      } else if (w.progress > 0) {
        // Real gravity resistance pulls the heavy weight smoothly back down if player stops pressing!
        const gravityPull = [0.28, 0.42, 0.56][w.weightTier];
        w.progress = Math.max(0, w.progress - gravityPull * dt);
      }
      const smoothRate = w.peakHoldTimer > 0 ? 18 : 10.5;
      w.visualProgress += (w.progress - w.visualProgress) * Math.min(1, dt * smoothRate);
      strain = w.weightTier * 0.45 + (1 - w.stamina / 100) * 0.4;
    } else if (w.exercise === 'treadmill') {
      pose = 'gym_treadmill';
      // Holding W gently sustains jogging; tapping Space/LMB sprints!
      if (!w.exhausted && (this.keys.has('KeyW') || this.keys.has('ArrowUp'))) {
        w.treadmillPace = Math.min(0.95, w.treadmillPace + dt * 0.62);
      }
      w.treadmillPace = Math.max(0.18, w.treadmillPace - dt * 0.42);
      w.visualProgress += (w.treadmillPace - w.visualProgress) * Math.min(1, dt * 7);
      w.progress = Math.min(1, w.treadmillPace / 1.25);
      this.interiors.setGymTreadmillSpeed(w.visualProgress * 10);

      // Accumulate real distance & burn belly fat every 10 meters!
      const metersPerSec = w.visualProgress * 5.6;
      w.distanceAcc += metersPerSec * dt;
      w.reps = Math.floor(w.reps + metersPerSec * dt * 0); // keep reps synced cleanly below
      if (w.distanceAcc >= 10) {
        w.distanceAcc -= 10;
        w.reps += 10;
        const zoneMul = w.treadmillPace >= 0.72 ? 1.45 : 1.0;
        const tierMul = [0.85, 1.15, 1.5][w.weightTier];
        const dFat = 2.6 * zoneMul * tierMul;
        const dMus = 0.65 * tierMul;
        const prevM = this.player.muscle;
        const prevF = this.player.fat;
        this.player.setPhysique(prevF - dFat, prevM + dMus);
        this.player.specialMeter = Math.min(100, this.player.specialMeter + 4.5);
        w.muscleGained += Math.max(0, this.player.muscle - prevM);
        w.fatBurned += Math.max(0, prevF - this.player.fat);
        w.combo = w.treadmillPace >= 0.72 ? Math.min(3, w.combo + 1) : 1;
        w.comboDecayTimer = 4.0;
        this.audio.playPickup();
        this.particles.spawnBurst(this.player.x, 1.35, this.player.z, 0x38bdf8, 8, 2.2, 0.14, 2.6, 0.32);
        w.feedback = `🔥 ${w.reps} м! -${dFat.toFixed(1)}% живота, +${dMus.toFixed(1)}% мышц!`;
        w.feedbackColor = '#38bdf8';
      }
    } else {
      pose = 'gym_boxing';
      if (w.progress > 0) {
        w.progress += dt * 4.4;
        if (w.progress >= 1) w.progress = 0;
      }
      w.visualProgress = w.progress;
    }

    this.player.rig.animate(
      dt,
      w.exercise === 'treadmill' ? w.visualProgress * 8 : 0,
      false,
      0,
      pose,
      w.visualProgress,
      strain,
      w.strikeIndex
    );
    this.syncGymWorkoutHud();
  }

  private syncGymWorkoutHud(): void {
    const w = this.activeGymWorkout;
    if (!w) {
      this.hud.updateGymWorkoutHud(null);
      return;
    }
    const meta = this.getGymExerciseMeta(w.exercise, w.weightTier);
    const metricVal =
      w.exercise === 'treadmill'
        ? `${w.reps + Math.floor(w.distanceAcc)} м`
        : `${w.reps}`;
    this.hud.updateGymWorkoutHud({
      active: true,
      exercise: w.exercise,
      title: meta.title,
      actionLabel: meta.actionLabel,
      metricLabel: meta.metricLabel,
      metricValue: metricVal,
      progress: w.exercise === 'boxing' ? Math.min(1, w.boxingAcc / 3) : w.visualProgress,
      stamina: w.stamina,
      exhausted: w.exhausted,
      combo: w.combo,
      weightLabel: meta.weightLabel,
      muscle: this.player.muscle,
      fat: this.player.fat,
      muscleGained: w.muscleGained,
      fatBurned: w.fatBurned,
      feedback: w.feedback,
      feedbackColor: w.feedbackColor,
    });
  }

  private updatePlayerOnFoot(dt: number): void {
    // 0. Interactive 3D Gym Workout takes full body & animation control!
    if (this.activeGymWorkout) {
      this.updateGymWorkout(dt);
      return;
    }

    // 1. Multi-stage Animated Carjacking Sequence takes full body control
    if (this.carjackState) {
      this.updateCarjackSequence(dt);
      return;
    }

    const insideRoom = this.interiors.isInside();
    this.waterWarnCooldown = Math.max(0, this.waterWarnCooldown - dt);

    // Failsafe: if player ever gets stranded on open ocean water on foot, wash safely back to nearest shore/pier!
    if (!insideRoom && this.world.isInWater(this.player.x, this.player.z)) {
      const shore = this.world.findNearestLand(this.player.x, this.player.z);
      this.particles.spawnBurst(this.player.x, 0.25, this.player.z, 0xe0f2fe, 10, 5.5, 0.45, 9, 0.35);
      this.player.x = shore.x;
      this.player.z = shore.z;
      if (this.waterWarnCooldown <= 0) {
        this.waterWarnCooldown = 3.5;
        this.hud.showToast('🌊 Прибой вынес вас обратно на берег! Для океана нужен катер-субмарина «Нептун-7».', '#38bdf8');
      }
    }

    // 2. High-Speed Vehicle Bailout Tumble & Recovery!
    if (this.player.bailoutTimer > 0) {
      this.player.bailoutTimer = Math.max(0, this.player.bailoutTimer - dt);
      const prog = 1 - this.player.bailoutTimer / Math.max(0.01, this.player.bailoutDuration);
      if (prog < 0.68) {
        const col = this.world.resolveCircleCollision(
          this.player.x + this.player.bailoutVx * dt,
          this.player.z + this.player.bailoutVz * dt,
          0.55
        );
        if (!this.world.isInWater(col.x, col.z)) {
          this.player.x = col.x;
          this.player.z = col.z;
        } else {
          this.player.bailoutVx *= -0.2;
          this.player.bailoutVz *= -0.2;
        }
        this.player.bailoutVx *= Math.pow(0.16, dt);
        this.player.bailoutVz *= Math.pow(0.16, dt);
      }
      this.syncPlayerGround(dt);
      this.player.rootGroup.rotation.y = this.player.yaw;
      this.player.rig.animate(dt, 0, false, 0, 'tumble', prog);
      return;
    }

    // 3. Tactical 360° Combat Dodge Roll!
    if (this.player.dodgeRollTimer > 0) {
      this.player.dodgeRollTimer = Math.max(0, this.player.dodgeRollTimer - dt);
      const prog = 1 - this.player.dodgeRollTimer / Math.max(0.01, this.player.dodgeRollDuration);
      const rollSpd = 12.6 * (1 - prog * 0.32);
      const nx = this.player.x + this.player.dodgeDirX * rollSpd * dt;
      const nz = this.player.z + this.player.dodgeDirZ * rollSpd * dt;
      const col = insideRoom
        ? this.interiors.resolveCollision(nx, nz, 0.5)
        : this.world.resolveCircleCollision(nx, nz, 0.55);
      if (insideRoom || !this.world.isInWater(col.x, col.z)) {
        this.player.x = col.x;
        this.player.z = col.z;
      }
      this.syncPlayerGround(dt);
      this.player.rootGroup.rotation.y = this.player.yaw;
      this.player.rig.animate(dt, 0, false, 0, 'roll', prog);
      return;
    }

    let forward = 0;
    let strafe = 0;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) forward += 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) forward -= 1;
    if (this.keys.has('KeyA')) strafe += 1;
    if (this.keys.has('KeyD')) strafe -= 1;
    if (Math.abs(this.touchMoveY) > 0.12) forward -= this.touchMoveY;
    if (Math.abs(this.touchMoveX) > 0.12) strafe -= this.touchMoveX;

    const sprinting =
      this.keys.has('ShiftLeft') ||
      this.keys.has('ShiftRight') ||
      this.touchNitro ||
      Math.hypot(this.touchMoveX, this.touchMoveY) > 0.86;
    const phys = this.player.getPhysiqueModifiers();
    const jumpBoost = this.player.jumpTimer > 0.08 ? 1.12 * phys.jumpMul : 1.0;
    const moveSpd = (insideRoom ? (sprinting ? 6.6 : 4.5) : sprinting ? 9.8 : 5.7) * jumpBoost * phys.speedMul;

    let speed = 0;
    if (forward !== 0 || strafe !== 0) {
      const len = Math.hypot(forward, strafe);
      const nf = forward / len;
      const ns = strafe / len;

      const fwdX = Math.sin(this.camYaw);
      const fwdZ = Math.cos(this.camYaw);
      const leftX = Math.cos(this.camYaw);
      const leftZ = -Math.sin(this.camYaw);

      const vx = (fwdX * nf + leftX * ns) * moveSpd;
      const vz = (fwdZ * nf + leftZ * ns) * moveSpd;

      const col = insideRoom
        ? this.interiors.resolveCollision(this.player.x + vx * dt, this.player.z + vz * dt, 0.5)
        : this.world.resolveCircleCollision(this.player.x + vx * dt, this.player.z + vz * dt, 0.55);
      if (insideRoom || !this.world.isInWater(col.x, col.z)) {
        this.player.x = col.x;
        this.player.z = col.z;
        speed = moveSpd;
      } else {
        // Smooth shoreline sliding: allow walking parallel to the water edge, but never stepping out onto water!
        const tryX = this.world.resolveCircleCollision(this.player.x + vx * dt, this.player.z, 0.55);
        const tryZ = this.world.resolveCircleCollision(this.player.x, this.player.z + vz * dt, 0.55);
        let slid = false;
        if (!this.world.isInWater(tryX.x, tryX.z) && Math.abs(tryX.x - this.player.x) > 0.001) {
          this.player.x = tryX.x;
          this.player.z = tryX.z;
          slid = true;
        } else if (!this.world.isInWater(tryZ.x, tryZ.z) && Math.abs(tryZ.z - this.player.z) > 0.001) {
          this.player.x = tryZ.x;
          this.player.z = tryZ.z;
          slid = true;
        }
        speed = slid ? moveSpd * 0.72 : 0;
        if (Math.random() < dt * 8) {
          this.particles.spawnSmoke(col.x, 0.1, col.z, 0xe0f2fe, 0.45, 0.3);
        }
        if (this.waterWarnCooldown <= 0) {
          this.waterWarnCooldown = 3.5;
          this.hud.showToast(
            '🌊 Глубокий океан! Пешком по воде не пройти — используйте мост или субмарину-катер «Нептун-7» у пирса!',
            '#38bdf8'
          );
        }
      }

      const targetYaw = this.mouseDown ? this.camYaw : Math.atan2(vx, vz);
      this.player.yaw += normalizeAngle(targetYaw - this.player.yaw) * Math.min(1, dt * 14);
    } else if (this.mouseDown || this.player.weapon !== 'fists') {
      this.player.yaw += normalizeAngle(this.camYaw - this.player.yaw) * Math.min(1, dt * 10);
    }

    if (this.mouseDown && WEAPONS[this.player.weapon].automatic) {
      this.tryPlayerFire();
    }

    // Active sprinting gradually burns excess belly fat! High fat also shows heavy panting!
    if (sprinting && speed > 3.5 && this.player.fat > 5) {
      this.sprintFatBurnAcc += dt * 0.48;
      if (this.sprintFatBurnAcc >= 1.0) {
        const burned = Math.floor(this.sprintFatBurnAcc);
        this.sprintFatBurnAcc -= burned;
        this.player.setPhysique(this.player.fat - burned, this.player.muscle);
      }
      if (this.player.fat >= 70 && Math.random() < dt * 2.2) {
        this.particles.spawnSmoke(this.player.x, 1.48, this.player.z, 0xe2e8f0, 0.25, 0.35);
      }
    }

    // Determine active animation pose (Jump / Reload / Gym Workout / 1★ Hands-Up Surrender / Idle-Locomotion)
    let pose: IdlePose = 'idle';
    let animProg = 0;
    if (this.gymWorkoutTimer > 0) {
      this.gymWorkoutTimer = Math.max(0, this.gymWorkoutTimer - dt);
      if (speed > 0.8) this.gymWorkoutTimer = 0;
      else pose = 'gym_workout';
    }
    if (this.player.jumpTimer > 0) {
      const prevJump = this.player.jumpTimer;
      this.player.jumpTimer = Math.max(0, this.player.jumpTimer - dt);
      pose = 'jump';
      animProg = 1 - this.player.jumpTimer / Math.max(0.01, this.player.jumpDuration);
      if (prevJump > 0 && this.player.jumpTimer === 0) {
        this.particles.spawnSmoke(this.player.x, this.player.y + 0.14, this.player.z, 0xcbd5e1, 0.42, 0.22);
      }
    } else if (this.player.reloadTimer > 0) {
      this.player.reloadTimer = Math.max(0, this.player.reloadTimer - dt);
      pose = 'reload';
      animProg = 1 - this.player.reloadTimer / Math.max(0.01, this.player.reloadDuration);
    } else if (this.arrestTimer > 0.15 && speed < 0.2) {
      pose = 'surrender';
    }

    this.syncPlayerGround(dt);
    this.player.rootGroup.rotation.y = this.player.yaw;
    const activeCombo = (this.player.comboStep + 2) % 3;
    this.player.rig.animate(
      dt,
      speed,
      this.player.weapon !== 'fists' && pose !== 'surrender',
      this.player.punchTimer,
      pose,
      animProg,
      Math.min(1, this.player.recoilTimer * 6.5),
      activeCombo
    );
  }

  private updatePlayerDriving(dt: number): void {
    const v = this.player.vehicle!;
    if (v.waterlogged) {
      this.player.exitVehicle(this.world);
      this.particles.spawnBurst(v.x, 0.25, v.z, 0xe0f2fe, 14, 6.5, 0.5, 10, 0.4);
      this.audio.playCrash(0.45);
      this.hud.showToast(
        '🌊 Машина утонула! По океану ходит только субмарина-катер «Нептун-7» (пришвартована у пирсов)!',
        '#38bdf8'
      );
      return;
    }
    if (v.destroyed) {
      this.player.exitVehicle(this.world);
      return;
    }

    let throttle = 0;
    let steer = 0;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) throttle += 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) throttle -= 1;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) steer += 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) steer -= 1;
    if (Math.abs(this.touchMoveY) > 0.12) throttle = THREE.MathUtils.clamp(throttle - this.touchMoveY, -1, 1);
    if (Math.abs(this.touchMoveX) > 0.12) steer = THREE.MathUtils.clamp(steer - this.touchMoveX, -1, 1);

    const handbrake = this.keys.has('Space');
    const nitro = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight') || this.touchNitro;

    let verticalInput = 0;
    if (v.spec.canFly || v.spec.isAquatic) {
      if (this.keys.has('Space')) verticalInput += 1;
      if (
        this.keys.has('KeyX') ||
        this.keys.has('KeyC') ||
        this.keys.has('ControlLeft') ||
        this.keys.has('ControlRight')
      ) {
        verticalInput -= 1;
      }
    }

    v.driveWithControls(
      dt,
      throttle,
      steer,
      handbrake,
      nitro,
      this.world,
      this.particles,
      (intensity) => {
        this.audio.playCrash(intensity);
        this.screenShake = Math.max(this.screenShake, intensity * 0.4);
      },
      verticalInput
    );

    // Stunt Ramp Airtime Landing Bonus!
    if (v.justLandedAirTime > 0.65) {
      const airSec = v.justLandedAirTime.toFixed(1);
      const bonus = Math.min(1200, Math.round(250 + v.justLandedAirTime * 220));
      this.cash += bonus;
      this.audio.playPickup();
      this.screenShake = Math.max(this.screenShake, 0.25);
      this.hud.showToast(`🚀 БЕЗУМНЫЙ ПРЫЖОК! ${airSec}с в воздухе (+$${bonus})`, '#f59e0b');
      v.justLandedAirTime = 0;
    }

    this.player.x = v.x;
    this.player.y = v.y;
    this.player.z = v.z;
    this.player.yaw = v.yaw;

    // Visible seated rider leaning dynamically into turns on open motorcycles («Вайпер-900»)!
    if (v.spec.isMoto) {
      if (v.rig.motoRider) v.rig.motoRider.root.visible = false;
      this.player.rootGroup.visible = true;
      const sinY = Math.sin(v.yaw);
      const cosY = Math.cos(v.yaw);
      // Anchor pelvis directly over the black saddle (local z = -0.27, seat top y = 0.95)
      this.player.rootGroup.position.set(v.x - sinY * 0.27, v.y + 0.21, v.z - cosY * 0.27);
      this.player.rootGroup.rotation.order = 'YXZ';
      this.player.rootGroup.rotation.set(v.rig.root.rotation.x, v.yaw, v.rig.root.rotation.z);
      this.player.rig.root.rotation.z = v.rig.bodyGroup.rotation.z;
      this.player.rig.animate(dt, 0, false, 0, 'bike_ride', steer);
    }

    if (!this.isDraggingCamera && Math.abs(v.speed) > 1.5) {
      const targetCam = v.speed >= -0.5 ? v.yaw : v.yaw + Math.PI;
      this.camYaw += normalizeAngle(targetCam - this.camYaw) * Math.min(1, dt * 4.2);
    }

    if (v.y < 2.0 && Math.abs(v.speed) > 8.5) {
      for (const a of this.actors) {
        if (!a.alive) continue;
        if (Math.hypot(a.x - v.x, a.z - v.z) < v.getRadius() + 0.6) {
          this.hitActor(a, Math.abs(v.speed) * 4.2);
          this.audio.playCrash(0.45);
        }
      }
      for (const p of this.explosives) {
        if (p.destroyed) continue;
        if (Math.hypot(p.x - v.x, p.z - v.z) < v.getRadius() + 1.4) {
          this.damageExplosive(p, 160);
        }
      }
    }
  }

  private updateVehicles(dt: number): void {
    const insideRoom = this.interiors.isInside();
    const goalX = this.wantedPhase === 'searching' && this.lastKnownPos ? this.lastKnownPos.x : this.player.x;
    const goalZ = this.wantedPhase === 'searching' && this.lastKnownPos ? this.lastKnownPos.z : this.player.z;
    const goalVx = this.player.vehicle ? this.player.vehicle.vx : 0;
    const goalVz = this.player.vehicle ? this.player.vehicle.vz : 0;

    const vehCullSq = this.vehCullDist * this.vehCullDist;
    const px = insideRoom ? this.interiors.returnPos.x : this.player.x;
    const pz = insideRoom ? this.interiors.returnPos.z : this.player.z;
    const guestMirror = this.mp.isGuestMirrorMode();
    const fogBoost =
      this.world.weather === 'fog'
        ? 0.9
        : this.world.weather === 'storm'
        ? 0.85
        : this.world.weather === 'rain'
        ? 0.55
        : 0;

    if (this.player.vehicle) {
      this.lastHeadlightVehicle = this.player.vehicle;
    }

    for (let vi = 0; vi < this.vehicles.length; vi++) {
      const v = this.vehicles[vi];
      const isPlayerCar = v === this.player.vehicle;
      const isRecentPlayerCar =
        !isPlayerCar &&
        v === this.lastHeadlightVehicle &&
        !v.destroyed &&
        Math.hypot(v.x - px, v.z - pz) < 42;
      const forcedMode =
        isPlayerCar || isRecentPlayerCar ? this.customHeadlightsMode : 'auto';

      if (isPlayerCar) {
        v.rig.root.visible = true;
        v.setHeadlights(this.world.nightFactor, { forcedMode, fogBoost, isPlayerCar: true });
        continue;
      }

      // In Guest Mirror Mode, hide independent local AI cars (except cars claimed/driven by Guest) — Guest renders Host's shared police & traffic!
      if (guestMirror && !this.guestClaimedVehicleIds.has(v.id)) {
        if (v.rig.root.visible) v.rig.root.visible = false;
        continue;
      }

      const dSq = (v.x - px) * (v.x - px) + (v.z - pz) * (v.z - pz);
      const isImportant =
        v.role === 'police' ||
        v.role === 'mission_target' ||
        v.role === 'mission_ally' ||
        v.role === 'syndicate_chase' ||
        v.role === 'boss' ||
        v.role === 'vigilante_target';

      // Distance-based GPU visibility culling & AI LOD throttling for far-away traffic/parked cars!
      if (!isImportant && dSq > vehCullSq) {
        if (v.rig.root.visible) v.rig.root.visible = false;
        if (v.role === 'traffic' && (vi + this.frameCounter) % 3 === 0) {
          v.updateTrafficAI(dt * 3, this.world, this.particles, this.vehicles, this.player.x, this.player.z);
        }
        continue;
      }
      if (!v.rig.root.visible) v.rig.root.visible = true;
      v.setHeadlights(this.world.nightFactor, {
        forcedMode,
        fogBoost,
        isPlayerCar: isRecentPlayerCar,
      });

      // Freeze traffic/police vehicle AI while player is actively yanking open its door!
      if (this.carjackState && this.carjackState.vehicle === v) {
        v.driveWithControls(dt, 0, 0, true, false, this.world, this.particles);
        continue;
      }

      if (v.role === 'traffic' || v.role === 'vigilante_target') {
        const footPlayerX = this.player.vehicle ? 9999 : this.player.x;
        const footPlayerZ = this.player.vehicle ? 9999 : this.player.z;
        v.updateTrafficAI(
          dt,
          this.world,
          this.particles,
          this.vehicles,
          footPlayerX,
          footPlayerZ,
          this.actors,
          (honker) => {
            if (insideRoom) return;
            const hd = Math.hypot(honker.x - px, honker.z - pz);
            if (hd < 42) {
              this.audio.playTrafficHorn(Math.max(0.1, 1 - hd / 42));
            }
          }
        );
      } else if (v.role === 'police' && this.wantedLevel > 0) {
        v.sirenActive = true;
        const speedCap = v.type === 'swat' ? 16 + this.wantedLevel * 1.1 : 19 + this.wantedLevel * 1.35;
        const { wantsDisembark } = v.updateSmartPoliceAI(
          dt,
          insideRoom && this.lastKnownPos ? this.lastKnownPos.x : goalX,
          insideRoom && this.lastKnownPos ? this.lastKnownPos.z : goalZ,
          insideRoom ? 0 : goalVx,
          insideRoom ? 0 : goalVz,
          !this.player.vehicle,
          this.wantedPhase === 'pursuit' && !insideRoom,
          this.world,
          this.particles,
          speedCap
        );
        if (wantsDisembark && !insideRoom) {
          this.deployPoliceCrewFromVehicle(v);
        }
      } else if (v.role === 'police' && this.wantedLevel === 0 && !v.isRoadblockCar && v.hasNpcDriver) {
        // Calm road patrol obeying traffic lights, lanes & pedestrians when no crime is active!
        v.sirenActive = false;
        const footPlayerX = this.player.vehicle ? 9999 : this.player.x;
        const footPlayerZ = this.player.vehicle ? 9999 : this.player.z;
        v.updateTrafficAI(dt, this.world, this.particles, this.vehicles, footPlayerX, footPlayerZ, this.actors);
      } else if (v.role === 'syndicate_chase') {
        v.updatePursuitAI(dt, this.player.x, this.player.z, this.world, this.particles, 29);
      } else if (v.role === 'boss') {
        v.updateWaypointAI(dt, this.world, this.particles, 21);
        this.updateBossCarTurret(v, dt);
      } else {
        v.driveWithControls(dt, 0, 0, true, false, this.world, this.particles);
      }
    }

    for (let i = 0; i < this.vehicles.length; i++) {
      const a = this.vehicles[i];
      const aVis = a.rig.root.visible;
      for (let j = i + 1; j < this.vehicles.length; j++) {
        const b = this.vehicles[j];
        if (!aVis && !b.rig.root.visible) continue;
        if (Math.abs(a.y - b.y) > 2.4) continue;
        const dx = b.x - a.x;
        if (dx > 9 || dx < -9) continue;
        const dz = b.z - a.z;
        if (dz > 9 || dz < -9) continue;
        const dist = Math.hypot(dx, dz);
        const minDist = a.getRadius() + b.getRadius();
        if (dist < minDist && dist > 0.001) {
          const overlap = (minDist - dist) * 0.52;
          const nx = dx / dist;
          const nz = dz / dist;
          a.x -= nx * overlap;
          a.z -= nz * overlap;
          b.x += nx * overlap;
          b.z += nz * overlap;

          const relVx = a.vx - b.vx;
          const relVz = a.vz - b.vz;
          const impact = Math.abs(relVx * nx + relVz * nz);
          if (impact > 4.5) {
            const impulse = impact * 0.52;
            a.vx -= nx * impulse;
            a.vz -= nz * impulse;
            b.vx += nx * impulse;
            b.vz += nz * impulse;

            const dmgToA = (b === this.player.vehicle ? 2.8 : 1.0) * impact;
            const dmgToB = (a === this.player.vehicle ? 2.8 : 1.0) * impact;
            if (a.applyDamage(dmgToA)) this.triggerExplosion(a.x, a.z, 1.3);
            if (b.applyDamage(dmgToB)) this.triggerExplosion(b.x, b.z, 1.3);

            if (a === this.player.vehicle || b === this.player.vehicle) {
              this.audio.playCrash(Math.min(1, impact / 18));
              this.screenShake = Math.max(this.screenShake, Math.min(0.45, impact / 32));
              this.particles.spawnBurst((a.x + b.x) * 0.5, a.y + 0.9, (a.z + b.z) * 0.5, 0xfbbf24, 6, 7, 0.35, 11, 0.3);
              const npcCar = a === this.player.vehicle ? b : a;
              if (npcCar.role === 'traffic' && impact > 7) {
                npcCar.triggerPanic(4.5);
                this.audio.playTrafficHorn(0.85);
              }
              if ((a.role === 'police' || b.role === 'police') && !this.vigilanteActive) {
                this.addCrime(1, 'ДТП с патрульным автомобилем — патруль требует остановки!', false);
              }
            }
          }
        }
      }
    }

    this.syncPlayerHeadlightSpots(insideRoom);
  }

  private disablePlayerHeadlightSpots(): void {
    this.playerHeadlightL.intensity = 0;
    this.playerHeadlightR.intensity = 0;
    this.playerHeadlightFill.intensity = 0;
  }

  private syncPlayerHeadlightSpots(insideRoom: boolean): void {
    if (insideRoom || this.mode !== 'playing') {
      this.disablePlayerHeadlightSpots();
      return;
    }

    // Real-time SpotLights follow the active player car (or the recently parked player car if player stands nearby!)
    let srcCar: Vehicle | null = this.player.vehicle;
    if (!srcCar && this.lastHeadlightVehicle && !this.lastHeadlightVehicle.destroyed) {
      const dist = Math.hypot(this.lastHeadlightVehicle.x - this.player.x, this.lastHeadlightVehicle.z - this.player.z);
      if (dist < 42 && this.lastHeadlightVehicle.headlightState !== 'off') {
        srcCar = this.lastHeadlightVehicle;
      }
    }

    if (!srcCar || srcCar.destroyed || srcCar.headlightState === 'off' || srcCar.lastHeadlightStrength <= 0.02) {
      this.disablePlayerHeadlightSpots();
      return;
    }

    const hr = srcCar.rig.headlightRig;
    const high = srcCar.headlightState === 'high';
    const strength = srcCar.lastHeadlightStrength;
    const fwdX = Math.sin(srcCar.yaw);
    const fwdZ = Math.cos(srcCar.yaw);
    const rightX = Math.cos(srcCar.yaw);
    const rightZ = -Math.sin(srcCar.yaw);
    const pitch = srcCar.rig.bodyGroup.rotation.x;

    // Position lamps cleanly at the actual 3D headlight lenses of the current vehicle
    const mountDist = hr.mountZ + 0.14;
    const mountY = srcCar.y + hr.mountY + 0.08;
    const aimDist = high ? 34 : 20;
    const baseAimY = high ? srcCar.y + hr.mountY * 0.72 : Math.max(0.05, srcCar.y + 0.12);
    const aimY = Math.max(-0.5, baseAimY - Math.sin(pitch) * aimDist * 0.55);

    const lightDist = high ? 86 : 58;
    const lightAngle = high ? 0.52 : 0.6;
    const lightPenumbra = high ? 0.66 : 0.8;
    const useSingleSpot =
      hr.isSingle ||
      this.settings.graphicsQuality === 'ultra_fps' ||
      this.settings.graphicsQuality === 'low' ||
      this.autoBloomDisabled;
    const perLampIntensity = (high ? 64 : 36) * strength * (useSingleSpot ? 1.5 : 1.0);

    this.playerHeadlightL.color.setHex(hr.tintHex);
    this.playerHeadlightL.distance = lightDist;
    this.playerHeadlightL.angle = lightAngle;
    this.playerHeadlightL.penumbra = lightPenumbra;
    this.playerHeadlightL.intensity = perLampIntensity;

    if (useSingleSpot) {
      const lx = srcCar.x + fwdX * mountDist;
      const lz = srcCar.z + fwdZ * mountDist;
      this.playerHeadlightL.position.set(lx, mountY, lz);
      this.playerHeadlightL.target.position.set(lx + fwdX * aimDist, aimY, lz + fwdZ * aimDist);
      this.playerHeadlightL.target.updateMatrixWorld();
      this.playerHeadlightR.intensity = 0;
    } else {
      const off = hr.offsetX;
      const spread = high ? 1.85 : 2.35;
      // Left lamp
      const lx = srcCar.x + fwdX * mountDist - rightX * off;
      const lz = srcCar.z + fwdZ * mountDist - rightZ * off;
      this.playerHeadlightL.position.set(lx, mountY, lz);
      this.playerHeadlightL.target.position.set(
        lx + fwdX * aimDist - rightX * spread,
        aimY,
        lz + fwdZ * aimDist - rightZ * spread
      );
      this.playerHeadlightL.target.updateMatrixWorld();

      // Right lamp
      const rx = srcCar.x + fwdX * mountDist + rightX * off;
      const rz = srcCar.z + fwdZ * mountDist + rightZ * off;
      this.playerHeadlightR.color.setHex(hr.tintHex);
      this.playerHeadlightR.distance = lightDist;
      this.playerHeadlightR.angle = lightAngle;
      this.playerHeadlightR.penumbra = lightPenumbra;
      this.playerHeadlightR.intensity = perLampIntensity;
      this.playerHeadlightR.position.set(rx, mountY, rz);
      this.playerHeadlightR.target.position.set(
        rx + fwdX * aimDist + rightX * spread,
        aimY,
        rz + fwdZ * aimDist + rightZ * spread
      );
      this.playerHeadlightR.target.updateMatrixWorld();
    }

    // Soft local fill light right in front of the front bumper so the road 0-8m ahead has smooth illumination
    this.playerHeadlightFill.color.setHex(hr.tintHex);
    this.playerHeadlightFill.distance = high ? 18 : 14;
    this.playerHeadlightFill.intensity = (high ? 11.5 : 7.5) * strength;
    this.playerHeadlightFill.position.set(
      srcCar.x + fwdX * (mountDist + 2.8),
      srcCar.y + Math.max(0.95, hr.mountY + 0.2),
      srcCar.z + fwdZ * (mountDist + 2.8)
    );
  }

  private deployPoliceCrewFromVehicle(v: Vehicle): void {
    const diff = this.getDifficultyConfig();
    const maxFootPolice = diff.id === 'expert' ? 12 : diff.id === 'hard' ? 8 : 4;
    const aliveFootPolice = this.actors.filter((a) => a.alive && a.role === 'police').length;
    if (aliveFootPolice >= maxFootPolice || v.policeCrewCount <= 0) return;

    const isSwatVan = v.type === 'swat';
    const perDeploy = diff.id === 'expert' ? (isSwatVan ? 3 : 2) : isSwatVan ? 2 : 1;
    const toDeploy = Math.min(v.policeCrewCount, perDeploy, maxFootPolice - aliveFootPolice);
    v.policeCrewCount -= toDeploy;
    v.policeDisembarkCooldown = diff.id === 'expert' ? 12 : 20;

    const rightX = Math.cos(v.yaw);
    const rightZ = -Math.sin(v.yaw);
    const backX = -Math.sin(v.yaw);
    const backZ = -Math.cos(v.yaw);
    for (let k = 0; k < toDeploy; k++) {
      const side = k % 2 === 0 ? 1 : -1;
      const offset = 2.4 + Math.floor(k / 2) * 1.4;
      // Try preferred side, opposite side, then behind trunk so officers NEVER disembark into ocean water!
      const tries: [number, number][] = [
        [v.x + rightX * side * offset, v.z + rightZ * side * offset],
        [v.x - rightX * side * offset, v.z - rightZ * side * offset],
        [v.x + backX * (3.2 + k * 0.9), v.z + backZ * (3.2 + k * 0.9)],
      ];
      let chosen: { x: number; z: number } | null = null;
      for (const [tx, tz] of tries) {
        const c = this.world.resolveCircleCollision(tx, tz, 0.65);
        if (this.world.isOnSolidLand(c.x, c.z)) {
          chosen = { x: c.x, z: c.z };
          break;
        }
      }
      if (!chosen) continue;
      const weapon: WeaponId = isSwatVan
        ? 'smg'
        : this.wantedLevel >= 3
        ? 'smg'
        : 'pistol';
      const officer = this.spawnActor(
        'police',
        chosen.x,
        chosen.z,
        weapon,
        isSwatVan ? 100 : 60,
        undefined,
        undefined,
        isSwatVan ? 'swat' : 'police'
      );
      officer.yaw = Math.atan2(this.player.x - officer.x, this.player.z - officer.z);
    }

    if (isSwatVan) {
      this.pushPoliceDispatch('СВАТ', 'Отряд спецназа вышел из броневика.');
    }
  }

  private updateActors(dt: number): void {
    const policeContext = {
      phase: this.wantedPhase,
      lkpX: this.lastKnownPos ? this.lastKnownPos.x : this.player.x,
      lkpZ: this.lastKnownPos ? this.lastKnownPos.z : this.player.z,
      lethalAllowed: this.policeLethalAuthorized || this.wantedLevel >= 2,
    };

    const actorCullSq = this.actorCullDist * this.actorCullDist;
    const actorLodSq = (this.actorCullDist * 0.62) * (this.actorCullDist * 0.62);
    const guestMirror = this.mp.isGuestMirrorMode();

    // Dynamic Living Crowd Streaming: recycle far-away (>158m) roaming pedestrians onto bustling sidewalks/promenades around the player across ALL 25 districts!
    this.crowdStreamAccum += dt;
    if (!guestMirror && !this.interiors.isInside() && this.crowdStreamAccum >= 0.85) {
      this.crowdStreamAccum = 0;
      let recycled = 0;
      const recycleDistSq = 158 * 158;
      for (let i = 0; i < this.actors.length && recycled < 5; i++) {
        const a = this.actors[i];
        if (!a.isRoamingCrowd || !a.alive || a.role !== 'civilian' || a.missionTag) continue;
        const dSq = (a.x - this.player.x) * (a.x - this.player.x) + (a.z - this.player.z) * (a.z - this.player.z);
        if (dSq > recycleDistSq) {
          const spot = getSmartCrowdSpawnNear(this.player.x, this.player.z, this.world);
          if (spot) {
            a.x = spot.x;
            a.z = spot.z;
            a.panicTimer = 0;
            a.tumbleTimer = 0;
            a.walkDirX = Math.random() > 0.5 ? 1 : -1;
            a.walkDirZ = Math.random() > 0.5 ? 0 : Math.random() > 0.5 ? 1 : -1;
            if (a.walkDirZ !== 0) a.walkDirX = 0;
            a.syncGround(this.world);
            recycled++;
          }
        }
      }
    }

    for (let i = this.actors.length - 1; i >= 0; i--) {
      const a = this.actors[i];
      if (guestMirror) {
        if (a.rig.root.visible) a.rig.root.visible = false;
        continue;
      }
      if (a.role === 'ally') {
        a.updateAlly(
          dt,
          this.world,
          this.player.x,
          this.player.z,
          this.player.yaw,
          Boolean(this.player.vehicle),
          this.player.vehicle ? this.player.vehicle.speed : 0,
          this.interiors.isInside(),
          this.wantedLevel,
          this.actors,
          (ally, enemy) => {
            this.tmpTracerFrom.set(ally.x, 1.35, ally.z);
            this.tmpTracerTo.set(
              enemy.x + (Math.random() - 0.5) * 0.45,
              1.18 + (Math.random() - 0.5) * 0.3,
              enemy.z + (Math.random() - 0.5) * 0.45
            );
            this.particles.spawnBulletTracer(this.tmpTracerFrom, this.tmpTracerTo, 0x2dd4bf);
            this.particles.spawnBurst(this.tmpTracerFrom.x, this.tmpTracerFrom.y, this.tmpTracerFrom.z, 0xfef08a, 3, 4, 0.12, 4, 0.25);
            this.audio.playWeaponSound(ally.weapon === 'fists' ? 'pistol' : ally.weapon, 0.72);
            const dmg = ally.weapon === 'rifle' ? 24 : ally.weapon === 'smg' ? 17 : 20;
            const killed = enemy.damage(dmg, this.particles);
            if (killed && (enemy.role === 'syndicate' || enemy.role === 'boss')) {
              this.cash += enemy.role === 'boss' ? 1500 : 85;
            }
            if (
              this.allyVoiceCooldown <= 0 &&
              !this.activeDialogue &&
              this.dialogueQueue.length === 0 &&
              !this.audio.isVoiceSpeaking()
            ) {
              this.allyVoiceCooldown = 11 + Math.random() * 6;
              const lines = killed
                ? ['Минус один! Красиво работаем!', 'Готов! Прикрываю правый фланг!', 'Один готов, идём дальше!']
                : ['Веду огонь! Держись рядом!', 'Прикрываю тебя, жми!', 'Огонь по врагу!'];
              this.audio.speakDialogue(lines[Math.floor(Math.random() * lines.length)], ally.allyVoiceKey);
            }
          }
        );
        continue;
      }
      if (a.role === 'civilian' && a.alive) {
        const dSq = (a.x - this.player.x) * (a.x - this.player.x) + (a.z - this.player.z) * (a.z - this.player.z);
        if (dSq > actorCullSq) {
          if (a.rig.root.visible) a.rig.root.visible = false;
          continue;
        }
        if (!a.rig.root.visible) a.rig.root.visible = true;
        // Distant civilians update animation & pathing at half rate for extra FPS!
        if (dSq > actorLodSq && (i + this.frameCounter) % 2 !== 0) {
          continue;
        }
      } else if (!a.rig.root.visible) {
        a.rig.root.visible = true;
      }
      a.update(
        dt,
        this.world,
        this.player.x,
        this.player.z,
        this.wantedLevel,
        this.player.alive,
        (shooter, dist) => {
          if (this.player.y > 14) return;
          if (
            this.combatVoiceCooldown <= 0 &&
            !this.activeDialogue &&
            this.dialogueQueue.length === 0 &&
            !this.audio.isVoiceSpeaking() &&
            dist < 42
          ) {
            this.combatVoiceCooldown = 12 + Math.random() * 6;
            if (shooter.role === 'syndicate' || shooter.role === 'boss') {
              const lines = [
                'Вали его, ребята! Не дайте уйти!',
                'Перекрывайте отход! Огонь на поражение!',
                'Синдикат так просто не сдаётся!',
                'Прикрой меня, я обхожу с фланга!',
                'Думал, сможешь завалиться на нашу территорию?!',
              ];
              const vKey =
                shooter.role === 'boss'
                  ? 'krass'
                  : shooter.isElite
                  ? 'syndicate_elite'
                  : shooter.id % 3 === 0
                  ? 'syndicate_enforcer'
                  : shooter.id % 3 === 1
                  ? 'syndicate_thug'
                  : 'biker_boss';
              this.audio.speakDialogue(lines[shooter.id % lines.length], vKey, { seed: shooter.id });
            } else if (shooter.isSwat) {
              this.audio.speakDialogue('Спецназ SVPD! Огонь по цели, не отступать!', 'swat_commander', { seed: shooter.id });
            }
          }
          const from = new THREE.Vector3(shooter.x, 1.35, shooter.z);
          const baseAccuracy =
            shooter.role === 'boss'
              ? 0.45
              : shooter.isSwat
              ? 0.3
              : shooter.role === 'syndicate'
              ? 0.32
              : 0.22;
          const accuracy = Math.min(0.82, baseAccuracy * shooter.accuracyMul);
          const hits = Math.random() < accuracy * (this.player.vehicle ? 0.55 : 1.0);
          const missOffset = hits ? 0 : (Math.random() - 0.5) * 3.2;
          const to = new THREE.Vector3(this.player.x + missOffset, this.player.y + 1.15, this.player.z + missOffset);

          this.particles.spawnBulletTracer(
            from,
            to,
            shooter.role === 'boss'
              ? 0xff4466
              : shooter.isElite
              ? 0xfacc15
              : shooter.isSwat
              ? 0x38bdf8
              : 0xffaa44
          );
          if (this.mp.isHostAuthority()) {
            this.mp.sendFire(from, to, shooter.weapon);
          }
          this.audio.playWeaponSound(shooter.weapon, Math.max(0.15, 1 - dist / 65));

          if (hits) {
            const rawDmg =
              shooter.role === 'boss'
                ? 9
                : shooter.isSwat
                ? 6
                : shooter.role === 'police'
                ? 4
                : shooter.weapon === 'rifle'
                ? 7
                : 5;
            const baseDmg = rawDmg * shooter.damageMul;
            if (this.player.vehicle) {
              this.player.vehicle.applyDamage(baseDmg * 0.85);
              this.damagePlayer(baseDmg * 0.2);
            } else {
              this.damagePlayer(baseDmg);
            }
          }
        },
        policeContext,
        this.vehicles
      );

      if (!a.alive && a.deadTimer > 12 && a.role !== 'boss') {
        this.scene.remove(a.rig.root);
        this.actors.splice(i, 1);
      }
    }
  }

  private updatePickupsAndGrenades(dt: number): void {
    for (let i = this.pickups.length - 1; i >= 0; i--) {
      const p = this.pickups[i];
      if (p.collected) continue;
      p.update(this.elapsed);

      const d = Math.hypot(p.x - this.player.x, p.z - this.player.z);
      if (d < (this.player.vehicle ? 3.5 : 2.2) && this.player.y < 3.5) {
        p.collected = true;
        this.scene.remove(p.mesh);
        this.audio.playPickup();

        if (p.kind === 'health') {
          this.player.hp = Math.min(this.player.maxHp, this.player.hp + p.value);
          this.hud.showToast(`+${p.value} Здоровье`, '#22c55e');
        } else if (p.kind === 'armor') {
          this.player.armor = Math.min(this.player.maxArmor, this.player.armor + p.value);
          this.hud.showToast(`+${p.value} Броня`, '#3b82f6');
        } else if (p.kind === 'cash' || p.kind === 'mission_stash') {
          this.cash += p.value;
          this.hud.showToast(
            p.kind === 'mission_stash' ? `Кейс забран! (+$${p.value})` : `+$${p.value}`,
            '#facc15'
          );
        } else if (p.kind === 'ammo') {
          for (const w of this.player.unlockedWeapons) {
            if (w !== 'fists') {
              this.player.ammo[w] = Math.min(WEAPONS[w].maxAmmo, this.player.ammo[w] + WEAPONS[w].ammoPerClip * 2);
            }
          }
          this.hud.showToast('Патроны пополнены!', '#f59e0b');
        }
      }
    }

    for (let i = this.grenades.length - 1; i >= 0; i--) {
      const g = this.grenades[i];
      if (g.update(dt, this.world)) {
        this.scene.remove(g.mesh);
        this.grenades.splice(i, 1);
        this.triggerExplosion(g.x, g.z, 1.35);
      }
    }
  }

  private updateSurveillanceAndHeat(dt: number, insideRoom: boolean): void {
    const px = insideRoom ? this.interiors.returnPos.x : this.player.x;
    const pz = insideRoom ? this.interiors.returnPos.z : this.player.z;

    if (this.crimeZoneReAlertCooldown > 0) {
      this.crimeZoneReAlertCooldown = Math.max(0, this.crimeZoneReAlertCooldown - dt);
    }

    // 1. Animate 3D Street CCTV cameras (panning scan & disabled/alert LED states)
    for (const cam of this.cctvCameras) {
      if (this.elapsed < cam.disabledUntil) {
        cam.rig.coneMesh.visible = false;
        cam.rig.ledMat.color.setHex(0x334155);
        continue;
      }
      cam.rig.coneMesh.visible = true;
      cam.curYaw = cam.baseYaw + Math.sin(this.elapsed * 0.75 + cam.x * 0.05) * 0.55;
      cam.rig.headGroup.rotation.y = cam.curYaw - cam.baseYaw;
      if (cam.alertTimer > 0) {
        cam.alertTimer = Math.max(0, cam.alertTimer - dt);
        const blink = Math.sin(this.elapsed * 16) > 0;
        cam.rig.ledMat.color.setHex(blink ? 0xef4444 : 0xfacc15);
        cam.rig.coneMat.color.setHex(0xef4444);
        cam.rig.coneMat.opacity = 0.22;
      } else {
        cam.rig.ledMat.color.setHex(0xef4444);
        cam.rig.coneMat.color.setHex(0xf97316);
        cam.rig.coneMat.opacity = 0.09;
      }
    }

    // 2. Process queued Alarm / CCTV dispatch reports
    for (let i = this.pendingReports.length - 1; i >= 0; i--) {
      const rep = this.pendingReports[i];
      rep.timer -= dt;
      if (rep.timer <= 0) {
        this.pendingReports.splice(i, 1);
        this.recordEvidenceAndCrimeZone({
          starsDelta: rep.stars,
          reason: rep.reason,
          lethalCrime: rep.lethal,
          x: rep.x,
          z: rep.z,
          source: rep.source,
          sawFace: rep.sawFace,
          sawOutfit: rep.sawOutfit,
          vehicle: rep.vehicle,
        });
      }
    }

    // 3. Process active Civilian Witness phone calls (4.2s — can be stopped or evaded!)
    for (const a of this.actors) {
      if (a.witnessCallTimer <= 0) continue;
      if (!a.alive) {
        a.cancelWitnessCall();
        continue;
      }
      a.witnessCallTimer -= dt;
      if (a.witnessCallTimer <= 0) {
        a.cancelWitnessCall();
        const veh =
          a.witnessSawVehicleId >= 0
            ? this.vehicles.find((v) => v.id === a.witnessSawVehicleId && !v.destroyed) ?? null
            : null;
        this.recordEvidenceAndCrimeZone({
          starsDelta: a.witnessCrimeStars,
          reason: a.witnessCrimeReason,
          lethalCrime: a.witnessCrimeLethal,
          x: a.witnessCrimeX,
          z: a.witnessCrimeZ,
          source: 'witness',
          sawFace: a.witnessSawFace,
          sawOutfit: a.witnessSawOutfit,
          vehicle: veh,
        });
      }
    }

    // 4. Process Satellite Vehicle GPS Anti-Theft Tracker countdown
    if (this.activeTrackerVehicle) {
      if (this.player.vehicle !== this.activeTrackerVehicle || this.activeTrackerVehicle.destroyed) {
        if (this.vehicleTrackerTimer > 0) {
          this.hud.showToast('🚗 Вы успели бросить авто до срабатывания GPS-трекера — 0★!', '#22c55e');
        }
        this.activeTrackerVehicle = null;
        this.vehicleTrackerTimer = 0;
      } else if (this.vehicleTrackerTimer > 0) {
        this.vehicleTrackerTimer -= dt;
        if (this.vehicleTrackerTimer <= 0) {
          const trackedCar = this.activeTrackerVehicle;
          this.trackerReportedVehicles.add(trackedCar);
          this.flaggedVehicles.add(trackedCar);
          this.activeTrackerVehicle = null;
          this.vehicleTrackerTimer = 0;
          this.addCrime(
            trackedCar.role === 'police' ? 2 : 1,
            `GPS-трекер автомобиля «${trackedCar.spec.name}» передал координаты угона!`,
            false,
            'tracker'
          );
        }
      }
    }

    // 5. Detect abandoning a flagged (hot) vehicle out of police sight -> speeds up evasion & drops vehicle trail!
    if (this.lastDrivenVehicle && this.player.vehicle !== this.lastDrivenVehicle) {
      const prevCar = this.lastDrivenVehicle;
      if (this.flaggedVehicles.has(prevCar) && !this.playerInPoliceSight) {
        if (this.player.vehicle && !this.flaggedVehicles.has(this.player.vehicle)) {
          this.heat = Math.max(0, this.heat - 16);
          if (this.wantedLevel > 0 && this.wantedPhase === 'searching') {
            this.evadeTimer = Math.max(0.5, this.evadeTimer * 0.6);
          }
          this.hud.showToast(
            '🚗 ЧИСТАЯ ПЕРЕСАДКА! Засвеченное авто брошено — полиция ищет старую машину!',
            '#22c55e'
          );
        } else if (!this.player.vehicle && this.wantedLevel > 0 && this.wantedPhase === 'searching') {
          this.heat = Math.max(0, this.heat - 10);
          this.evadeTimer = Math.max(0.5, this.evadeTimer * 0.78);
          this.hud.showToast('🏃 Засвеченный транспорт брошен вне поля зрения — уход ускорен!', '#38bdf8');
        }
      }
    }
    this.lastDrivenVehicle = this.player.vehicle;

    // 6. Expire old Crime Zones & slowly cool down persistent Heat when clean & out of sight
    for (let i = this.crimeZones.length - 1; i >= 0; i--) {
      if (this.elapsed >= this.crimeZones[i].expiresAt) {
        this.crimeZones.splice(i, 1);
      }
    }
    if (this.wantedLevel === 0 && this.heat > 0) {
      const evidenceCount =
        (this.faceKnown ? 1 : 0) +
        (this.knownOutfitId === this.player.activeOutfit ? 1 : 0) +
        (this.player.vehicle && this.flaggedVehicles.has(this.player.vehicle) ? 1 : 0) +
        (this.cctvRecordings > 0 ? 1 : 0) +
        (this.armedExposed && this.player.weapon !== 'fists' ? 1 : 0);
      const coolRate = evidenceCount === 0 ? 2.4 : Math.max(0.18, 0.85 - evidenceCount * 0.16);
      this.heat = Math.max(0, this.heat - dt * coolRate);
      if (this.heat <= 1) {
        this.faceKnown = false;
        this.knownOutfitId = null;
        this.armedExposed = false;
        this.squadExposed = false;
      }
    }

    // 7. Returning into a marked Crime Zone (when wantedLevel === 0) with recognizable car / outfit / face / weapon RE-TRIGGERS WANTED!
    if (this.wantedLevel === 0 && !insideRoom && this.crimeZoneReAlertCooldown <= 0 && this.crimeZones.length > 0) {
      const inFlaggedCar = !!(this.player.vehicle && this.flaggedVehicles.has(this.player.vehicle));
      const inKnownOutfit = this.knownOutfitId !== null && this.knownOutfitId === this.player.activeOutfit;
      const openWeapon = this.player.weapon !== 'fists';
      const recognizableFace = this.faceKnown && !this.player.wearingMask;

      for (const cz of this.crimeZones) {
        const d = Math.hypot(px - cz.x, pz - cz.z);
        if (d > cz.radius * 0.85) continue;

        const matchCar = inFlaggedCar || (cz.vehicle !== null && cz.vehicle === this.player.vehicle);
        const matchOutfit = inKnownOutfit || (cz.outfitId !== null && cz.outfitId === this.player.activeOutfit);
        const matchScore =
          (matchCar ? 2 : 0) +
          (matchOutfit && !this.player.wearingMask ? 1 : 0) +
          (recognizableFace ? 1 : 0) +
          (openWeapon ? 1 : 0);

        if (matchScore >= 2) {
          this.crimeZoneReAlertCooldown = 25;
          const reasonParts: string[] = [];
          if (matchCar) reasonParts.push('на засвеченном автомобиле');
          if (matchOutfit) reasonParts.push('в той же одежде');
          if (openWeapon) reasonParts.push('с оружием в руках');
          const relightStars = Math.min(3, Math.max(1, Math.round(cz.severity * 0.6)));
          this.recordEvidenceAndCrimeZone({
            starsDelta: relightStars,
            reason: `Подозреваемый вернулся в зону преступления (${cz.districtName}) ${reasonParts.join(' и ')}! Розыск возобновлён!`,
            lethalCrime: relightStars >= 2,
            x: px,
            z: pz,
            source: 'witness',
            sawFace: !this.player.wearingMask,
            sawOutfit: this.player.activeOutfit,
            vehicle: this.player.vehicle,
          });
          this.hud.showToast(
            `🚨 ВАС УЗНАЛИ В ЗОНЕ ПРЕСТУПЛЕНИЯ (${cz.districtName})! Смените авто, одежду [K] или маску [X]!`,
            '#ef4444'
          );
          break;
        }
      }
    }
  }

  private updatePoliceSystem(dt: number, insideRoom = false): void {
    if (this.mp.isGuestMirrorMode()) {
      // Guest mirrors Host's shared police cruisers, SWAT vans & Wanted Stars!
      this.lastVisionCones = [];
      return;
    }
    if (this.dispatchTimer > 0) {
      this.dispatchTimer = Math.max(0, this.dispatchTimer - dt);
    }
    if (this.combatVoiceCooldown > 0) {
      this.combatVoiceCooldown = Math.max(0, this.combatVoiceCooldown - dt);
    }

    if (this.wantedLevel <= 0) {
      this.wantedCooling = false;
      this.wantedPhase = 'none';
      this.arrestTimer = 0;
      this.lastVisionCones = [];
      return;
    }

    // Dynamic multi-voice Police / SWAT / Helicopter pursuit chatter (cooldown-gated, non-intrusive)
    if (
      !insideRoom &&
      this.combatVoiceCooldown <= 0 &&
      !this.activeDialogue &&
      this.dialogueQueue.length === 0 &&
      !this.audio.isVoiceSpeaking() &&
      this.wantedPhase === 'pursuit'
    ) {
      this.combatVoiceCooldown = 14 + Math.random() * 6;
      const roll = Math.floor(Math.random() * 5);
      if (this.wantedLevel >= 4 && roll === 0) {
        this.audio.speakDialogue('Борт Воздух-1, цель в луче прожектора! Держим визуальный контакт!', 'heli_pilot', { isPhone: true });
      } else if (this.wantedLevel >= 3 && roll === 1) {
        this.audio.speakDialogue('Отряд спецназа на позиции! Перекрыть перекрёсток, брать подозреваемого!', 'swat_commander', { isPhone: true });
      } else if (roll === 2) {
        this.audio.speakDialogue('Всем патрульным экипажам! Подозреваемый движется на высокой скорости, не упускать!', 'dispatcher', { isPhone: true });
      } else if (roll === 3) {
        this.audio.speakDialogue('Полиция Санта-Веры! Немедленно остановитесь и поднимите руки!', 'police_sergeant');
      } else {
        this.audio.speakDialogue('Вижу подозреваемого! Нужна поддержка в этом квадрате!', 'police_rookie', { isPhone: true });
      }
    }

    // 1. Clean up distant (>245m) or stranded cross-water stale police units / roadblocks / foot officers
    const playerRegion = this.world.getLandRegion(this.player.x, this.player.z);
    const playerInWaterOrTinyIsland = playerRegion === 'water' || this.world.isInWater(this.player.x, this.player.z);

    for (let i = this.vehicles.length - 1; i >= 0; i--) {
      const v = this.vehicles[i];
      if (v.role === 'police' && v !== this.player.vehicle) {
        const d = Math.hypot(v.x - this.player.x, v.z - this.player.z);
        const removeDistant = d > 250 || (v.destroyed && d > 95);
        // If player moved far inland, retire distant police boats so road cruisers take their slots
        const removeInlandBoat = v.type === 'police_boat' && !playerInWaterOrTinyIsland && d > 155;
        if (removeDistant || removeInlandBoat) {
          this.scene.remove(v.rig.root);
          this.vehicles.splice(i, 1);
        }
      }
    }
    for (let i = this.actors.length - 1; i >= 0; i--) {
      const a = this.actors[i];
      if (a.role === 'police' && !a.missionTag) {
        const d = Math.hypot(a.x - this.player.x, a.z - this.player.z);
        if (!a.alive && d > 75) {
          this.scene.remove(a.rig.root);
          this.actors.splice(i, 1);
        } else if (d > 165) {
          this.scene.remove(a.rig.root);
          this.actors.splice(i, 1);
        }
      }
    }
    for (let i = this.roadblocks.length - 1; i >= 0; i--) {
      const rb = this.roadblocks[i];
      if (Math.hypot(rb.x - this.player.x, rb.z - this.player.z) > 250) {
        this.scene.remove(rb.group);
        this.roadblocks.splice(i, 1);
      }
    }

    // 1b. Nearby calm patrolling traffic police cruisers join the chase immediately (55m)
    for (const v of this.vehicles) {
      if (v.type === 'police' && v.role === 'traffic' && !v.destroyed && v !== this.player.vehicle) {
        if (Math.hypot(v.x - this.player.x, v.z - this.player.z) < 55) {
          v.role = 'police';
          v.sirenActive = true;
          v.policeCrewCount = Math.max(1, v.policeCrewCount);
        }
      }
    }

    // 2. Difficulty-scaled FULL-MAP police response (Land Cruisers + SWAT + Coast Guard Interceptor Boats!):
    const diff = this.getDifficultyConfig();
    const activePoliceUnits = this.vehicles.filter((v) => v.role === 'police' && !v.destroyed && !v.isRoadblockCar);
    const activeLandCars = activePoliceUnits.filter((v) => !v.spec.isAquatic);
    const activePoliceBoats = activePoliceUnits.filter((v) => v.type === 'police_boat');
    const activeSwatVans = activeLandCars.filter((v) => v.type === 'swat');
    const baseCruisers = this.wantedLevel <= 1 ? 1 : this.wantedLevel <= 2 ? 2 : this.wantedLevel <= 4 ? 3 : 4;
    const desiredCruisers = Math.max(1, Math.round(baseCruisers * diff.policeUnitsMul));
    const desiredSwatVans =
      this.wantedLevel >= 6
        ? 2
        : diff.id === 'expert'
        ? this.wantedLevel >= 3
          ? 2
          : this.wantedLevel >= 2
          ? 1
          : 0
        : this.wantedLevel >= (diff.id === 'hard' ? 3 : 4)
        ? 1
        : 0;
    const desiredBoats = playerInWaterOrTinyIsland
      ? Math.min(3, Math.max(1, Math.ceil(desiredCruisers * 0.75)))
      : 0;

    const anchorX =
      !diff.policeAlwaysKnows && this.wantedPhase === 'searching' && this.lastKnownPos
        ? this.lastKnownPos.x
        : this.player.x;
    const anchorZ =
      !diff.policeAlwaysKnows && this.wantedPhase === 'searching' && this.lastKnownPos
        ? this.lastKnownPos.z
        : this.player.z;
    const anchorRegion = this.world.getLandRegion(anchorX, anchorZ);
    const needBoatSpawn =
      (anchorRegion === 'water' || playerInWaterOrTinyIsland) && activePoliceBoats.length < Math.max(1, desiredBoats);
    const needLandSpawn = anchorRegion !== 'water' && activeLandCars.length < desiredCruisers;

    this.policeSpawnTimer -= dt;
    if (!insideRoom && (needBoatSpawn || needLandSpawn) && this.policeSpawnTimer <= 0) {
      const noActivePursuitUnits = activePoliceUnits.length === 0;
      const baseSpawnInterval = noActivePursuitUnits
        ? Math.max(1.8, 3.0 - this.wantedLevel * 0.2)
        : Math.max(5.2, 8.6 - this.wantedLevel * 0.55);
      this.policeSpawnTimer = Math.max(1.6, baseSpawnInterval / Math.max(0.7, diff.policeUnitsMul));

      if (needBoatSpawn) {
        const wSpot = this.world.findSafeWaterSpawnNear(anchorX, anchorZ, 58, 128);
        if (wSpot) {
          const pBoat = this.spawnVehicle('police_boat', wSpot.x, wSpot.z, wSpot.yaw, 'police', 0x0f172a);
          pBoat.y = -0.05;
          pBoat.sirenActive = true;
          pBoat.policeCrewCount = 2;
          pBoat.policeBoatFireCd = 1.4;
          if (activePoliceBoats.length === 0) {
            this.pushPoliceDispatch('МОР-ПАТРУЛЬ', 'Береговая охрана вышла на перехват подозреваемого в акватории!');
          }
        }
      } else if (needLandSpawn) {
        const minSpawnDist = diff.id === 'expert' ? 54 : 62;
        const maxSpawnDist = diff.id === 'expert' ? 115 : 132;
        const spot = this.world.findSafeRoadSpawnNear(anchorX, anchorZ, minSpawnDist, maxSpawnDist, true);
        if (spot) {
          const needSwat = activeSwatVans.length < desiredSwatVans;
          const pCar = this.spawnVehicle(
            needSwat ? 'swat' : 'police',
            spot.x,
            spot.z,
            spot.yaw,
            'police',
            needSwat ? 0x0b1220 : 0x0f172a
          );
          pCar.sirenActive = true;
          pCar.policeCrewCount =
            diff.id === 'expert' ? (needSwat ? 4 : 3) : diff.id === 'hard' ? (needSwat ? 3 : 2) : 1;
        } else {
          // Retry quickly if spot search was momentarily blocked
          this.policeSpawnTimer = 1.2;
        }
      }
    }

    // 2b. Onboard Coast Guard gunfire from active Police Interceptor Boats on 2★+!
    if (!insideRoom && this.wantedPhase === 'pursuit' && (this.wantedLevel >= 2 || this.policeLethalAuthorized) && this.player.alive) {
      for (const boat of activePoliceBoats) {
        boat.policeBoatFireCd = Math.max(0, boat.policeBoatFireCd - dt);
        if (boat.policeBoatFireCd > 0) continue;
        const bd = Math.hypot(this.player.x - boat.x, this.player.z - boat.z);
        if (bd < 72 && this.world.hasLineOfSight(boat.x, 1.8, boat.z, this.player.x, this.player.y + 1.2, this.player.z)) {
          boat.policeBoatFireCd = diff.id === 'expert' ? 0.95 : diff.id === 'hard' ? 1.3 : 1.7;
          const from = new THREE.Vector3(boat.x, boat.y + 1.65, boat.z);
          const hits = Math.random() < (this.player.vehicle ? 0.24 : 0.32);
          const spread = hits ? 0 : (Math.random() - 0.5) * 4.5;
          const to = new THREE.Vector3(this.player.x + spread, this.player.y + 1.0, this.player.z + spread);
          this.particles.spawnBulletTracer(from, to, 0x38bdf8);
          this.audio.playWeaponSound('smg', 0.32);
          if (hits) {
            if (this.player.vehicle) {
              this.player.vehicle.applyDamage(6);
              this.damagePlayer(2);
            } else {
              this.damagePlayer(4);
            }
          }
        }
      }
    }

    // Deploy Police Roadblocks (3★+ district cordon spawns roadblocks across ALL districts; 6★ spawns 2!)
    this.roadblockSpawnTimer -= dt;
    const minRbStars = Math.min(3, diff.policeRoadblockMinStars);
    const maxRoadblocks =
      playerInWaterOrTinyIsland
        ? 0
        : this.wantedLevel >= 6
        ? 2
        : this.wantedLevel >= minRbStars
        ? diff.id === 'expert' && this.wantedLevel >= 4
          ? 2
          : 1
        : 0;
    if (
      !insideRoom &&
      this.wantedPhase === 'pursuit' &&
      this.roadblocks.length < maxRoadblocks &&
      this.roadblockSpawnTimer <= 0
    ) {
      this.roadblockSpawnTimer = diff.id === 'expert' ? 16 : 24;
      this.spawnPoliceRoadblock();
    }

    // Deploy & update Pursuit Helicopter (over open ocean deploys earlier at 3★ Classic / 2★ Hard & Expert!)
    const chopperMinStars = playerInWaterOrTinyIsland
      ? Math.max(2, diff.policeChopperMinStars - 2)
      : diff.policeChopperMinStars;
    if (this.wantedLevel >= chopperMinStars && !this.pursuitChopper) {
      const rig = createPursuitHelicopterMesh();
      const hx = this.player.x + 80;
      const hz = this.player.z - 80;
      rig.root.position.set(hx, 34, hz);
      this.scene.add(rig.root);
      this.pursuitChopper = {
        rig,
        x: hx,
        y: 34,
        z: hz,
        yaw: 0,
        spotX: this.player.x,
        spotZ: this.player.z,
        orbitAngle: 0,
        fireCooldown: diff.id === 'expert' ? 1.4 : 2.2,
      };
    } else if (this.wantedLevel < chopperMinStars && this.pursuitChopper) {
      this.scene.remove(this.pursuitChopper.rig.root);
      this.pursuitChopper = null;
    }

    // 3. Difficulty-scaled Line-of-Sight & Vision Cones (Expert = omniscient police GPS lock!)
    const cones: PoliceVisionCone[] = [];
    let spottedNow = false;
    const px = this.player.x;
    const py = this.player.y;
    const pz = this.player.z;

    if (!insideRoom && diff.policeAlwaysKnows) {
      // EXPERT MODE: Police ALWAYS know the player's exact position across Santa Vera!
      spottedNow = true;
      this.lastKnownPos = { x: px, z: pz };
    }

    if (!insideRoom && py < 32) {
      // Cruisers & SWAT vans vision cones scaled by difficulty
      for (const v of this.vehicles) {
        if (v.role !== 'police' || v.destroyed || v === this.player.vehicle) continue;
        const range = 36 * diff.policeVisionRangeMul;
        const halfAngle = Math.min(Math.PI, 0.84 * diff.policeHalfAngleMul);
        const dx = px - v.x;
        const dz = pz - v.z;
        const dist = Math.hypot(dx, dz);
        let sees = diff.policeAlwaysKnows;
        if (!sees && dist < range) {
          const fwdX = Math.sin(v.yaw);
          const fwdZ = Math.cos(v.yaw);
          const dot = (dx * fwdX + dz * fwdZ) / Math.max(0.01, dist);
          const inCone = dist < 11 * diff.policeVisionRangeMul || dot > Math.cos(halfAngle);
          if (inCone && this.world.hasLineOfSight(v.x, 1.5, v.z, px, py + 1.25, pz)) {
            sees = true;
            spottedNow = true;
          }
        }
        cones.push({
          x: v.x,
          z: v.z,
          yaw: v.yaw,
          range,
          halfAngle,
          alert: sees || this.wantedPhase === 'pursuit',
        });
      }

      // Foot officers & SWAT operatives vision cones scaled by difficulty
      for (const a of this.actors) {
        if (!a.alive || a.role !== 'police') continue;
        const range = (a.isSwat ? 30 : 26) * diff.policeVisionRangeMul;
        const halfAngle = Math.min(Math.PI, 0.88 * diff.policeHalfAngleMul);
        const dx = px - a.x;
        const dz = pz - a.z;
        const dist = Math.hypot(dx, dz);
        let sees = diff.policeAlwaysKnows;
        if (!sees && dist < range) {
          const fwdX = Math.sin(a.yaw);
          const fwdZ = Math.cos(a.yaw);
          const dot = (dx * fwdX + dz * fwdZ) / Math.max(0.01, dist);
          const inCone = dist < 9 * diff.policeVisionRangeMul || dot > Math.cos(halfAngle);
          if (inCone && this.world.hasLineOfSight(a.x, 1.5, a.z, px, py + 1.2, pz)) {
            sees = true;
            spottedNow = true;
          }
        }
        cones.push({
          x: a.x,
          z: a.z,
          yaw: a.yaw,
          range,
          halfAngle,
          alert: sees || this.wantedPhase === 'pursuit',
        });
      }
    }

    // Update Pursuit Helicopter «Орёл-1» and check its spotlight LOS
    if (this.pursuitChopper) {
      const chopperSpotted = this.updatePursuitChopper(dt, insideRoom);
      if (chopperSpotted) spottedNow = true;
      cones.push({
        x: this.pursuitChopper.spotX,
        z: this.pursuitChopper.spotZ,
        yaw: this.pursuitChopper.yaw,
        range: 19 * Math.min(1.5, diff.policeVisionRangeMul),
        halfAngle: Math.PI,
        alert: chopperSpotted || this.wantedPhase === 'pursuit',
        isChopper: true,
      });
    }

    this.lastVisionCones = cones;
    this.playerInPoliceSight = spottedNow;

    // 4. Realistic Wanted Phase Transitions ('pursuit' <-> 'searching') & Evasion Bar
    if (spottedNow) {
      if (this.wantedPhase === 'searching') {
        this.pushPoliceDispatch('10-20', 'Подозреваемый снова в поле зрения! Всем экипажам на перехват!');
      }
      this.wantedPhase = 'pursuit';
      this.wantedCooling = false;
      this.timeSincePoliceSawPlayer = 0;
      this.evadeTimer = this.evadeDuration;
      this.lastKnownPos = { x: px, z: pz };
      this.hiddenBonusActive = false;
    } else {
      this.timeSincePoliceSawPlayer += dt;
      const loseDelay = diff.id === 'hard' ? 3.2 : 1.5;
      if (this.wantedPhase === 'pursuit' && this.timeSincePoliceSawPlayer >= loseDelay) {
        this.wantedPhase = 'searching';
        this.wantedCooling = true;
        this.evadeTimer = this.evadeDuration;
        this.pushPoliceDispatch('10-80', 'Контакт потерян — патрули перешли в режим поиска!');
      }
      if (this.wantedPhase === 'searching') {
        this.wantedCooling = true;
        const playerSpeed = this.player.vehicle ? Math.abs(this.player.vehicle.speed) : 0;
        // Tactical stealth bonus: leaving cordon radius, hiding weapon, clean car, changed outfit, no mask!
        const cordonR = this.getCordonRadius(this.wantedLevel);
        const outsideCordon =
          this.lastKnownPos !== null && Math.hypot(px - this.lastKnownPos.x, pz - this.lastKnownPos.z) > cordonR;
        const cleanCar = !this.player.vehicle || !this.flaggedVehicles.has(this.player.vehicle);
        const concealedGun = this.player.weapon === 'fists';
        const outfitChanged = this.knownOutfitId === null || this.knownOutfitId !== this.player.activeOutfit;
        this.hiddenBonusActive = insideRoom || outsideCordon || (playerSpeed < 4.0 && cleanCar && concealedGun);

        let stealthMul = 1.0;
        if (outsideCordon) stealthMul += 0.65;
        if (cleanCar) stealthMul += 0.35;
        if (concealedGun) stealthMul += 0.3;
        if (outfitChanged) stealthMul += 0.4;
        if (this.player.vehicle && this.flaggedVehicles.has(this.player.vehicle)) stealthMul *= 0.62;
        if (this.cctvRecordings > 0) stealthMul *= 0.85;
        // 6★ State-wide lockdown is much harder unless you swap vehicle/outfit/wipe clues!
        if (this.wantedLevel >= 6) stealthMul *= 0.72;

        const baseEvadeMult = (this.hiddenBonusActive ? 1.85 : 1.0) * stealthMul;
        const evadeMult = insideRoom ? 2.5 : baseEvadeMult * Math.max(0.3, diff.policeEvadeRateMul);
        this.evadeTimer -= dt * evadeMult;
        this.wantedCooldown = Math.max(0, this.evadeTimer);

        if (this.evadeTimer <= 0) {
          this.setWantedLevel(0);
          this.pushPoliceDispatch('КОД 4', 'Подозреваемый скрылся. Ориентировки и «Жара» остаются в базе.');
          this.hud.showToast(
            this.heat >= 20
              ? `🕶️ ВЫ УШЛИ ОТ ПОГОНИ (0★)! Но «Жара» ${Math.round(this.heat)}% и зоны преступления активны — смени приметы и сотри CCTV!`
              : '🕶️ ВЫ УШЛИ ОТ ПОГОНИ! Розыск полностью снят!',
            '#22c55e'
          );
          return;
        }
      }
    }

    // 5. 1★ Fair Non-Lethal Arrest Mechanic (easy to escape, takes 4.2s standing right next to a cop!)
    if (this.wantedLevel === 1 && !this.policeLethalAuthorized && !insideRoom) {
      const playerSpeed = this.player.vehicle ? Math.abs(this.player.vehicle.speed) : 0;
      const canBeGrabbed = !this.player.vehicle || playerSpeed < 2.5;
      let officerGrabbing = false;
      if (canBeGrabbed) {
        for (const a of this.actors) {
          if (a.alive && a.role === 'police' && Math.hypot(a.x - px, a.z - pz) < 2.6) {
            officerGrabbing = true;
            break;
          }
        }
      }
      if (officerGrabbing) {
        this.arrestTimer += dt / 4.2;
        if (this.arrestTimer >= 1.0) {
          this.triggerBusted();
        }
      } else {
        this.arrestTimer = Math.max(0, this.arrestTimer - dt * 1.1);
      }
    } else {
      this.arrestTimer = Math.max(0, this.arrestTimer - dt * 1.5);
    }
  }

  private spawnPoliceRoadblock(): void {
    // Pick a real dry road point ~75m ahead of the player ANYWHERE on the mega-map (same landmass region!)
    const fwdX = this.player.vehicle ? Math.sin(this.player.vehicle.yaw) : Math.sin(this.player.yaw);
    const fwdZ = this.player.vehicle ? Math.cos(this.player.vehicle.yaw) : Math.cos(this.player.yaw);
    const estX = this.player.x + fwdX * 78;
    const estZ = this.player.z + fwdZ * 78;

    const spot = this.world.findSafeRoadSpawnNear(estX, estZ, 4, 46, true);
    if (!spot) return;
    const bx = spot.x;
    const bz = spot.z;
    if (Math.hypot(bx - this.player.x, bz - this.player.z) < 42) return;
    for (const existing of this.roadblocks) {
      if (Math.hypot(existing.x - bx, existing.z - bz) < 45) return;
    }

    const alignAlongX = Math.abs(Math.sin(spot.yaw)) > Math.abs(Math.cos(spot.yaw));
    const groundY = this.world.getGroundHeight(bx, bz);
    const rbGroup = createRoadblockMesh();
    rbGroup.position.set(bx, groundY, bz);
    rbGroup.rotation.y = alignAlongX ? Math.PI / 2 : 0;
    this.scene.add(rbGroup);
    this.roadblocks.push({ group: rbGroup, x: bx, z: bz });

    // Park 2 angled police/SWAT vehicles right behind the barriers + 2 armed guards (strictly on dry land!)
    const isSwat = this.wantedLevel >= 4;
    const offsets: [number, number, number][] = alignAlongX
      ? [
          [2.4, -3.4, 0.35],
          [2.4, 3.4, -0.35],
        ]
      : [
          [-3.4, 2.4, Math.PI * 0.5 + 0.3],
          [3.4, 2.4, Math.PI * 0.5 - 0.3],
        ];
    for (const [ox, oz, yaw] of offsets) {
      const cx = bx + ox;
      const cz = bz + oz;
      if (!this.world.isOnSolidLand(cx, cz)) continue;
      const car = this.spawnVehicle(isSwat ? 'swat' : 'police', cx, cz, yaw, 'police', isSwat ? 0x0b1220 : 0x0f172a);
      car.isRoadblockCar = true;
      car.sirenActive = true;
      car.policeCrewCount = 0;

      const gx = bx + ox * 1.45;
      const gz = bz + oz * 1.45;
      if (this.world.isOnSolidLand(gx, gz)) {
        const guard = this.spawnActor(
          'police',
          gx,
          gz,
          isSwat ? 'smg' : 'pistol',
          isSwat ? 95 : 60,
          undefined,
          undefined,
          isSwat ? 'swat' : 'police'
        );
        guard.isRoadblockGuard = true;
      }
    }

    this.pushPoliceDispatch(
      isSwat ? 'СВАТ' : '10-76',
      `Выставлен полицейский блокпост на трассе! Перекрываем пути отхода!`
    );
  }

  private updatePursuitChopper(dt: number, insideRoom: boolean): boolean {
    const ch = this.pursuitChopper;
    if (!ch) return false;

    ch.rig.mainRotor.rotation.y += dt * 22;
    ch.rig.tailRotor.rotation.x += dt * 34;
    const redFlash = Math.sin(this.elapsed * 14) > 0;
    (ch.rig.redBeacon.material as THREE.MeshBasicMaterial).color.setHex(redFlash ? 0xff2222 : 0x450a0a);
    (ch.rig.blueBeacon.material as THREE.MeshBasicMaterial).color.setHex(redFlash ? 0x172554 : 0x3b82f6);

    const targetX = this.wantedPhase === 'searching' && this.lastKnownPos ? this.lastKnownPos.x : this.player.x;
    const targetZ = this.wantedPhase === 'searching' && this.lastKnownPos ? this.lastKnownPos.z : this.player.z;

    ch.orbitAngle += dt * (this.wantedPhase === 'searching' ? 0.55 : 0.72);
    const orbitR = this.wantedPhase === 'searching' ? 38 : 26;
    const desiredX = targetX + Math.cos(ch.orbitAngle) * orbitR;
    const desiredZ = targetZ + Math.sin(ch.orbitAngle) * orbitR;
    const desiredY = Math.max(30, this.player.y + 24);

    ch.x += (desiredX - ch.x) * Math.min(1, dt * 1.6);
    ch.z += (desiredZ - ch.z) * Math.min(1, dt * 1.6);
    ch.y += (desiredY - ch.y) * Math.min(1, dt * 1.8);
    ch.yaw = Math.atan2(targetX - ch.x, targetZ - ch.z);

    ch.rig.root.position.set(ch.x, ch.y, ch.z);
    ch.rig.root.rotation.y = ch.yaw;
    ch.rig.root.rotation.x = 0.12;

    // Spotlight aims at player during pursuit, or sweeps a search figure-8 around LKP during 'searching'!
    const aimX =
      this.wantedPhase === 'searching'
        ? targetX + Math.sin(this.elapsed * 0.95) * 32
        : this.player.x;
    const aimZ =
      this.wantedPhase === 'searching'
        ? targetZ + Math.cos(this.elapsed * 0.68) * 32
        : this.player.z;
    ch.spotX += (aimX - ch.spotX) * Math.min(1, dt * 3.2);
    ch.spotZ += (aimZ - ch.spotZ) * Math.min(1, dt * 3.2);

    // Orient 3D spotlight cone & ground disc from chopper belly down to (spotX, 0.18, spotZ)
    const localDx = ch.spotX - ch.x;
    const localDz = ch.spotZ - ch.z;
    const cosY = Math.cos(-ch.yaw);
    const sinY = Math.sin(-ch.yaw);
    const rx = localDx * cosY - localDz * sinY;
    const rz = localDx * sinY + localDz * cosY;
    ch.rig.groundSpot.position.set(rx, -ch.y + 0.18, rz);
    const coneLen = Math.hypot(rx, ch.y, rz);
    ch.rig.spotlightCone.scale.set(1, coneLen / 42, 1);
    ch.rig.spotlightCone.position.set(rx * 0.5, -ch.y * 0.5, rz * 0.5);
    ch.rig.spotlightCone.lookAt(ch.spotX, 0, ch.spotZ);
    ch.rig.spotlightCone.rotateX(Math.PI / 2);

    // Check if spotlight beam hits player AND has clear sky LOS (tall downtown buildings can block it!)
    let spotted = false;
    if (!insideRoom && this.player.y < 36) {
      const distToBeam = Math.hypot(this.player.x - ch.spotX, this.player.z - ch.spotZ);
      if (distToBeam < 18.5 && this.world.hasLineOfSight(ch.x, ch.y - 2, ch.z, this.player.x, this.player.y + 1.5, this.player.z)) {
        spotted = true;
      }
    }

    // At 5★ only, Helicopter fires occasional warning/suppressive bursts (fair cooldown & damage)
    ch.fireCooldown = Math.max(0, ch.fireCooldown - dt);
    if (spotted && this.wantedLevel >= 5 && this.wantedPhase === 'pursuit' && ch.fireCooldown <= 0 && this.player.alive) {
      ch.fireCooldown = 1.5;
      const from = new THREE.Vector3(ch.x, ch.y - 1.4, ch.z);
      const hits = Math.random() < (this.player.vehicle ? 0.2 : 0.28);
      const miss = hits ? 0 : (Math.random() - 0.5) * 5.2;
      const to = new THREE.Vector3(this.player.x + miss, this.player.y + 1.1, this.player.z + miss);
      this.particles.spawnBulletTracer(from, to, 0x38bdf8);
      this.audio.playWeaponSound('rifle', 0.3);
      if (hits) {
        if (this.player.vehicle) {
          this.player.vehicle.applyDamage(7);
          this.damagePlayer(2);
        } else {
          this.damagePlayer(4);
        }
      }
    }

    return spotted;
  }

  private getClosestPoliceProximity(): number {
    if (this.wantedLevel <= 0 && !this.vigilanteActive) return 0;
    if (this.vigilanteActive && this.player.vehicle?.type === 'police') return 0.55;
    let best = 999;
    for (const v of this.vehicles) {
      if (v.role === 'police' && !v.destroyed) {
        best = Math.min(best, Math.hypot(v.x - this.player.x, v.z - this.player.z));
      }
    }
    return best < 110 ? Math.max(0, 1 - best / 110) : 0;
  }

  private checkPayNSpray(): void {
    if (this.payNSprayCooldown > 0 || !this.player.vehicle || this.player.y > 2.5) return;
    const d = Math.hypot(this.player.x - LANDMARKS.payNSpray.x, this.player.z - LANDMARKS.payNSpray.z);
    if (d < 5.5) {
      const needsService =
        this.wantedLevel > 0 || this.player.vehicle.hp < this.player.vehicle.maxHp * 0.95;
      if (!needsService) return;

      const cost = this.missions.activeMission?.id === 6 && this.cash < 300 ? 0 : 300;
      if (this.cash < cost) {
        this.hud.showToast('Для Перекраски нужно $300!', '#f59e0b');
        this.payNSprayCooldown = 3;
        return;
      }

      this.cash -= cost;
      this.payNSprayCooldown = 5;
      this.player.vehicle.repairAndRepaint();
      this.setWantedLevel(0);
      this.audio.playPayNSpray();
      this.particles.spawnBurst(this.player.x, 1.4, this.player.z, 0x22d3ee, 18, 7, 1.0, 2, 0.7);
      this.hud.showToast(
        cost > 0
          ? 'ПЕРЕКРАСКА: Авто отремонтировано, VERA-ID очищен (-$300)'
          : 'ПЕРЕКРАСКА: Бесплатно по делу Димы! Розыск снят!',
        '#22d3ee'
      );
    }
  }

  private updateBeaconsAndMissionTriggers(): void {
    for (const b of this.beacons) b.hide();

    const mState = this.missions.getHudState();
    if (mState.activeMission) {
      mState.markers.forEach((m, idx) => {
        if (idx < this.beacons.length) {
          this.beacons[idx].setPosition(m.x, m.z, m.color, m.radius);
        }
      });
    } else if (this.activeSideMission) {
      const sm = this.activeSideMission;
      const colHex = parseInt(sm.def.color.replace('#', ''), 16) || 0xfacc15;
      const id = sm.def.id;
      if (id === 'race_palma' || id === 'courier_sanvalley') {
        const cp = sm.checkpoints[sm.cpIdx];
        if (cp) this.beacons[0].setPosition(cp.x, cp.z, colHex, 6.0);
      } else if (id === 'raid_steelcity') {
        let bIdx = 0;
        for (const p of sm.pickups) {
          if (!p.collected && bIdx < this.beacons.length) {
            this.beacons[bIdx++].setPosition(p.x, p.z, 0xfbbf24, 3.0);
          }
        }
        if (bIdx === 0) {
          for (const e of sm.enemies) {
            if (e.alive && bIdx < this.beacons.length) {
              this.beacons[bIdx++].setPosition(e.x, e.z, 0xef4444, 2.5);
            }
          }
        }
      } else if (id === 'heist_palma_car') {
        if (sm.stage === 0 && sm.targetCar && !sm.targetCar.destroyed) {
          this.beacons[0].setPosition(sm.targetCar.x, sm.targetCar.z, 0xec4899, 4.2);
        } else {
          this.beacons[0].setPosition(LANDMARKS.garageSpawn.x, LANDMARKS.garageSpawn.z, 0x4ade80, 5.5);
        }
      } else if (id === 'raid_fortvera') {
        if (sm.stage === 0) {
          let bIdx = 0;
          for (const p of sm.pickups) {
            if (!p.collected && bIdx < this.beacons.length) {
              this.beacons[bIdx++].setPosition(p.x, p.z, 0xfbbf24, 3.2);
            }
          }
        } else {
          this.beacons[0].setPosition(LANDMARKS.docksEntry.x, LANDMARKS.docksEntry.z, 0x06b6d4, 6.0);
        }
      } else if (id === 'stunt_tour') {
        let bIdx = 0;
        for (const st of sm.stuntTargets) {
          if (!st.done && bIdx < this.beacons.length) {
            this.beacons[bIdx++].setPosition(st.x, st.z, 0xc084fc, 5.2);
          }
        }
      } else if (id === 'squad_heist_casino' || id === 'squad_convoy_intercept') {
        if (sm.stage === 0) {
          let bIdx = 0;
          for (const p of sm.pickups) {
            if (!p.collected && bIdx < this.beacons.length) {
              this.beacons[bIdx++].setPosition(p.x, p.z, 0xfbbf24, 3.2);
            }
          }
          if (bIdx === 0) {
            for (const e of sm.enemies) {
              if (e.alive && bIdx < this.beacons.length) {
                this.beacons[bIdx++].setPosition(e.x, e.z, 0xef4444, 2.6);
              }
            }
          }
        } else {
          this.beacons[0].setPosition(LANDMARKS.garageSpawn.x, LANDMARKS.garageSpawn.z, 0x4ade80, 6.0);
        }
      } else if (id === 'squad_starfish_siege') {
        let bIdx = 0;
        for (const e of sm.enemies) {
          if (e.alive && bIdx < this.beacons.length) {
            this.beacons[bIdx++].setPosition(e.x, e.z, e.role === 'boss' ? 0xff2a6d : 0xef4444, 2.8);
          }
        }
      } else if (id === 'squad_grand_finale') {
        if (sm.stage === 0) {
          const cp = sm.checkpoints[sm.cpIdx];
          if (cp) this.beacons[0].setPosition(cp.x, cp.z, 0xfacc15, 6.5);
        } else {
          let bIdx = 0;
          for (const e of sm.enemies) {
            if (e.alive && bIdx < this.beacons.length) {
              this.beacons[bIdx++].setPosition(e.x, e.z, e.role === 'boss' ? 0xff2a6d : 0xef4444, 3.0);
            }
          }
        }
      }
    } else if (this.activeWorldEvent) {
      this.beacons[0].setPosition(this.activeWorldEvent.x, this.activeWorldEvent.z, 0xfbbf24, 5.2);
    } else if (this.remoteCoopMission?.active) {
      for (let i = 0; i < Math.min(this.remoteCoopMission.markers.length, this.beacons.length); i++) {
        const m = this.remoteCoopMission.markers[i];
        const colHex = parseInt(m.color.replace('#', ''), 16) || 0xfacc15;
        this.beacons[i].setPosition(m.x, m.z, colHex, 5.2);
      }
    } else if (this.mpRaceActive) {
      const cp = this.mpRaceCheckpoints[this.mpRaceIdx];
      if (cp) this.beacons[0].setPosition(cp.x, cp.z, 0x05d9e8, 6.2);
    } else if (this.taxiJob) {
      this.beacons[0].setPosition(this.taxiJob.destX, this.taxiJob.destZ, 0xfacc15, 6.0);
    } else if (this.streetRaceActive) {
      const cp = this.streetRacePoints[this.streetRaceIdx];
      if (cp) this.beacons[0].setPosition(cp.x, cp.z, 0x05d9e8, 5.5);
    } else if (this.vigilanteActive && this.vigilanteTargetCar && !this.vigilanteTargetCar.destroyed) {
      this.beacons[0].setPosition(this.vigilanteTargetCar.x, this.vigilanteTargetCar.z, 0xef4444, 3.8);
    } else {
      const next = this.missions.getNextStoryMission();
      if (next) {
        this.beacons[0].setPosition(next.startPos.x, next.startPos.z, 0xfacc15, 3.2);
        if (this.missionTriggerCooldown <= 0 && this.player.y < 3) {
          const d = Math.hypot(this.player.x - next.startPos.x, this.player.z - next.startPos.z);
          if (d < 4.8) {
            if (this.mp.isGuestMirrorMode()) {
              this.missionTriggerCooldown = 6;
              this.mp.requestCoopMissionStart(next.id);
            } else {
              this.launchStoryMission(next.id, false);
            }
          }
        }
      } else if (this.isPostStoryUnlocked()) {
        const nextSide = POST_STORY_MISSIONS.find((s) => !this.completedSideMissions.has(s.id));
        if (nextSide) {
          const colHex = parseInt(nextSide.color.replace('#', ''), 16) || 0x22d3ee;
          this.beacons[0].setPosition(nextSide.startPos.x, nextSide.startPos.z, colHex, 3.6);
          if (this.missionTriggerCooldown <= 0 && this.player.y < 3) {
            const d = Math.hypot(this.player.x - nextSide.startPos.x, this.player.z - nextSide.startPos.z);
            if (d < 5.0) {
              this.missionTriggerCooldown = 4;
              this.startPostStoryMission(nextSide.id);
            }
          }
        }
      }
    }
  }

  private updateDialogue(dt: number): void {
    if (this.activeDialogue) {
      this.dialogueTimer -= dt;
      // Keep the current dialogue card visible cleanly while voice finishes (max +3.5s grace)
      if (this.dialogueTimer <= 0 && (!this.audio.isVoiceSpeaking() || this.dialogueTimer <= -3.5)) {
        this.activeDialogue = null;
        this.hud.showDialogue(null);
      }
    }
    if (!this.activeDialogue && this.dialogueQueue.length > 0) {
      this.activeDialogue = this.dialogueQueue.shift()!;
      this.dialogueTimer = Math.max(this.activeDialogue.duration, 2.8);
      this.hud.showDialogue(this.activeDialogue);
      const voiceKey = this.activeDialogue.voiceKey ?? this.activeDialogue.speaker ?? 'mateo';
      this.audio.speakDialogue(this.activeDialogue.text, voiceKey, {
        isPhone: this.activeDialogue.isPhone,
        seed: this.activeDialogue.voiceSeed,
      });
    }
  }

  private updateCamera(dt: number): void {
    const insideRoom = this.interiors.isInside();
    if (this.activeGymWorkout && insideRoom) {
      const a = this.activeGymWorkout.anchor;
      const sway = Math.sin(this.elapsed * 0.75) * 0.08;
      const desiredGymPos = new THREE.Vector3(a.camPos.x + sway, a.camPos.y + Math.cos(this.elapsed * 0.6) * 0.03, a.camPos.z);
      const desiredGymLook = a.camLook.clone();
      if (this.camPos.distanceTo(desiredGymPos) > 18) {
        this.camPos.copy(desiredGymPos);
        this.camLook.copy(desiredGymLook);
      } else {
        const smoothGym = 1 - Math.exp(-8.5 * dt);
        this.camPos.lerp(desiredGymPos, smoothGym);
        this.camLook.lerp(desiredGymLook, smoothGym);
      }
      this.camera.fov = THREE.MathUtils.lerp(this.camera.fov, Math.min(62, this.settings.fov), Math.min(1, dt * 6));
      this.camera.updateProjectionMatrix();
      const shakeAmp = this.settings.screenShake ? this.screenShake : 0;
      const sx = (Math.random() - 0.5) * shakeAmp;
      const sy = (Math.random() - 0.5) * shakeAmp;
      this.camera.position.set(this.camPos.x + sx, this.camPos.y + sy, this.camPos.z);
      this.camera.lookAt(this.camLook);
      return;
    }

    const inCar = !!this.player.vehicle;
    const asPassenger = !!this.mpPassenger;
    const isFlying = Boolean(this.player.vehicle?.spec.canFly && this.player.y > 1.5);
    const camDistMul =
      (this.settings.cameraDistance === 'close' ? 0.78 : this.settings.cameraDistance === 'far' ? 1.32 : 1.0) *
      (this.cameraViewMode === 1 ? 0.76 : this.cameraViewMode === 2 ? 1.34 : 1.0);
    const dist = this.sittingBench
      ? 6.6
      : insideRoom
      ? 3.6
      : asPassenger
      ? (this.mouseDown ? 4.4 : 6.4) * camDistMul
      : (isFlying ? 13.5 : inCar ? 10.2 : 5.4) * camDistMul;
    const height = this.sittingBench
      ? 2.65
      : insideRoom
      ? 1.95
      : asPassenger
      ? 2.15
      : isFlying
      ? 4.8
      : inCar
      ? 3.8
      : 2.35;
    const shoulder = this.sittingBench ? 1.15 : insideRoom ? 0.48 : asPassenger ? 0.78 : inCar ? 0 : 0.72;

    const fwdX = Math.sin(this.camYaw);
    const fwdZ = Math.cos(this.camYaw);
    const rightX = -Math.cos(this.camYaw);
    const rightZ = Math.sin(this.camYaw);

    const baseY = this.player.y;
    const desiredPos = new THREE.Vector3(
      this.player.x - fwdX * dist * Math.cos(this.camPitch) + rightX * shoulder,
      Math.max(baseY < -0.5 ? baseY + 1.6 : 1.1, baseY + height + dist * Math.sin(this.camPitch)),
      this.player.z - fwdZ * dist * Math.cos(this.camPitch) + rightZ * shoulder
    );

    if (insideRoom) {
      const b = this.interiors.bounds;
      desiredPos.x = THREE.MathUtils.clamp(desiredPos.x, b.minX + 0.55, b.maxX - 0.55);
      desiredPos.z = THREE.MathUtils.clamp(desiredPos.z, b.minZ + 0.55, b.maxZ - 0.55);
      desiredPos.y = THREE.MathUtils.clamp(desiredPos.y, 1.0, b.ceilingY - 0.45);
    } else {
      this.world.clampCameraInTunnels(desiredPos, this.player.x, this.player.y, this.player.z);
    }

    const vt = this.sittingBench?.viewTarget;
    const desiredLook = vt
      ? new THREE.Vector3(vt.x, vt.y, vt.z)
      : new THREE.Vector3(
          this.player.x + fwdX * (insideRoom ? 7 : inCar ? 9 : 14) + rightX * shoulder * 0.4,
          baseY + (inCar ? 1.5 : 1.52 - Math.sin(this.camPitch) * (insideRoom ? 2.1 : 3.5)),
          this.player.z + fwdZ * (insideRoom ? 7 : inCar ? 9 : 14) + rightZ * shoulder * 0.4
        );

    const smooth = 1 - Math.exp(-(inCar ? 8.5 : 14) * dt);
    this.camPos.lerp(desiredPos, smooth);
    this.camLook.lerp(desiredLook, smooth);

    if (insideRoom) {
      const b = this.interiors.bounds;
      this.camPos.x = THREE.MathUtils.clamp(this.camPos.x, b.minX + 0.5, b.maxX - 0.5);
      this.camPos.z = THREE.MathUtils.clamp(this.camPos.z, b.minZ + 0.5, b.maxZ - 0.5);
      this.camPos.y = THREE.MathUtils.clamp(this.camPos.y, 1.0, b.ceilingY - 0.4);
    } else {
      this.world.clampCameraInTunnels(this.camPos, this.player.x, this.player.y, this.player.z);
    }

    const baseFov = this.settings.fov;
    const targetFov =
      inCar && this.player.vehicle!.isNitroActive
        ? Math.min(98, baseFov + 13)
        : isFlying
        ? Math.min(94, baseFov + 8)
        : inCar
        ? Math.min(90, baseFov + 4)
        : baseFov;
    this.camera.fov = THREE.MathUtils.lerp(this.camera.fov, targetFov, Math.min(1, dt * 6));
    this.camera.updateProjectionMatrix();

    const shakeAmp = this.settings.screenShake ? this.screenShake : 0;
    const sx = (Math.random() - 0.5) * shakeAmp;
    const sy = (Math.random() - 0.5) * shakeAmp;
    this.camera.position.set(this.camPos.x + sx, this.camPos.y + sy, this.camPos.z);
    this.camera.lookAt(this.camLook);
  }

  private updateHudAndMinimap(dt = 0.016): void {
    this.hudAccum += dt;
    this.minimapAccum += dt;
    const quickKey = `${Math.round(this.player.hp)}|${Math.round(this.player.armor)}|${this.player.weapon}|${this.player.ammo[this.player.weapon] ?? 0}|${this.player.vehicle ? this.player.vehicle.id : 0}|${this.wantedLevel}|${this.cash}`;
    const forceHud = quickKey !== this.lastHudSnapKey;
    const hudDue = forceHud || this.hudAccum >= 0.05;
    // Smooth 60 Hz cap for pre-baked 1-blit minimap (stays silky even on 120/144 Hz screens!)
    const minimapDue = this.settings.showMinimap && this.minimapAccum >= 0.016;
    if (!hudDue && !minimapDue) return;

    const insideRoom = this.interiors.isInside();
    const activeBld = this.interiors.activeBuilding;
    const mapX = insideRoom ? this.interiors.returnPos.x : this.player.x;
    const mapZ = insideRoom ? this.interiors.returnPos.z : this.player.z;
    const district = getDistrictAt(mapX, mapZ);
    const localMHud = this.missions.getHudState();
    const remoteCoopDef = this.remoteCoopMission?.missionId
      ? MISSIONS.find((m) => m.id === this.remoteCoopMission!.missionId)
      : undefined;
    const mHud =
      !localMHud.activeMission && this.remoteCoopMission?.active
        ? {
            activeMission: remoteCoopDef
              ? { ...remoteCoopDef, title: `🤝 ${this.remoteCoopMission.title}` }
              : {
                  id: this.remoteCoopMission.missionId || 1,
                  act: 'КООП',
                  code: 'CO-OP',
                  title: `🤝 ${this.remoteCoopMission.title}`,
                  subtitle: 'Кооперативный режим',
                  protagonist: this.player.protagonist,
                  giver: 'max' as const,
                  giverName: 'Кооператив',
                  description: '',
                  rewardCash: 0,
                  unlockText: '',
                  startPos: { x: 0, z: 0 },
                },
            objectiveText: this.remoteCoopMission.objectiveText,
            subText: this.remoteCoopMission.subText,
            timerSeconds: this.remoteCoopMission.timerSeconds,
            bossName: this.remoteCoopMission.bossName,
            bossHpRatio: this.remoteCoopMission.bossHpRatio,
            markers: this.remoteCoopMission.markers.map((mk) => ({
              x: mk.x,
              z: mk.z,
              radius: 5,
              color: parseInt(mk.color.replace('#', ''), 16) || 0xfacc15,
              type: 'goto' as const,
              label: mk.label,
            })),
          }
        : localMHud;

    if (hudDue) {
      this.hudAccum = 0;
      this.lastHudSnapKey = quickKey;
    }

    let interactPrompt = '';
    if (this.activeGymWorkout) {
      interactPrompt = '';
    } else if (this.mpPassenger) {
      interactPrompt = `🚗 Пассажир у ${this.mpPassenger.driverName} (место #${this.mpPassenger.seatIdx}) • ЛКМ — стрельба из окна • [1–5] — оружие • [F] — выйти`;
    } else if (insideRoom) {
      const st = this.interiors.getNearestStation(this.player.x, this.player.z);
      if (st) interactPrompt = st.prompt;
    } else if (this.sittingBench) {
      interactPrompt = `🪑 ${this.sittingBench.name} • [E] или [WASD] — Встать`;
    } else {
      const nearFriendCar =
        !this.player.vehicle && this.mp.isConnected()
          ? this.mp.findNearbyRemoteDriverCar(this.player.x, this.player.z, 5.8)
          : null;
      if (nearFriendCar) {
        interactPrompt = `Нажми [F] — 🚗 Сесть пассажиром к ${nearFriendCar.driverName} (стрельба из окна ЛКМ!)`;
      } else {
        const cctvTerm = this.getNearbyCctvTerminal();
        if (cctvTerm) {
          interactPrompt =
            this.cctvRecordings > 0
              ? `Нажми [E] — 💻 ${cctvTerm.name}: Стереть записи CCTV (${this.cctvRecordings})`
              : `Нажми [E] — 💻 ${cctvTerm.name} (База чиста)`;
        } else {
          const nearbyBuilding = this.getNearbyInteractiveBuilding();
          if (nearbyBuilding) {
            interactPrompt = `Нажми [E] — 🚪 Войти внутрь: ${nearbyBuilding.icon} ${nearbyBuilding.name}`;
          } else {
            const streetObj = this.getNearbyStreetInteractable();
            if (streetObj) {
              interactPrompt = this.getStreetInteractablePrompt(streetObj);
            } else if (!this.player.vehicle) {
              const nearSyncedCar = this.mp.isGuestMirrorMode()
                ? this.mp.findNearbySyncedVehicle(this.player.x, this.player.z, 5.4)
                : null;
              if (nearSyncedCar) {
                interactPrompt = `Нажми [F] чтобы сесть в машину (${nearSyncedCar.isPolice ? 'Полиция' : 'Авто'})`;
              } else {
                const npc = this.getNearbyTalkableNpc();
                if (npc) {
                  interactPrompt = `Нажми [E] — 💬 Поговорить с прохожим`;
                } else {
                  for (const v of this.vehicles) {
                    if (v.destroyed || v.locked || !v.rig.root.visible) continue;
                    if (Math.hypot(v.x - this.player.x, v.z - this.player.z) < 5.4) {
                      interactPrompt = v.spec.isMoto
                        ? `Нажми [F] чтобы сесть на ${v.spec.name}`
                        : `Нажми [F] — сесть в ${v.spec.name} • [K] — 🧳 переодеться из багажника`;
                      break;
                    }
                  }
                }
              }
            }
          }
        }
      }
    }

    const pv = this.player.vehicle;
    const radio = this.audio.getRadioStation();
    const myPassengers = pv && this.mp.isConnected() ? this.mp.getPassengersOfDriver(this.mp.getSelfId()) : [];

    let vehicleExtraHint = '';
    if (pv?.spec.canFly) {
      const alt = Math.max(0, Math.round(pv.y));
      vehicleExtraHint = `🚀 АЭРО-ПОЛЁТ • Высота: ${alt} м • [Пробел] ↑ [C/X/Ctrl] ↓ • [Shift] Турбо`;
    } else if (pv?.type === 'police_boat') {
      vehicleExtraHint = `🚤 ПАТРУЛЬНЫЙ КАТЕР «Шторм-ПД» • [Shift] Форсаж • [F] Выход у берега`;
    } else if (pv?.spec.isAquatic) {
      vehicleExtraHint = `🌊 Глубина: ${pv.y < -0.2 ? `${Math.abs(pv.y).toFixed(1)}м` : 'Поверхность'} • X ↓ / Пробел ↑`;
    } else if (pv?.type === 'police') {
      vehicleExtraHint = this.vigilanteActive ? '🚓 ПАТРУЛЬ АКТИВЕН [B — стоп]' : '🚓 Нажми [B] для режима Патруля';
    } else if (pv?.isTaxi) {
      vehicleExtraHint = this.taxiJob
        ? `🚕 ТАКСИ АКТИВНО • [H — стоп] • [L] Фары`
        : `🚕 Нажми [H] чтобы взять пассажира! • [L] Фары`;
    } else if (pv) {
      vehicleExtraHint =
        myPassengers.length > 0
          ? `👥 В салоне: ${myPassengers.map((p) => p.name).join(', ')} • [L] Фары • [C] Камера`
          : `💡 [L] Фары • [C] Камера • [H] Гудок`;
    }

    let sideActivityText = '';
    let sideActivitySub = '';
    let sideTimer: number | null = null;
    if (this.activeSideMission) {
      sideActivityText = this.activeSideMission.objectiveText;
      sideActivitySub = this.activeSideMission.subText;
      sideTimer = this.activeSideMission.timer;
    } else if (this.mpRaceActive) {
      sideActivityText = `🏁 Онлайн-гонка: ${this.mpRaceName} (${this.mpRaceIdx} / ${this.mpRaceCheckpoints.length})`;
      sideActivitySub = `Время: ${this.mpRaceElapsed.toFixed(1)}с • Приз победителю: +$3,000!`;
    } else if (this.taxiJob) {
      sideActivityText = `🚕 Такси Санта-Вера → «${this.taxiJob.destName}»`;
      sideActivitySub = `Тариф: $${this.taxiJob.fare} + чаевые за скорость • Серия: ${this.taxiJob.streak}`;
      sideTimer = this.taxiJob.timer;
    } else if (this.streetRaceActive) {
      sideActivityText = `🏁 Стрит-рейсинг Санта-Веры (${this.streetRaceIdx} / ${this.streetRacePoints.length})`;
      sideActivitySub = 'Гони к голубому маяку! Приз: $2,500';
      sideTimer = this.streetRaceTimer;
    } else if (this.vigilanteActive) {
      sideActivityText = `🚓 Патруль «Центурион» — Уровень ${this.vigilanteLevel}`;
      sideActivitySub = 'Перехвати и уничтожь красный маркер беглеца (+$1,500)';
    } else if (this.activeWorldEvent) {
      sideActivityText = this.activeWorldEvent.title;
      sideActivitySub = 'Случайное событие Санта-Веры — успей до окончания таймера!';
      sideTimer = this.activeWorldEvent.timer;
    }

    let activePoliceUnits = 0;
    for (let i = 0; i < this.vehicles.length; i++) {
      const v = this.vehicles[i];
      if (v.role === 'police' && !v.destroyed && v !== this.player.vehicle) activePoliceUnits++;
    }
    for (let i = 0; i < this.actors.length; i++) {
      const a = this.actors[i];
      if (a.alive && a.role === 'police') activePoliceUnits++;
    }

    let activeWitnessRemaining = 0;
    for (const a of this.actors) {
      if (a.alive && a.witnessCallTimer > activeWitnessRemaining) {
        activeWitnessRemaining = a.witnessCallTimer;
      }
    }

    const wantedInfo: WantedHudState = {
      stars: this.wantedLevel,
      phase: this.wantedPhase,
      evadeProgress:
        this.wantedPhase === 'searching' && this.evadeDuration > 0
          ? 1 - Math.max(0, this.evadeTimer) / this.evadeDuration
          : 0,
      arrestProgress: this.arrestTimer,
      inSight: this.playerInPoliceSight,
      hiddenBonus: this.hiddenBonusActive,
      activeUnits: activePoliceUnits,
      chopperActive: !!this.pursuitChopper,
      roadblocksActive: this.roadblocks.length,
      dispatchCode: this.dispatchCode,
      dispatchText: this.dispatchText,
      dispatchTimer: this.dispatchTimer,
      heat: this.heat,
      wearingMask: this.player.wearingMask,
      faceKnown: this.faceKnown,
      outfitKnown: this.knownOutfitId !== null && this.knownOutfitId === this.player.activeOutfit,
      vehicleFlagged: !!(this.player.vehicle && this.flaggedVehicles.has(this.player.vehicle)),
      vehicleTrackerTimer: this.vehicleTrackerTimer,
      cctvFootageCount: this.cctvRecordings,
      armedExposed: this.armedExposed,
      squadExposed: this.squadExposed,
      witnessCalling: activeWitnessRemaining > 0,
      witnessCallRemaining: activeWitnessRemaining,
      cordonLabel: this.getCordonLabel(this.wantedLevel),
      activeCrimeZones: this.crimeZones.length,
      nearTrunk: !!this.getNearbyTrunkVehicle(),
      nearCctvTerminal: !!this.getNearbyCctvTerminal(),
    };

    if (hudDue) {
      this.hud.updateHud({
      cash: this.cash,
      hp: this.player.hp,
      maxHp: this.player.maxHp,
      armor: this.player.armor,
      maxArmor: this.player.maxArmor,
      protagonist: this.player.protagonist,
      unlockedProtagonists: this.freeRoamMode
        ? new Set<ProtagonistId>(['mateo', 'viki', 'danny'])
        : this.unlockedProtagonists,
      specialMeter: this.player.specialMeter,
      specialActive: this.player.specialActiveTimer > 0,
      wantedLevel: this.wantedLevel,
      wantedCooling: this.wantedCooling,
      wantedInfo,
      physique: {
        fat: this.player.fat,
        muscle: this.player.muscle,
        gymTank: this.player.wearingGymTank,
        ...this.player.getPhysiqueModifiers(),
      },
      clock: this.world.getFormattedClock(),
      timePhaseLabel: this.world.getTimePhaseLabel(),
      districtName: activeBld ? `${activeBld.icon} ${activeBld.name}` : district.name,
      districtAccent: activeBld ? activeBld.color : district.accent,
      weapon: this.player.weapon,
      unlockedWeapons: this.player.unlockedWeapons,
      ammo: this.player.ammo,
      inVehicle: !!pv,
      vehicleName: pv ? pv.spec.name : '',
      vehicleExtraHint,
      speedKmh: pv ? Math.abs(pv.speed) * 4.4 : 0,
      nitro: pv ? pv.nitro : 0,
      radioStationName: radio.name,
      radioAccent: radio.accent,
      interactPrompt,
      damageFlash: this.player.damageFlash,
      missionHud: mHud,
      sideActivityText,
      sideActivitySub,
      sideTimer,
      completedMissions: this.missions.completedMissions,
      completedSideMissions: this.completedSideMissions,
      activeSideMissionId: this.activeSideMission?.def.id ?? null,
      collectedBriefcases: this.collectedBriefcases,
      freeRoamMode: this.freeRoamMode,
      ownedBusinesses: this.ownedBusinesses,
      hasPetDog: !!this.petDog,
      squadCount: this.freeRoamSquad.length + (this.activeSideMission?.allies.length ?? 0),
      timePreset: this.world.timePreset,
      weather: this.world.weather,
      muted: this.audio.isMuted(),
      showCrosshair: !pv && !insideRoom && !this.sittingBench && this.player.weapon !== 'fists',
    });
    }

    if (!minimapDue) return;
    this.minimapAccum = 0;

    const blips: MinimapBlip[] = [];
    let primaryTarget: { x: number; z: number; color: string } | null = null;

    if (mHud.activeMission) {
      for (const m of mHud.markers) {
        const hexStr = `#${m.color.toString(16).padStart(6, '0')}`;
        blips.push({ x: m.x, z: m.z, color: hexStr, size: 5.5, shape: 'diamond', pulse: true });
        if (!primaryTarget) primaryTarget = { x: m.x, z: m.z, color: hexStr };
      }
    } else if (this.activeSideMission) {
      const sm = this.activeSideMission;
      const col = sm.def.color;
      const id = sm.def.id;
      if (id === 'race_palma' || id === 'courier_sanvalley') {
        const cp = sm.checkpoints[sm.cpIdx];
        if (cp) {
          blips.push({ x: cp.x, z: cp.z, color: col, size: 6, shape: 'diamond', pulse: true });
          primaryTarget = { x: cp.x, z: cp.z, color: col };
        }
      } else if (id === 'raid_steelcity') {
        for (const p of sm.pickups) {
          if (!p.collected) {
            blips.push({ x: p.x, z: p.z, color: '#fbbf24', size: 5.2, shape: 'diamond', pulse: true });
            if (!primaryTarget) primaryTarget = { x: p.x, z: p.z, color: '#fbbf24' };
          }
        }
        if (!primaryTarget) {
          const aliveE = sm.enemies.find((e) => e.alive);
          if (aliveE) primaryTarget = { x: aliveE.x, z: aliveE.z, color: '#ef4444' };
        }
      } else if (id === 'heist_palma_car') {
        if (sm.stage === 0 && sm.targetCar && !sm.targetCar.destroyed) {
          blips.push({ x: sm.targetCar.x, z: sm.targetCar.z, color: '#ec4899', size: 6, shape: 'diamond', pulse: true });
          primaryTarget = { x: sm.targetCar.x, z: sm.targetCar.z, color: '#ec4899' };
        } else {
          blips.push({
            x: LANDMARKS.garageSpawn.x,
            z: LANDMARKS.garageSpawn.z,
            color: '#4ade80',
            size: 6,
            shape: 'diamond',
            pulse: true,
          });
          primaryTarget = { x: LANDMARKS.garageSpawn.x, z: LANDMARKS.garageSpawn.z, color: '#4ade80' };
        }
      } else if (id === 'raid_fortvera') {
        if (sm.stage === 0) {
          for (const p of sm.pickups) {
            if (!p.collected) {
              blips.push({ x: p.x, z: p.z, color: '#fbbf24', size: 5.4, shape: 'diamond', pulse: true });
              if (!primaryTarget) primaryTarget = { x: p.x, z: p.z, color: '#fbbf24' };
            }
          }
        } else {
          blips.push({
            x: LANDMARKS.docksEntry.x,
            z: LANDMARKS.docksEntry.z,
            color: '#06b6d4',
            size: 6,
            shape: 'diamond',
            pulse: true,
          });
          primaryTarget = { x: LANDMARKS.docksEntry.x, z: LANDMARKS.docksEntry.z, color: '#06b6d4' };
        }
      } else if (id === 'stunt_tour') {
        for (const st of sm.stuntTargets) {
          if (!st.done) {
            blips.push({ x: st.x, z: st.z, color: '#c084fc', size: 5.5, shape: 'diamond', pulse: true });
            if (!primaryTarget) primaryTarget = { x: st.x, z: st.z, color: '#c084fc' };
          }
        }
      } else if (id === 'squad_heist_casino' || id === 'squad_convoy_intercept') {
        if (sm.stage === 0) {
          for (const p of sm.pickups) {
            if (!p.collected) {
              blips.push({ x: p.x, z: p.z, color: '#fbbf24', size: 5.4, shape: 'diamond', pulse: true });
              if (!primaryTarget) primaryTarget = { x: p.x, z: p.z, color: '#fbbf24' };
            }
          }
          if (!primaryTarget) {
            const e = sm.enemies.find((en) => en.alive);
            if (e) primaryTarget = { x: e.x, z: e.z, color: '#ef4444' };
          }
        } else {
          blips.push({ x: LANDMARKS.garageSpawn.x, z: LANDMARKS.garageSpawn.z, color: '#4ade80', size: 6.2, shape: 'diamond', pulse: true });
          primaryTarget = { x: LANDMARKS.garageSpawn.x, z: LANDMARKS.garageSpawn.z, color: '#4ade80' };
        }
      } else if (id === 'squad_starfish_siege') {
        const e = sm.enemies.find((en) => en.alive);
        if (e) {
          primaryTarget = { x: e.x, z: e.z, color: e.role === 'boss' ? '#ff2a6d' : '#ef4444' };
        }
      } else if (id === 'squad_grand_finale') {
        if (sm.stage === 0) {
          const cp = sm.checkpoints[sm.cpIdx];
          if (cp) {
            blips.push({ x: cp.x, z: cp.z, color: '#facc15', size: 6.4, shape: 'diamond', pulse: true });
            primaryTarget = { x: cp.x, z: cp.z, color: '#facc15' };
          }
        } else {
          const e = sm.enemies.find((en) => en.alive);
          if (e) primaryTarget = { x: e.x, z: e.z, color: '#facc15' };
        }
      }
    } else if (this.activeWorldEvent) {
      blips.push({ x: this.activeWorldEvent.x, z: this.activeWorldEvent.z, color: '#fbbf24', size: 6.0, shape: 'star', pulse: true });
      primaryTarget = { x: this.activeWorldEvent.x, z: this.activeWorldEvent.z, color: '#fbbf24' };
    } else if (this.mpRaceActive) {
      const cp = this.mpRaceCheckpoints[this.mpRaceIdx];
      if (cp) {
        blips.push({ x: cp.x, z: cp.z, color: '#05d9e8', size: 6.2, shape: 'diamond', pulse: true });
        primaryTarget = { x: cp.x, z: cp.z, color: '#05d9e8' };
      }
    } else if (this.taxiJob) {
      blips.push({ x: this.taxiJob.destX, z: this.taxiJob.destZ, color: '#facc15', size: 6, shape: 'diamond', pulse: true });
      primaryTarget = { x: this.taxiJob.destX, z: this.taxiJob.destZ, color: '#facc15' };
    } else if (this.streetRaceActive) {
      const cp = this.streetRacePoints[this.streetRaceIdx];
      if (cp) {
        blips.push({ x: cp.x, z: cp.z, color: '#05d9e8', size: 6, shape: 'diamond', pulse: true });
        primaryTarget = { x: cp.x, z: cp.z, color: '#05d9e8' };
      }
    } else if (this.vigilanteActive && this.vigilanteTargetCar && !this.vigilanteTargetCar.destroyed) {
      const c = this.vigilanteTargetCar;
      blips.push({ x: c.x, z: c.z, color: '#ef4444', size: 5.8, shape: 'diamond', pulse: true });
      primaryTarget = { x: c.x, z: c.z, color: '#ef4444' };
    } else {
      const next = this.missions.getNextStoryMission();
      if (next) {
        blips.push({ x: next.startPos.x, z: next.startPos.z, color: '#facc15', size: 6, shape: 'diamond', pulse: true });
        primaryTarget = { x: next.startPos.x, z: next.startPos.z, color: '#facc15' };
      } else if (this.isPostStoryUnlocked()) {
        const nextSide = POST_STORY_MISSIONS.find((s) => !this.completedSideMissions.has(s.id));
        if (nextSide) {
          blips.push({
            x: nextSide.startPos.x,
            z: nextSide.startPos.z,
            color: nextSide.color,
            size: 6,
            shape: 'diamond',
            pulse: true,
          });
          primaryTarget = { x: nextSide.startPos.x, z: nextSide.startPos.z, color: nextSide.color };
        }
      }
    }

    // Subtle pulsing gold radar blips for nearby uncollected Golden Briefcases!
    for (const bc of HIDDEN_BRIEFCASES) {
      if (this.collectedBriefcases.has(bc.id)) continue;
      if (Math.hypot(bc.x - mapX, bc.z - mapZ) < 220) {
        blips.push({ x: bc.x, z: bc.z, color: '#fbbf24', size: 3.3, shape: 'diamond', pulse: true });
      }
    }

    // Online Multiplayer players + Host-synced police/enemies on radar!
    if (this.mp.isConnected()) {
      for (const rp of this.mp.getRemotePlayersList()) {
        blips.push({
          x: rp.x,
          z: rp.z,
          color: rp.isHost ? '#fbbf24' : '#05d9e8',
          size: 5.4,
          shape: 'star',
          pulse: true,
        });
      }
      if (this.mp.isGuestMirrorMode()) {
        for (const wb of this.mp.getSyncedWorldMinimapBlips(this.wantedLevel)) {
          blips.push(wb);
        }
      }
    }

    if (this.petDog && !this.player.vehicle) {
      blips.push({ x: this.petDog.x, z: this.petDog.z, color: '#fbbf24', size: 3.2, shape: 'circle' });
    }

    for (const a of this.actors) {
      if (!a.alive) continue;
      if (a.role === 'ally') {
        blips.push({
          x: a.x,
          z: a.z,
          color: '#2dd4bf',
          size: 4.2,
          shape: 'circle',
          pulse: true,
        });
      } else if (a.role === 'syndicate' || a.role === 'boss') {
        blips.push({
          x: a.x,
          z: a.z,
          color: a.role === 'boss' ? '#ff2a6d' : '#ef4444',
          size: a.role === 'boss' ? 5.5 : 3.4,
          shape: 'circle',
        });
      } else if (a.role === 'civilian' && a.witnessCallTimer > 0) {
        // Pulsing yellow witness marker while they are actively dialing 911 so player can intercept!
        blips.push({
          x: a.x,
          z: a.z,
          color: '#facc15',
          size: 4.8,
          shape: 'circle',
          pulse: true,
        });
      }
    }

    // Show cyan CCTV Server Terminals on minimap when player has surveillance footage to wipe!
    if (this.cctvRecordings > 0) {
      for (const term of this.cctvTerminals) {
        blips.push({
          x: term.x,
          z: term.z,
          color: '#06b6d4',
          size: 4.4,
          shape: 'square',
          pulse: true,
        });
      }
    }

    for (const v of this.vehicles) {
      if (v.destroyed) continue;
      if (v.role === 'syndicate_chase') {
        blips.push({ x: v.x, z: v.z, color: '#f97316', size: 4, shape: 'square' });
      } else if (v.type === 'hovercar' && v !== this.player.vehicle) {
        blips.push({ x: v.x, z: v.z, color: '#05d9e8', size: 3.8, shape: 'circle' });
      }
    }

    // Build Crime Zones + active severity-scaled Wanted Cordon perimeter for minimap (NO police radar!)
    const mapCrimeZones: MinimapCrimeZone[] = this.crimeZones.map((cz) => ({
      x: cz.x,
      z: cz.z,
      radius: cz.radius,
      severity: cz.severity,
      isActiveCordon: false,
      label: cz.districtName,
    }));
    if (this.wantedLevel > 0 && this.lastKnownPos) {
      mapCrimeZones.push({
        x: this.lastKnownPos.x,
        z: this.lastKnownPos.z,
        radius: this.getCordonRadius(this.wantedLevel),
        severity: this.wantedLevel,
        isActiveCordon: true,
        label: this.getCordonLabel(this.wantedLevel),
      });
    }

    this.minimap.render(
      mapX,
      mapZ,
      this.camYaw,
      this.player.yaw,
      this.world.footprints,
      blips,
      primaryTarget,
      this.elapsed,
      this.wantedLevel,
      this.wantedPhase,
      [],
      this.lastKnownPos,
      mapCrimeZones
    );
  }

  // ==========================================
  // SAVE / LOAD PROGRESS
  // ==========================================
  // SETTINGS & SAVE / LOAD SYSTEM
  // ==========================================

  private loadSettings(): void {
    try {
      const raw = localStorage.getItem(SETTINGS_KEY);
      if (!raw) {
        this.settings = { ...DEFAULT_SETTINGS, language: getLanguage() };
        return;
      }
      const parsed = JSON.parse(raw) as Partial<GameSettings>;
      this.settings = { ...DEFAULT_SETTINGS, ...parsed };
      if (this.settings.language === 'ru' || this.settings.language === 'en') {
        setLanguage(this.settings.language, true);
      } else {
        this.settings.language = getLanguage();
      }
    } catch {
      this.settings = { ...DEFAULT_SETTINGS, language: getLanguage() };
    }
  }

  private saveSettings(): void {
    try {
      localStorage.setItem(SETTINGS_KEY, JSON.stringify(this.settings));
    } catch {
      // ignore storage errors in private / file:// modes
    }
  }

  private getBaseTargetDpr(): number {
    const q = this.settings.graphicsQuality;
    const maxDpr = window.devicePixelRatio || 1;
    if (q === 'ultra_fps') return Math.min(maxDpr, 0.85);
    if (q === 'low') return Math.min(maxDpr, 1.0);
    if (q === 'medium') return Math.min(maxDpr, 1.25);
    return Math.min(maxDpr, 1.5);
  }

  private applyEffectivePixelRatio(): void {
    const scale = this.settings.autoFps ? this.dynamicDprScale : 1.0;
    const dpr = Math.max(0.65, this.getBaseTargetDpr() * scale);
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    if (this.composer) {
      this.composer.setPixelRatio(dpr);
      this.composer.setSize(window.innerWidth, window.innerHeight);
    }
    if (this.bloomPass) {
      this.bloomPass.setSize(
        Math.max(1, Math.floor(window.innerWidth * 0.5)),
        Math.max(1, Math.floor(window.innerHeight * 0.5))
      );
    }
  }

  private applySettings(rerenderUi = false): void {
    const farMap: Record<string, number> = { near: 350, medium: 650, far: 1100, ultra: 1800 };
    const nextFar = farMap[this.settings.drawDistance ?? 'far'] ?? 1100;
    if (this.camera && this.camera.far !== nextFar) {
      this.camera.far = nextFar;
      this.camera.updateProjectionMatrix();
    }
    // 1. Audio mixer buses
    this.audio.applyAudioSettings({
      masterVolume: this.settings.masterVolume,
      sfxVolume: this.settings.sfxVolume,
      musicVolume: this.settings.musicVolume,
      engineVolume: this.settings.engineVolume,
      muted: this.settings.muted,
    });

    // 2. Renderer quality, Half-Res Bloom (high only), 30Hz shadows, entity culling, particle budget & draw distance
    const q = this.settings.graphicsQuality;
    if (!this.settings.autoFps) {
      this.dynamicDprScale = 1.0;
      this.autoBloomDisabled = false;
    }
    this.bloomEnabled = q === 'high';
    this.applyEffectivePixelRatio();

    const shadowsOn = q === 'medium' || q === 'high';
    if (this.renderer.shadowMap.enabled !== shadowsOn) {
      this.renderer.shadowMap.enabled = shadowsOn;
      this.renderer.shadowMap.needsUpdate = true;
    } else if (shadowsOn) {
      this.renderer.shadowMap.needsUpdate = true;
    }
    this.world.setGraphicsProfile(q);

    this.actorCullDist = q === 'ultra_fps' ? 82 : q === 'low' ? 105 : q === 'medium' ? 124 : 148;
    this.vehCullDist = q === 'ultra_fps' ? 132 : q === 'low' ? 162 : q === 'medium' ? 195 : 235;
    this.particles.setMaxParticles(q === 'ultra_fps' ? 65 : q === 'low' ? 100 : q === 'medium' ? 145 : 190);

    this.camera.far = q === 'ultra_fps' ? 720 : q === 'low' ? 940 : q === 'medium' ? 1260 : 1580;
    this.camera.fov = this.settings.fov;
    this.camera.updateProjectionMatrix();

    // 3. Difficulty & Player Max HP sync
    const diffCfg = this.getDifficultyConfig();
    if (this.player.maxHp !== diffCfg.playerMaxHp) {
      this.player.setDifficultyMaxHp(diffCfg.playerMaxHp, true);
    }
    this.hud.syncDifficultyUI(diffCfg.id);

    // 4. HUD visibility & synced state
    this.hud.syncSettings(this.settings, this.audio.getRadioStationIndex(), rerenderUi);
  }

  private getDifficultyConfig(): DifficultyConfig {
    return DIFFICULTY_CONFIGS[this.settings.difficulty] ?? DIFFICULTY_CONFIGS.classic;
  }

  private selectDifficulty(diff: DifficultyLevel): void {
    if (!DIFFICULTY_CONFIGS[diff]) return;
    const prev = this.settings.difficulty;
    this.audio.unlock();
    this.audio.playUiClick();
    if (
      this.missions.completedMissions.size > 0 &&
      this.missions.completedMissions.size < MISSIONS.length &&
      DIFFICULTY_RANK[diff] < DIFFICULTY_RANK[this.campaignMinDifficulty]
    ) {
      this.campaignMinDifficulty = diff;
      this.hud.showToast(
        `⚠ Сложность снижена до «${DIFFICULTY_CONFIGS[diff].name}» — сюжетная ачивка зачтётся за эту сложность.`,
        '#f59e0b'
      );
    } else if (this.missions.completedMissions.size === 0) {
      this.campaignMinDifficulty = diff;
    }
    this.updateSettings({ difficulty: diff }, this.hud.isSettingsOpen());
    if (prev !== diff) {
      const cfg = DIFFICULTY_CONFIGS[diff];
      this.hud.showToast(`${cfg.icon} Сложность: ${cfg.name} (Макс. HP: ${cfg.playerMaxHp})`, cfg.accent);
    }
  }

  /**
   * EXPERT DIFFICULTY: Roof-mounted twin rotary heavy machine gun on Final Boss «Cerberus V12»!
   * Aims at the player in 3D, fires rapid 7-round bursts with muzzle flash & tracers, then pauses briefly (1.75s) to cool/reload.
   */
  private updateBossCarTurret(v: Vehicle, dt: number): void {
    if (!v.turretEnabled || v.destroyed || !this.player.alive || this.interiors.isInside()) {
      if (v.rig.bossMuzzle) v.rig.bossMuzzle.visible = false;
      return;
    }

    if (v.turretMuzzleFlash > 0) {
      v.turretMuzzleFlash = Math.max(0, v.turretMuzzleFlash - dt);
      if (v.rig.bossMuzzle) v.rig.bossMuzzle.visible = v.turretMuzzleFlash > 0;
    }

    const dx = this.player.x - v.x;
    const dz = this.player.z - v.z;
    const dist = Math.hypot(dx, dz);
    if (dist > 68 || this.player.y > 18) return;

    // Smoothly aim the 3D roof turret towards the player
    if (v.rig.bossTurret) {
      const worldAimYaw = Math.atan2(dx, dz);
      v.rig.bossTurret.rotation.y = normalizeAngle(worldAimYaw - v.yaw);
    }

    // Burst / short-pause state machine
    if (v.turretBurstLeft <= 0) {
      v.turretPauseTimer -= dt;
      if (v.turretPauseTimer <= 0) {
        v.turretBurstLeft = 7; // 7-round machine-gun burst
        v.turretFireCd = 0;
      }
      return;
    }

    v.turretFireCd -= dt;
    if (v.turretFireCd > 0) return;

    // Fire one heavy machine-gun round!
    v.turretBurstLeft--;
    v.turretFireCd = 0.135;
    if (v.turretBurstLeft <= 0) {
      v.turretPauseTimer = 1.75; // Short tactical pause between bursts!
    }

    const hasLos = this.world.hasLineOfSight(v.x, v.y + 2.2, v.z, this.player.x, this.player.y + 1.2, this.player.z);
    if (!hasLos) return;

    v.turretMuzzleFlash = 0.075;
    if (v.rig.bossMuzzle) v.rig.bossMuzzle.visible = true;

    const from = new THREE.Vector3(v.x, v.y + 2.15, v.z);
    const hitChance = this.player.vehicle ? 0.36 : 0.48;
    const hits = Math.random() < hitChance;
    const spread = hits ? 0.35 : 3.2;
    const to = new THREE.Vector3(
      this.player.x + (Math.random() - 0.5) * spread,
      this.player.y + 1.1 + (Math.random() - 0.5) * 0.6,
      this.player.z + (Math.random() - 0.5) * spread
    );

    this.particles.spawnBulletTracer(from, to, 0xff2a55);
    this.particles.spawnBurst(v.x, v.y + 2.15, v.z, 0xfde047, 3, 4, 0.35, 2, 0.14);
    this.audio.playWeaponSound('rifle', Math.max(0.22, 1 - dist / 75));

    if (hits) {
      const mgDmg = 6.5;
      if (this.player.vehicle) {
        this.player.vehicle.applyDamage(mgDmg * 1.45);
        this.damagePlayer(mgDmg * 0.28);
      } else {
        this.damagePlayer(mgDmg);
      }
    }
  }

  public computeCompletionBreakdown(): CompletionBreakdown {
    const missionsDone = this.missions.completedMissions.size;
    const missionsTotal = MISSIONS.length;
    const sideDone = this.completedSideMissions.size;
    const sideTotal = POST_STORY_MISSIONS.length;
    const briefcasesDone = this.collectedBriefcases.size;
    const briefcasesTotal = HIDDEN_BRIEFCASES.length;
    const businessesDone = this.ownedBusinesses.size;
    const businessesTotal = BUSINESSES.length;

    const totalItems = missionsTotal + sideTotal + briefcasesTotal + businessesTotal + 2; // + storyBook + secretAerocar
    const doneItems =
      missionsDone +
      sideDone +
      briefcasesDone +
      businessesDone +
      (this.hasStoryBook ? 1 : 0) +
      (this.foundSecretAerocar ? 1 : 0);

    const percent =
      doneItems >= totalItems ? 100 : Math.min(99, Math.round((doneItems / Math.max(1, totalItems)) * 100));

    return {
      percent,
      missionsDone,
      missionsTotal,
      sideDone,
      sideTotal,
      briefcasesDone,
      briefcasesTotal,
      businessesDone,
      businessesTotal,
      hasStoryBook: this.hasStoryBook,
      foundSecretAerocar: this.foundSecretAerocar,
    };
  }

  private unlockAchievement(id: AchievementId): void {
    if (this.unlockedAchievements.has(id)) return;
    this.unlockedAchievements.add(id);
    this.saveAchievements();
    yandexSdk.unlockAchievement(id);
    this.hud.syncAchievementsCount(this.unlockedAchievements);
    const def = ACHIEVEMENTS.find((a) => a.id === id);
    if (def) {
      this.audio.playMissionComplete();
      this.hud.showAchievementUnlock(def);
    }
  }

  private checkAndUnlockAchievements(justFinishedStory = false): void {
    const storyDone = justFinishedStory || this.missions.completedMissions.size >= MISSIONS.length;
    if (storyDone) {
      const rank = DIFFICULTY_RANK[this.campaignMinDifficulty] ?? 0;
      this.unlockAchievement('story_classic');
      if (rank >= DIFFICULTY_RANK.hard) this.unlockAchievement('story_hard');
      if (rank >= DIFFICULTY_RANK.expert) this.unlockAchievement('story_expert');
    }
    if (this.completedSideMissions.size >= POST_STORY_MISSIONS.length) {
      this.unlockAchievement('all_side_missions');
    }
    if (
      this.completedSideMissions.has('squad_heist_casino') ||
      this.completedSideMissions.has('squad_starfish_siege') ||
      this.completedSideMissions.has('squad_convoy_intercept') ||
      this.completedSideMissions.has('squad_grand_finale')
    ) {
      this.unlockAchievement('squad_brotherhood');
    }
    if (this.completedSideMissions.has('squad_grand_finale')) {
      this.unlockAchievement('legends_of_vera');
    }
    if (this.collectedBriefcases.size >= HIDDEN_BRIEFCASES.length) {
      this.unlockAchievement('all_briefcases');
    }
    if (this.hasStoryBook) {
      this.unlockAchievement('bartender_book');
    }
    if (this.foundSecretAerocar) {
      this.unlockAchievement('secret_aerocar');
    }
    const breakdown = this.computeCompletionBreakdown();
    if (breakdown.percent >= 100) {
      this.unlockAchievement('completion_100');
    }
  }

  private openAchievementsPanel(): void {
    this.audio.unlock();
    this.audio.playUiClick();
    this.achievementsPausedPlay = this.mode === 'playing';
    if (this.achievementsPausedPlay) {
      this.keys.clear();
      this.mouseDown = false;
      this.exitPointerLock();
    }
    this.hud.openAchievements(
      this.unlockedAchievements,
      this.computeCompletionBreakdown(),
      this.settings.difficulty,
      this.campaignMinDifficulty
    );
  }

  private closeAchievementsPanel(): void {
    this.audio.playUiClick();
    this.hud.closeAchievements();
    this.achievementsPausedPlay = false;
  }

  private saveAchievements(): void {
    try {
      localStorage.setItem(ACHIEVEMENTS_KEY, JSON.stringify(Array.from(this.unlockedAchievements)));
    } catch {
      // ignore storage errors
    }
  }

  private loadAchievements(): void {
    try {
      const raw = localStorage.getItem(ACHIEVEMENTS_KEY);
      if (!raw) return;
      const arr = JSON.parse(raw) as AchievementId[];
      if (Array.isArray(arr)) {
        for (const id of arr) this.unlockedAchievements.add(id);
      }
    } catch {
      // ignore storage errors
    }
  }

  private updateSettings(partial: Partial<GameSettings>, rerenderUi = false): void {
    const nextDiff = partial.difficulty;
    if (
      nextDiff &&
      this.missions.completedMissions.size > 0 &&
      this.missions.completedMissions.size < MISSIONS.length &&
      DIFFICULTY_RANK[nextDiff] < DIFFICULTY_RANK[this.campaignMinDifficulty]
    ) {
      this.campaignMinDifficulty = nextDiff;
    } else if (nextDiff && this.missions.completedMissions.size === 0) {
      this.campaignMinDifficulty = nextDiff;
    }
    this.settings = { ...this.settings, ...partial };
    this.saveSettings();
    this.applySettings(rerenderUi);
  }

  private openSettingsPanel(): void {
    this.audio.unlock();
    this.audio.playUiClick();
    this.settingsPausedPlay = this.mode === 'playing';
    if (this.settingsPausedPlay) {
      this.keys.clear();
      this.mouseDown = false;
      this.exitPointerLock();
    }
    this.hud.openSettings(this.settings, this.audio.getRadioStationIndex());
  }

  private closeSettingsPanel(): void {
    this.audio.playUiClick();
    this.hud.closeSettings();
    this.settingsPausedPlay = false;
  }

  // ==========================================
  // MULTIPLAYER CONTROLLER & SYNCHRONIZED ROOM RACE
  // ==========================================

  private openMultiplayerPanel(): void {
    this.audio.unlock();
    this.audio.playUiClick();
    if (this.mode === 'playing') {
      this.keys.clear();
      this.mouseDown = false;
      this.exitPointerLock();
    }
    this.hud.openMultiplayer(this.mp.getHudSnapshot());
  }

  private closeMultiplayerPanel(): void {
    this.audio.playUiClick();
    this.hud.closeMultiplayer();
  }

  private buildLocalNetSnapshot(): LocalPlayerNetSnapshot {
    const pv = this.player.vehicle;
    const inside = this.interiors.isInside();
    const rx = inside ? this.interiors.returnPos.x : this.player.x;
    const rz = inside ? this.interiors.returnPos.z : this.player.z;
    const onFootMoving =
      this.keys.has('KeyW') || this.keys.has('KeyS') || this.keys.has('KeyA') || this.keys.has('KeyD');
    const onFootSpeed = onFootMoving ? (this.keys.has('ShiftLeft') || this.keys.has('ShiftRight') ? 8.8 : 5.4) : 0;

    // Accurate world-space velocity (m/s) for AAA Dead-Reckoning extrapolation on remote screens!
    const nowMs = performance.now();
    if (this.lastNetPosMs > 0) {
      const dtSec = (nowMs - this.lastNetPosMs) / 1000;
      if (dtSec >= 0.008 && dtSec < 0.35) {
        const rawVx = (rx - this.lastNetPosX) / dtSec;
        const rawVz = (rz - this.lastNetPosZ) / dtSec;
        if (Math.hypot(rawVx, rawVz) < 95) {
          this.netVelX = this.netVelX * 0.35 + rawVx * 0.65;
          this.netVelZ = this.netVelZ * 0.35 + rawVz * 0.65;
        } else {
          this.netVelX = 0;
          this.netVelZ = 0;
        }
      } else if (dtSec >= 0.35) {
        this.netVelX = 0;
        this.netVelZ = 0;
      }
    }
    this.lastNetPosX = rx;
    this.lastNetPosZ = rz;
    this.lastNetPosMs = nowMs;

    const braking = !!pv && (this.keys.has('KeyS') || this.keys.has('ArrowDown') || this.keys.has('Space'));
    const leaningOut = Boolean(this.mpPassenger && (this.mouseDown || this.mpPassenger.leanTimer > 0));

    return {
      protagonist: this.player.protagonist,
      outfit: this.player.activeOutfit,
      x: Number(rx.toFixed(2)),
      y: Number((inside ? 0 : this.player.y).toFixed(2)),
      z: Number(rz.toFixed(2)),
      vx: Number(this.netVelX.toFixed(2)),
      vz: Number(this.netVelZ.toFixed(2)),
      yaw: Number((pv ? pv.yaw : this.player.yaw).toFixed(3)),
      speed: Number((pv ? pv.speed : onFootSpeed).toFixed(2)),
      steer: Number((pv ? pv.steerAngle : 0).toFixed(2)),
      braking,
      hp: Math.round(this.player.hp),
      maxHp: this.player.maxHp,
      weapon: this.player.weapon,
      aiming: this.mouseDown && !pv && this.player.weapon !== 'fists',
      inVehicle: !!pv,
      vehicleType: pv?.type,
      vehicleColor: pv?.colorHex,
      vehicleIsTaxi: pv?.isTaxi,
      vehicleNitro: pv?.isNitroActive,
      ridingHostId: this.mpPassenger?.driverId || '',
      seatIdx: this.mpPassenger?.seatIdx || 0,
      leaningOut,
      district: getDistrictAt(rx, rz).name,
    };
  }

  private connectMultiplayer(opts: {
    mode: MpTransportMode;
    roomCode: string;
    playerName: string;
    customUrl?: string;
  }): void {
    this.audio.unlock();
    this.audio.playUiClick();
    // If launched from the Main Menu, drop straight into Free Roam Santa Vera so player is immediately in-world!
    if (this.mode === 'menu') {
      this.startFreeRoam();
    }
    this.mp.connect(opts, this.buildLocalNetSnapshot());
    this.hud.closeMultiplayer();
  }

  private teleportToRemotePlayer(playerId: string): void {
    const pos = this.mp.getRemotePlayerPosition(playerId);
    if (!pos) {
      this.hud.showToast('Игрок не найден в комнате', '#f59e0b');
      return;
    }
    if (this.mpPassenger) this.exitPassengerSeat(true);
    this.forceExitInteriorImmediate();
    this.sittingBench = null;
    const tx = pos.x + 3.5;
    const tz = pos.z + 3.5;
    if (this.player.vehicle) {
      this.player.vehicle.x = tx;
      this.player.vehicle.z = tz;
      this.player.vehicle.y = Math.max(0, pos.y);
      this.player.vehicle.speed = 0;
    } else {
      this.player.x = tx;
      this.player.z = tz;
      this.player.y = Math.max(0, pos.y);
    }
    this.audio.playCheckpoint();
    this.hud.showToast(`📍 Вы телепортировались к игроку ${pos.name}!`, '#38bdf8');
  }

  private launchMultiplayerRoomRace(): void {
    if (!this.mp.isConnected()) return;
    const checkpoints = [
      { x: 105, z: -35 },
      { x: 214, z: -140 },
      { x: 356, z: -140 },
      { x: 515, z: -215 },
      { x: 468, z: -140 },
      { x: 214, z: 35 },
      { x: 0, z: 0 },
    ];
    this.mp.startRoomRace('Гран-при Санта-Вера (Онлайн)', checkpoints);
  }

  // ==================== MULTI-PASSENGER DRIVE-BY + SHARED WORLD SYNC + CO-OP MISSIONS ====================

  private updatePlayerAsPassenger(dt: number): void {
    if (!this.mpPassenger) return;
    if (!this.mp.isConnected()) {
      this.exitPassengerSeat(true);
      return;
    }
    const car = this.mp.getRemoteDriverTransform(this.mpPassenger.driverId);
    if (!car || !car.inVehicle) {
      this.exitPassengerSeat(false);
      this.hud.showToast('🚗 Водитель покинул машину — вы вышли из салона', '#f59e0b');
      return;
    }

    if (this.mpPassenger.leanTimer > 0) {
      this.mpPassenger.leanTimer = Math.max(0, this.mpPassenger.leanTimer - dt);
    }
    const leaningOut = this.mouseDown || this.mpPassenger.leanTimer > 0;

    // Aim freely 360° out the car window using camera yaw!
    this.player.yaw = this.camYaw;

    // Position player right at the open car window (or leaning out further when aiming/firing)
    const seat = getPassengerSeatWorldPos(
      car.x,
      car.y,
      car.z,
      car.yaw,
      this.mpPassenger.seatIdx,
      leaningOut,
      car.vehicleType
    );
    this.player.x = seat.x;
    this.player.y = seat.y;
    this.player.z = seat.z;

    // IMPORTANT: Player.rig.root is a child of Player.rootGroup! Move rootGroup in world space & keep rig.root at (0,0,0)!
    this.player.rootGroup.visible = true;
    this.player.rootGroup.position.set(seat.x, seat.y, seat.z);
    this.player.rootGroup.rotation.set(0, this.player.yaw, 0);

    this.player.rig.root.visible = true;
    this.player.rig.root.position.set(0, 0, 0);
    this.player.rig.root.rotation.set(0, 0, leaningOut ? (this.mpPassenger.seatIdx === 2 ? 0.22 : -0.22) : 0);

    // Drive-by window pose animation (tuck legs inside car door, torso & weapon cleanly outside window!)
    this.player.rig.leftLeg.visible = false;
    this.player.rig.rightLeg.visible = false;
    this.player.rig.animate(dt, 0, leaningOut, 0, 'idle', 0, 0, 0);
    this.player.rig.rightArm.rotation.x = leaningOut ? -1.48 : -0.78;
    this.player.rig.leftArm.rotation.x = leaningOut ? -1.15 : -0.58;
    this.player.rig.body.position.y = leaningOut ? 0.02 : -0.06;

    if (this.mouseDown && this.player.weapon !== 'fists') {
      this.mpPassenger.leanTimer = 0.75;
      this.tryPlayerFire();
    }
  }

  private snapLocalPassengerToDriver(): void {
    if (!this.mpPassenger) return;
    const car = this.mp.getRemoteDriverTransform(this.mpPassenger.driverId);
    if (!car || !car.inVehicle) return;
    const leaningOut = this.mouseDown || this.mpPassenger.leanTimer > 0;
    const seat = getPassengerSeatWorldPos(
      car.x,
      car.y,
      car.z,
      car.yaw,
      this.mpPassenger.seatIdx,
      leaningOut,
      car.vehicleType
    );
    this.player.x = seat.x;
    this.player.y = seat.y;
    this.player.z = seat.z;
    this.player.rootGroup.visible = true;
    this.player.rootGroup.position.set(seat.x, seat.y, seat.z);
    this.player.rootGroup.rotation.set(0, this.player.yaw, 0);
    this.player.rig.root.position.set(0, 0, 0);
  }

  private exitPassengerSeat(silent = false): void {
    if (!this.mpPassenger) return;
    const car = this.mp.getRemoteDriverTransform(this.mpPassenger.driverId);
    const seatIdx = this.mpPassenger.seatIdx;
    this.mpPassenger = null;

    // Restore child rig local transform & legs visibility cleanly!
    this.player.rig.root.position.set(0, 0, 0);
    this.player.rig.root.rotation.set(0, 0, 0);
    this.player.rig.body.position.y = 0;
    this.player.rig.leftLeg.visible = true;
    this.player.rig.rightLeg.visible = true;

    if (car) {
      const side = seatIdx === 2 ? -2.45 : 2.45;
      const cos = Math.cos(car.yaw);
      const sin = Math.sin(car.yaw);
      const safe = this.world.resolveCircleCollision(car.x + cos * side, car.z - sin * side, 0.55);
      this.player.x = safe.x;
      this.player.z = safe.z;
      this.player.y = Math.max(this.world.getGroundHeight(safe.x, safe.z), car.y);
    } else {
      this.player.y = this.world.getGroundHeight(this.player.x, this.player.z);
    }

    this.player.rootGroup.visible = true;
    this.player.rootGroup.position.set(this.player.x, this.player.y, this.player.z);
    this.player.rootGroup.rotation.set(0, this.player.yaw, 0);
    if (!silent) {
      this.audio.playCarDoor(false);
      this.hud.showToast('Вы вышли из машины', '#cbd5e1');
    }
  }

  private buildHostWorldSyncSource(dt: number): WorldEntitySyncSource {
    const dtSec = Math.max(0.016, Math.min(0.25, dt));
    const nextActCache = new Map<number, { x: number; z: number; vx: number; vz: number }>();
    const actors: WorldEntitySyncSource['actors'] = [];
    for (const a of this.actors) {
      if (!a.alive) continue;
      const prev = this.actorVelCache.get(a.id);
      const rawVx = prev ? (a.x - prev.x) / dtSec : 0;
      const rawVz = prev ? (a.z - prev.z) / dtSec : 0;
      const vx = Math.abs(rawVx) < 25 ? (prev ? prev.vx * 0.45 + rawVx * 0.55 : rawVx) : 0;
      const vz = Math.abs(rawVz) < 25 ? (prev ? prev.vz * 0.45 + rawVz * 0.55 : rawVz) : 0;
      nextActCache.set(a.id, { x: a.x, z: a.z, vx, vz });
      actors.push({
        id: a.id,
        role: a.role === 'ally' ? 'civilian' : a.role,
        isSwat: a.isSwat,
        x: a.x,
        z: a.z,
        yaw: a.yaw,
        vx,
        vz,
        hp: a.hp,
        maxHp: a.maxHp,
        alive: a.alive,
        aiming: a.role !== 'civilian' && a.weapon !== 'fists',
        weapon: a.weapon,
      });
    }
    this.actorVelCache = nextActCache;

    const nextVehCache = new Map<number, { x: number; z: number; vx: number; vz: number }>();
    const vehicles: WorldEntitySyncSource['vehicles'] = [];
    for (const v of this.vehicles) {
      if (v.destroyed) continue;
      if (v === this.player.vehicle) continue; // Host's own driven car is already synced in Host's player packet!
      const isPolice = v.role === 'police';
      const vx = Math.sin(v.yaw) * v.speed;
      const vz = Math.cos(v.yaw) * v.speed;
      nextVehCache.set(v.id, { x: v.x, z: v.z, vx, vz });
      vehicles.push({
        id: v.id,
        type: v.type,
        x: v.x,
        y: v.y,
        z: v.z,
        yaw: v.yaw,
        vx,
        vz,
        speed: v.speed,
        colorHex: v.colorHex,
        hp: v.hp,
        maxHp: v.maxHp,
        siren: isPolice && this.wantedLevel > 0,
        destroyed: v.destroyed,
        isTaxi: v.isTaxi,
        isPolice,
        isMission: v.role !== 'traffic' && v.role !== 'parked' && v.role !== 'police',
        hasNpcDriver: v.hasNpcDriver,
      });
    }
    this.vehVelCache = nextVehCache;

    return {
      wantedLevel: this.wantedLevel,
      actors,
      vehicles,
    };
  }

  private syncCoopMissionBroadcast(dt: number): void {
    if (!this.mp.isHostAuthority()) return;
    this.coopMissionSyncAccum += dt;
    if (this.coopMissionSyncAccum < 0.35) return;
    this.coopMissionSyncAccum = 0;

    const mHud = this.missions.getHudState();
    const sm = this.activeSideMission;
    let payload: MpCoopMissionPayload | null = null;

    if (mHud.activeMission) {
      payload = {
        active: true,
        missionId: mHud.activeMission.id,
        title: mHud.activeMission.title,
        objectiveText: mHud.objectiveText,
        subText: mHud.subText,
        timerSeconds: mHud.timerSeconds,
        bossName: mHud.bossName,
        bossHpRatio: mHud.bossHpRatio,
        markers: mHud.markers.slice(0, 6).map((mk) => ({
          x: Number(mk.x.toFixed(1)),
          z: Number(mk.z.toFixed(1)),
          color: `#${mk.color.toString(16).padStart(6, '0')}`,
          label: mk.label,
        })),
      };
    } else if (sm) {
      const markers: MpCoopMissionPayload['markers'] = [];
      for (const p of sm.pickups) {
        if (!p.collected && markers.length < 5) markers.push({ x: p.x, z: p.z, color: '#fbbf24' });
      }
      if (markers.length === 0) {
        for (const e of sm.enemies) {
          if (e.alive && markers.length < 5) markers.push({ x: e.x, z: e.z, color: '#ef4444' });
        }
      }
      if (sm.checkpoints[sm.cpIdx]) {
        const cp = sm.checkpoints[sm.cpIdx];
        markers.push({ x: cp.x, z: cp.z, color: '#05d9e8' });
      }
      payload = {
        active: true,
        missionId: 0,
        title: sm.def.title,
        objectiveText: sm.objectiveText,
        subText: sm.subText,
        timerSeconds: sm.timer,
        bossName: null,
        bossHpRatio: null,
        markers,
      };
    } else if (this.lastCoopMissionHash) {
      payload = {
        active: false,
        title: '',
        objectiveText: '',
        subText: '',
        timerSeconds: null,
        bossName: null,
        bossHpRatio: null,
        markers: [],
      };
    }

    if (payload) {
      const hash = payload.active
        ? `${payload.title}|${payload.objectiveText}|${payload.subText}|${Math.round(payload.timerSeconds ?? -1)}|${Math.round((payload.bossHpRatio ?? -1) * 100)}|${payload.markers.map((m) => `${Math.round(m.x)},${Math.round(m.z)}`).join(';')}`
        : '';
      if (hash !== this.lastCoopMissionHash || payload.active) {
        this.lastCoopMissionHash = hash;
        this.mp.sendCoopMissionState(payload);
      }
    }
  }

  private launchCoopStoryMission(missionId: number, requesterName?: string): void {
    if (!this.mp.isConnected()) {
      this.launchStoryMission(missionId, true);
      return;
    }
    if (!this.mp.isHostAuthority()) {
      this.mp.requestCoopMissionStart(missionId);
      this.hud.closeMultiplayer();
      this.hud.showToast(`📨 Запрос на Кооп-миссию M${missionId} отправлен хосту...`, '#38bdf8');
      return;
    }
    this.hud.closeMultiplayer();
    if (this.mode === 'menu') this.startFreeRoam();
    this.launchStoryMission(missionId, true);
    const mDef = MISSIONS.find((m) => m.id === missionId);
    const label = mDef ? mDef.title : `M${missionId}`;
    this.hud.showToast(
      requesterName
        ? `🤝 Кооп-миссия «${label}» запущена (по запросу ${requesterName})!`
        : `🤝 Кооп-миссия «${label}» запущена для всей комнаты!`,
      '#4ade80'
    );
    this.coopMissionSyncAccum = 1;
  }

  private handleHostWorldHit(hit: MpWorldHitPayload): void {
    if (!this.mp.isHostAuthority()) return;

    // 1) Guest shot a synced NPC / cop / SWAT / enemy / boss
    if (hit.kind === 'actor') {
      const targetActor = this.actors.find((a) => a.id === hit.targetId && a.alive);
      if (!targetActor) return;
      const wasAlive = targetActor.alive;
      this.hitActor(targetActor, hit.damage);
      if (wasAlive && !targetActor.alive) {
        const cash =
          targetActor.role === 'boss'
            ? 800
            : targetActor.role === 'syndicate'
            ? 140
            : targetActor.role === 'police'
            ? 90
            : 25;
        const label =
          targetActor.role === 'police'
            ? targetActor.isSwat
              ? 'SWAT ликвидирован!'
              : 'Полицейский ликвидирован!'
            : targetActor.role === 'boss'
            ? 'БОСС ликвидирован!'
            : 'Враг ликвидирован!';
        this.mp.sendCoopKillReward(hit.fromId, cash, label);
        this.hud.showToast(`🤝 ${hit.fromName}: ${label}`, '#38bdf8');
      }
      return;
    }

    // 2) Guest shot/damaged a synced vehicle
    const targetVeh = this.vehicles.find((v) => v.id === hit.targetId && !v.destroyed);
    if (targetVeh) {
      const boom = targetVeh.applyDamage(hit.damage);
      this.particles.spawnBurst(targetVeh.x, targetVeh.y + 0.85, targetVeh.z, 0xfbbf24, 5, 6, 0.35, 10, 0.28);
      if (targetVeh.role === 'police') {
        this.addCrime(1, `${hit.fromName} открыл огонь по патрульной машине!`, true);
      }
      if (boom) {
        this.triggerExplosion(targetVeh.x, targetVeh.z, 1.35);
      }
    }
  }

  private handleHostClaimVehicle(vehicleId: number): void {
    if (!this.mp.isHostAuthority()) return;
    const idx = this.vehicles.findIndex((v) => v.id === vehicleId);
    if (idx < 0) return;
    const v = this.vehicles[idx];
    if (v === this.player.vehicle) return;
    // Remove AI car from Host world so Guest now authoritatively drives it with zero duplicate ghosts!
    this.scene.remove(v.rig.root);
    this.vehicles.splice(idx, 1);
  }

  private handleRemoteCoopMissionUpdate(payload: MpCoopMissionPayload): void {
    if (this.mp.isHostAuthority()) return;
    if (!payload.active) {
      this.remoteCoopMission = null;
      return;
    }
    const isNew = !this.remoteCoopMission || this.remoteCoopMission.title !== payload.title;
    this.remoteCoopMission = payload;
    if (isNew) {
      this.audio.playCheckpoint();
      this.hud.showToast(`🤝 Кооп-миссия: ${payload.title} — следуй за меткой!`, '#4ade80');
    }
  }

  private handleRemoteCoopMissionDone(payload: MpCoopMissionDonePayload): void {
    if (this.mp.isHostAuthority()) return;
    this.remoteCoopMission = null;
    if (payload.rewardCash > 0) this.cash += payload.rewardCash;
    if (payload.unlockWeapon) {
      this.player.unlockWeapon(payload.unlockWeapon, payload.ammo ?? 90);
    }
    if (payload.missionId) {
      this.missions.completedMissions.add(payload.missionId);
    }
    this.audio.playMissionComplete();
    const mDef = payload.missionId ? MISSIONS.find((m) => m.id === payload.missionId) : undefined;
    if (mDef) {
      this.hud.showBanner(payload.isFinal ? 'ending' : 'mission_complete', mDef);
    }
    this.hud.showToast(
      `🤝 КООП-МИССИЯ ПРОЙДЕНА: ${payload.title} (+$${payload.rewardCash.toLocaleString('en-US')})!`,
      '#4ade80'
    );
    this.saveProgress();
  }

  private acceptMultiplayerRace(
    starterName: string,
    routeName: string,
    checkpoints: { x: number; z: number }[]
  ): void {
    if (checkpoints.length === 0) return;
    this.forceExitInteriorImmediate();
    this.sittingBench = null;
    this.missions.abortMission(this.createMissionHost());
    this.stopSideActivities();

    this.mpRaceActive = true;
    this.mpRaceName = routeName;
    this.mpRaceCheckpoints = checkpoints;
    this.mpRaceIdx = 0;
    this.mpRaceElapsed = 0;

    if (!this.player.vehicle || this.player.vehicle.spec.isAquatic) {
      const car = this.spawnVehicle(
        'sports',
        this.player.x + 2,
        this.player.z + 2,
        this.player.yaw,
        'parked',
        0x05d9e8
      );
      this.player.enterVehicle(car);
      this.camYaw = car.yaw;
    }
    this.audio.playCheckpoint();
    this.hud.showToast(`🏁 ${starterName} начал онлайн-гонку «${routeName}»! Мчись к голубому маяку!`, '#05d9e8');
  }

  private updateMpRace(dt: number): void {
    if (!this.mpRaceActive) return;
    this.mpRaceElapsed += dt;
    const cp = this.mpRaceCheckpoints[this.mpRaceIdx];
    if (cp && Math.hypot(this.player.x - cp.x, this.player.z - cp.z) < 13.5) {
      this.audio.playCheckpoint();
      this.mpRaceIdx++;
      if (this.mpRaceIdx >= this.mpRaceCheckpoints.length) {
        const finalSec = this.mpRaceElapsed;
        this.mpRaceActive = false;
        this.cash += 3000;
        this.audio.playMissionComplete();
        this.mp.sendRaceFinish(finalSec);
        this.hud.showToast(`🏆 ФИНИШ ОНЛАЙН-ГОНКИ за ${finalSec.toFixed(1)}с! Приз +$3,000!`, '#fbbf24');
        this.saveProgress();
      }
    }
  }

  private resetSettings(): void {
    this.settings = { ...DEFAULT_SETTINGS };
    this.saveSettings();
    this.applySettings(true);
    this.audio.playUiClick();
    this.hud.showToast('↺ Все настройки сброшены по умолчанию', '#38bdf8');
  }

  private wipeSavedProgress(): void {
    try {
      localStorage.removeItem(SAVE_KEY);
    } catch {
      // ignore
    }
    this.hud.setHasSave(false);
    this.audio.playUiClick();
    this.hud.showToast('🗑 Сохранение сюжета удалено', '#f87171');
  }

  private hasSavedData(): boolean {
    try {
      return !!localStorage.getItem(SAVE_KEY);
    } catch {
      return false;
    }
  }

  private saveProgress(force = false): void {
    if (!force && !this.settings.autoSave) return;
    try {
      const data: SaveData = {
        cash: this.cash,
        completedMissions: Array.from(this.missions.completedMissions),
        completedSideMissions: Array.from(this.completedSideMissions),
        collectedBriefcases: Array.from(this.collectedBriefcases),
        unlockedWeapons: Array.from(this.player.unlockedWeapons),
        ammo: { ...this.player.ammo },
        ownedBusinesses: Array.from(this.ownedBusinesses),
        ownedOutfits: Array.from(this.ownedOutfits),
        activeOutfit: this.player.activeOutfit,
        hasPetDog: !!this.petDog,
        hasStoryBook: this.hasStoryBook,
        foundSecretAerocar: this.foundSecretAerocar,
        fat: Math.round(this.player.fat),
        muscle: Math.round(this.player.muscle),
        difficulty: this.settings.difficulty,
        campaignMinDifficulty: this.campaignMinDifficulty,
        unlockedAchievements: Array.from(this.unlockedAchievements),
        activeProtagonist: this.player.protagonist,
        unlockedProtagonists: Array.from(this.unlockedProtagonists),
        timeOfDay: this.world.timeOfDay,
        stats: {
          missionsCompleted: this.missions.completedMissions.size,
          enemiesDefeated: 0,
          carsStolen: 0,
          distanceDriven: 0,
        },
      };
      localStorage.setItem(SAVE_KEY, JSON.stringify(data));
      yandexSdk.saveCloudSave(data, force);
      const lbScore =
        Math.floor(this.cash) +
        this.missions.completedMissions.size * 5000 +
        this.completedSideMissions.size * 3000 +
        this.collectedBriefcases.size * 1000;
      yandexSdk.submitLeaderboardScore(lbScore);
    } catch {
      // ignore storage errors
    }
  }

  private loadProgress(): void {
    try {
      const raw = localStorage.getItem(SAVE_KEY);
      if (!raw) return;
      const data = JSON.parse(raw) as SaveData;
      this.cash = data.cash ?? 900;
      this.missions.completedMissions = new Set(data.completedMissions ?? []);
      this.completedSideMissions = new Set(data.completedSideMissions ?? []);
      this.collectedBriefcases = new Set(data.collectedBriefcases ?? []);
      this.syncBriefcaseVisibility();
      this.ownedBusinesses = new Set(data.ownedBusinesses ?? []);
      this.ownedOutfits = new Set(data.ownedOutfits ?? ['default']);
      if (data.hasPetDog) this.spawnPetDog();
      this.hasStoryBook = Boolean(data.hasStoryBook);
      this.foundSecretAerocar = Boolean(data.foundSecretAerocar);
      if (data.difficulty && DIFFICULTY_CONFIGS[data.difficulty]) {
        this.settings.difficulty = data.difficulty;
      }
      this.campaignMinDifficulty =
        data.campaignMinDifficulty && DIFFICULTY_CONFIGS[data.campaignMinDifficulty]
          ? data.campaignMinDifficulty
          : this.settings.difficulty;
      if (Array.isArray(data.unlockedAchievements)) {
        for (const id of data.unlockedAchievements) this.unlockedAchievements.add(id);
        this.saveAchievements();
      }
      this.applySettings();
      this.hud.syncAchievementsCount(this.unlockedAchievements);
      this.hud.setHasStoryBook(this.hasStoryBook);
      if (Array.isArray(data.unlockedProtagonists) && data.unlockedProtagonists.length > 0) {
        this.unlockedProtagonists = new Set(data.unlockedProtagonists);
      } else {
        // Backwards-compatible unlock inference from completed story missions!
        this.unlockedProtagonists = new Set<ProtagonistId>(['mateo']);
        if (this.missions.completedMissions.has(3)) this.unlockedProtagonists.add('viki');
        if (this.missions.completedMissions.has(6)) this.unlockedProtagonists.add('danny');
      }
      if (data.activeProtagonist && this.unlockedProtagonists.has(data.activeProtagonist)) {
        this.player.setProtagonist(data.activeProtagonist);
      } else {
        this.player.setProtagonist('mateo');
      }
      if (data.activeOutfit) this.player.applyOutfit(data.activeOutfit);
      this.player.setPhysique(data.fat ?? 12, data.muscle ?? 18);
      if (data.timeOfDay !== undefined) this.world.setTimeOfDay(data.timeOfDay);
      this.player.unlockedWeapons = new Set(data.unlockedWeapons ?? ['fists', 'pistol']);
      this.player.ammo = {
        fists: data.ammo?.fists ?? 0,
        pistol: data.ammo?.pistol ?? 90,
        smg: data.ammo?.smg ?? 0,
        rifle: data.ammo?.rifle ?? 0,
        grenade: data.ammo?.grenade ?? 0,
      };
      const preferred: WeaponId = this.player.unlockedWeapons.has('rifle')
        ? 'rifle'
        : this.player.unlockedWeapons.has('smg')
        ? 'smg'
        : 'pistol';
      this.player.selectWeapon(preferred);
    } catch {
      // ignore parse errors
    }
  }
}
