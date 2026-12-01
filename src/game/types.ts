import * as THREE from 'three';

export type WeaponId = 'fists' | 'pistol' | 'smg' | 'rifle' | 'grenade';

export interface WeaponSpec {
  id: WeaponId;
  name: string;
  shortName: string;
  slot: number;
  damage: number;
  fireRate: number;
  range: number;
  spread: number;
  ammoPerClip: number;
  maxAmmo: number;
  automatic: boolean;
  price: number;
  ammoPrice: number;
  color: string;
  explosive?: boolean;
}

export type VehicleType =
  | 'sports'
  | 'sedan'
  | 'suv'
  | 'police'
  | 'police_boat'
  | 'swat'
  | 'van'
  | 'boss'
  | 'hovercar'
  | 'aerocar'
  | 'sub'
  | 'muscle'
  | 'supercar'
  | 'moto'
  | 'monster';

export type WantedPhase = 'none' | 'pursuit' | 'searching';

export interface PoliceVisionCone {
  x: number;
  z: number;
  yaw: number;
  range: number;
  halfAngle: number;
  alert: boolean;
  isChopper?: boolean;
}

export interface MinimapCrimeZone {
  x: number;
  z: number;
  radius: number;
  severity: number;
  isActiveCordon?: boolean;
  label?: string;
}

export interface WantedHudState {
  stars: number;
  phase: WantedPhase;
  evadeProgress: number;
  arrestProgress: number;
  inSight: boolean;
  hiddenBonus: boolean;
  activeUnits: number;
  chopperActive: boolean;
  roadblocksActive: number;
  dispatchCode: string;
  dispatchText: string;
  dispatchTimer: number;
  // Realistic Heat / Witness / Evidence / Crime-Zone system
  heat: number;
  wearingMask: boolean;
  faceKnown: boolean;
  outfitKnown: boolean;
  vehicleFlagged: boolean;
  vehicleTrackerTimer: number;
  cctvFootageCount: number;
  armedExposed: boolean;
  squadExposed: boolean;
  witnessCalling: boolean;
  witnessCallRemaining: number;
  cordonLabel: string;
  activeCrimeZones: number;
  nearTrunk: boolean;
  nearCctvTerminal: boolean;
}

export interface VehicleSpec {
  type: VehicleType;
  name: string;
  maxSpeed: number;
  accel: number;
  brake: number;
  turnSpeed: number;
  grip: number;
  driftGrip: number;
  maxHp: number;
  width: number;
  length: number;
  height: number;
  mass: number;
  colors: number[];
  canFly?: boolean;
  isAquatic?: boolean;
  isMoto?: boolean;
  hasTracker?: boolean;
}

export type ProtagonistId = 'mateo' | 'viki' | 'danny';

export interface ProtagonistSpec {
  id: ProtagonistId;
  name: string;
  shortName: string;
  role: string;
  abilityName: string;
  abilityDesc: string;
  accent: string;
  duration: number;
}

export type OutfitStyleId = 'default' | 'street' | 'neon' | 'tuxedo' | 'tactical' | 'gold';

export interface OutfitStyleDef {
  id: OutfitStyleId;
  name: string;
  price: number;
  desc: string;
  jacket: number;
  shirt: number;
  pants: number;
  accent: string;
}

export type WeatherType = 'clear' | 'rain' | 'storm' | 'fog';

export interface BusinessDef {
  id: string;
  name: string;
  district: string;
  price: number;
  incomePerTick: number;
  desc: string;
}

export type InteractiveBuildingType =
  | 'safehouse'
  | 'gunshop'
  | 'supermarket'
  | 'boutique'
  | 'dealership'
  | 'casino'
  | 'club'
  | 'cafe'
  | 'tuning'
  | 'bank'
  | 'hospital'
  | 'hotel'
  | 'apartment'
  | 'office'
  | 'bar'
  | 'police'
  | 'warehouse'
  | 'fastfood'
  | 'gym';

export interface InteractiveBuildingDef {
  id: string;
  type: InteractiveBuildingType;
  name: string;
  subtitle: string;
  district: string;
  x: number;
  z: number;
  radius: number;
  color: string;
  colorHex: number;
  icon: string;
  allowInVehicle?: boolean;
  seed?: number;
}

export interface BoxCollider {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  height: number;
  tag?: string;
}

export interface BuildingFootprint {
  x: number;
  z: number;
  w: number;
  d: number;
  color: string;
  landmark?: string;
}

export interface District {
  id: string;
  name: string;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  accent: string;
}

export type CharacterId = 'max' | 'dima' | 'elena' | 'gromov' | 'krass' | 'police' | 'mateo' | 'viki' | 'danny';

export interface DialogueLine {
  speaker: CharacterId;
  speakerName: string;
  role: string;
  text: string;
  duration: number;
  isPhone?: boolean;
  voiceKey?: string;
  voiceSeed?: number;
}

export interface CutsceneActorSpec {
  id: CharacterId;
  x: number;
  z: number;
  yaw: number;
  weapon?: WeaponId;
  defaultPose?: string;
}

export interface CutsceneCarSpec {
  type: VehicleType;
  color: number;
  startX: number;
  startZ: number;
  endX?: number;
  endZ?: number;
  yaw: number;
  headlights?: boolean;
}

export interface CutsceneActorCue {
  pose?: string;
  lookAt?: CharacterId;
  walkTo?: [number, number];
  weapon?: WeaponId;
  yaw?: number;
}

export interface CutsceneShot {
  duration: number;
  camStart: [number, number, number];
  camEnd: [number, number, number];
  lookStart: [number, number, number];
  lookEnd: [number, number, number];
  fov?: number;
  orbitDeg?: number;
  dutchRoll?: number;
  focusActor?: CharacterId;
  speaker?: CharacterId;
  speakerName?: string;
  speakerRole?: string;
  subtitle?: string;
  titleCard?: string;
  titleSub?: string;
  timeOfDay?: number;
  weather?: WeatherType;
  actorCues?: Partial<Record<CharacterId, CutsceneActorCue>>;
}

export interface CutsceneDef {
  id: string;
  chapterLabel?: string;
  actors?: CutsceneActorSpec[];
  cars?: CutsceneCarSpec[];
  shots: CutsceneShot[];
}

export interface MissionMarkerInfo {
  x: number;
  z: number;
  radius: number;
  color: number;
  label?: string;
  type: 'goto' | 'vehicle' | 'target' | 'pickup' | 'checkpoint' | 'mission_start';
}

export interface MissionDef {
  id: number;
  act: string;
  code: string;
  title: string;
  subtitle: string;
  protagonist: ProtagonistId;
  unlocksProtagonist?: ProtagonistId;
  arcLabel?: string;
  giver: CharacterId;
  giverName: string;
  startPos: { x: number; z: number };
  rewardCash: number;
  unlockText: string;
  description: string;
}

export type TimePreset = 'dynamic' | 'dawn' | 'morning' | 'sunset' | 'night';

export type GraphicsQuality = 'ultra_fps' | 'low' | 'medium' | 'high';
export type CameraDistancePreset = 'close' | 'normal' | 'far';
export type DifficultyLevel = 'classic' | 'hard' | 'expert';
export type GameLanguage = 'ru' | 'en';

export interface DifficultyConfig {
  id: DifficultyLevel;
  name: string;
  shortName: string;
  icon: string;
  accent: string;
  tagline: string;
  description: string;
  playerMaxHp: number;
  // Police AI tuning
  policeVisionRangeMul: number;
  policeHalfAngleMul: number;
  policeEvadeRateMul: number;
  policeUnitsMul: number;
  policeAlwaysKnows: boolean;
  policeChopperMinStars: number;
  policeRoadblockMinStars: number;
  policeFireRateMul: number;
  policeAccuracyMul: number;
  policeDmgMul: number;
  // Bandits & Elite Syndicate tuning
  eliteChance: number; // 0 = classic, 0.42 = hard, 1.0 = expert (ALL bandits elite!)
  banditHpMul: number;
  banditDmgMul: number;
  banditFireRateMul: number;
  banditAccuracyMul: number;
  // Missions & Final Boss tuning
  missionTimerMul: number;
  missionHoldMul: number;
  bossCarHp: number;
  bossCarHasTurret: boolean;
  bossActorHp: number;
  bossDmgMul: number;
}

export type AchievementId =
  | 'story_classic'
  | 'story_hard'
  | 'story_expert'
  | 'all_side_missions'
  | 'completion_100'
  | 'secret_aerocar'
  | 'bartender_book'
  | 'all_briefcases'
  | 'squad_brotherhood'
  | 'legends_of_vera'
  | 'street_crew';

export interface AchievementDef {
  id: AchievementId;
  icon: string;
  title: string;
  description: string;
  tier: 'bronze' | 'silver' | 'gold' | 'platinum';
}

export interface CompletionBreakdown {
  percent: number;
  missionsDone: number;
  missionsTotal: number;
  sideDone: number;
  sideTotal: number;
  briefcasesDone: number;
  briefcasesTotal: number;
  businessesDone: number;
  businessesTotal: number;
  hasStoryBook: boolean;
  foundSecretAerocar: boolean;
}

export interface GameSettings {
  drawDistance?: 'near' | 'medium' | 'far' | 'ultra';
  // Audio mixer (0..100)
  masterVolume: number;
  sfxVolume: number;
  musicVolume: number;
  engineVolume: number;
  muted: boolean;
  // Graphics & display
  graphicsQuality: GraphicsQuality;
  autoFps: boolean;
  fov: number;
  screenShake: boolean;
  showMinimap: boolean;
  showFps: boolean;
  // Controls & camera
  mouseSensitivity: number;
  invertY: boolean;
  cameraDistance: CameraDistancePreset;
  // Gameplay & HUD
  difficulty: DifficultyLevel;
  language?: GameLanguage;
  autoSave: boolean;
  showControlsHint: boolean;
}

export const DEFAULT_SETTINGS: GameSettings = {
  masterVolume: 80,
  sfxVolume: 85,
  musicVolume: 60,
  engineVolume: 75,
  muted: false,
  graphicsQuality: 'medium',
  autoFps: true,
  fov: 62,
  screenShake: true,
  showMinimap: true,
  showFps: true,
  mouseSensitivity: 100,
  invertY: false,
  cameraDistance: 'normal',
  difficulty: 'classic',
  autoSave: true,
  showControlsHint: true,
};

export type MpTransportMode = 'gamepush' | 'quick_cloud' | 'auto_ws' | 'local_tabs' | 'custom_ws';

export interface MpRemotePlayerInfo {
  id: string;
  name: string;
  protagonist: ProtagonistId;
  outfit: OutfitStyleId;
  x: number;
  y: number;
  z: number;
  yaw: number;
  speed: number;
  hp: number;
  maxHp: number;
  weapon: WeaponId;
  aiming: boolean;
  inVehicle: boolean;
  vehicleType?: VehicleType;
  vehicleColor?: number;
  vehicleIsTaxi?: boolean;
  vehicleNitro?: boolean;
  ridingHostId?: string;
  seatIdx?: number;
  district: string;
  kills: number;
  isHost?: boolean;
}

export interface MpCoopMissionPayload {
  active: boolean;
  missionId?: number;
  title: string;
  objectiveText: string;
  subText: string;
  timerSeconds: number | null;
  bossName: string | null;
  bossHpRatio: number | null;
  markers: { x: number; z: number; color: string; label?: string }[];
}

export interface MpCoopMissionDonePayload {
  missionId?: number;
  title: string;
  rewardCash: number;
  unlockWeapon?: WeaponId;
  ammo?: number;
  isFinal?: boolean;
}

export interface MpWorldHitPayload {
  fromId: string;
  fromName: string;
  kind: 'actor' | 'vehicle';
  targetId: number;
  damage: number;
  weapon: WeaponId;
}

export interface MpChatMessage {
  id: string;
  sender: string;
  text: string;
  color: string;
  time: string;
  system?: boolean;
}

export interface MpHudSnapshot {
  connected: boolean;
  connecting: boolean;
  mode: MpTransportMode;
  roomCode: string;
  playerName: string;
  selfId: string;
  isHost: boolean;
  pvpEnabled: boolean;
  pingMs: number;
  p2pDirectCount: number;
  localFastCount?: number;
  tickHz?: number;
  transportLabel: string;
  players: MpRemotePlayerInfo[];
  statusText: string;
  customUrl: string;
  activeCoopMissionTitle?: string | null;
  syncedWorldCount?: { actors: number; vehicles: number };
}

export type GameMode =
  | 'menu'
  | 'playing'
  | 'paused'
  | 'phone'
  | 'cutscene'
  | 'interior'
  | 'wasted'
  | 'busted'
  | 'mission_complete'
  | 'ending';

export type PostStoryMissionId =
  | 'race_palma'
  | 'raid_steelcity'
  | 'heist_palma_car'
  | 'courier_sanvalley'
  | 'raid_fortvera'
  | 'stunt_tour'
  | 'squad_heist_casino'
  | 'squad_starfish_siege'
  | 'squad_convoy_intercept'
  | 'squad_grand_finale';

export interface PostStoryMissionDef {
  id: PostStoryMissionId;
  code: string;
  title: string;
  district: string;
  giverName: string;
  rewardCash: number;
  icon: string;
  color: string;
  description: string;
  startPos: { x: number; z: number };
  allies?: CharacterId[];
  cutsceneId?: string;
}

export type StreetInteractableKind = 'atm' | 'vending' | 'gas_pump' | 'bench' | 'payphone';

export interface StreetInteractableDef {
  id: string;
  kind: StreetInteractableKind;
  name: string;
  x: number;
  z: number;
  yaw: number;
  radius: number;
  icon: string;
  color: string;
  allowInVehicle?: boolean;
  viewTarget?: { x: number; y: number; z: number };
}

export interface HiddenBriefcaseDef {
  id: number;
  district: string;
  x: number;
  z: number;
  reward: number;
}

export interface SaveData {
  cash: number;
  completedMissions: number[];
  completedSideMissions?: PostStoryMissionId[];
  collectedBriefcases?: number[];
  unlockedWeapons: WeaponId[];
  ammo: Record<WeaponId, number>;
  ownedBusinesses?: string[];
  ownedOutfits?: OutfitStyleId[];
  activeOutfit?: OutfitStyleId;
  hasPetDog?: boolean;
  hasStoryBook?: boolean;
  foundSecretAerocar?: boolean;
  fat?: number;
  muscle?: number;
  difficulty?: DifficultyLevel;
  campaignMinDifficulty?: DifficultyLevel;
  unlockedAchievements?: AchievementId[];
  activeProtagonist?: ProtagonistId;
  unlockedProtagonists?: ProtagonistId[];
  timeOfDay?: number;
  stats: {
    missionsCompleted: number;
    enemiesDefeated: number;
    carsStolen: number;
    distanceDriven: number;
  };
}

export interface MinimapBlip {
  x: number;
  z: number;
  color: string;
  size: number;
  shape: 'circle' | 'square' | 'diamond' | 'star' | 'ring';
  label?: string;
  pulse?: boolean;
  isPolice?: boolean;
}

export interface WorldEntityRef {
  mesh: THREE.Group;
  x: number;
  y: number;
  z: number;
  yaw: number;
}
