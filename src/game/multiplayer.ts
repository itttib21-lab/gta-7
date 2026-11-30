import * as THREE from 'three';
import { OUTFIT_STYLES, VEHICLE_SPECS } from './constants';
import { GamePushMultiplayerTransport } from './gamepushMultiplayer';
import { MqttWsClient } from './mqtt-ws';
import {
  BinaryKinematicsPacket,
  decodeBinaryKinematics,
  encodeBinaryKinematics,
  P2PRtcMesh,
  RtcSignalPayload,
} from './p2p-rtc';
import { CharacterRig, createCharacterMesh, createVehicleMesh, VehicleRig } from './models';
import {
  MinimapBlip,
  MpChatMessage,
  MpCoopMissionDonePayload,
  MpCoopMissionPayload,
  MpHudSnapshot,
  MpRemotePlayerInfo,
  MpTransportMode,
  MpWorldHitPayload,
  OutfitStyleId,
  ProtagonistId,
  VehicleType,
  WeaponId,
  WeatherType,
} from './types';

export interface LocalPlayerNetSnapshot {
  protagonist: ProtagonistId;
  outfit: OutfitStyleId;
  x: number;
  y: number;
  z: number;
  vx: number;
  vz: number;
  yaw: number;
  speed: number;
  steer: number;
  braking: boolean;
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
  leaningOut?: boolean;
  district: string;
}

export interface WorldEntitySyncSource {
  wantedLevel: number;
  actors: {
    id: number;
    role: 'civilian' | 'police' | 'syndicate' | 'boss';
    isSwat: boolean;
    x: number;
    z: number;
    yaw: number;
    vx: number;
    vz: number;
    hp: number;
    maxHp: number;
    alive: boolean;
    aiming: boolean;
    weapon: WeaponId;
  }[];
  vehicles: {
    id: number;
    type: VehicleType;
    x: number;
    y: number;
    z: number;
    yaw: number;
    vx: number;
    vz: number;
    speed: number;
    colorHex: number;
    hp: number;
    maxHp: number;
    siren: boolean;
    destroyed: boolean;
    isTaxi: boolean;
    isPolice: boolean;
    isMission: boolean;
    hasNpcDriver?: boolean;
  }[];
}

export interface MultiplayerCallbacks {
  onChat: (msg: MpChatMessage) => void;
  onToast: (text: string, color?: string) => void;
  onRemoteFire: (from: THREE.Vector3, to: THREE.Vector3, weapon: WeaponId) => void;
  onRemoteHorn: (x: number, z: number, isShowCar: boolean) => void;
  onRemoteExplosion: (x: number, y: number, z: number, scale: number) => void;
  onReceiveDamage: (fromId: string, fromName: string, damage: number, weapon: WeaponId) => void;
  onWorldSync: (timeOfDay: number, weather: WeatherType) => void;
  onRaceChallenge: (starterName: string, routeName: string, checkpoints: { x: number; z: number }[]) => void;
  onHostWantedSync: (wantedLevel: number) => void;
  onHostReceiveWorldHit: (hit: MpWorldHitPayload) => void;
  onHostReceiveClaimVehicle: (vehId: number, fromId: string) => void;
  onHostReceiveCrime: (stars: number, x: number, z: number) => void;
  onCoopMissionUpdate: (mission: MpCoopMissionPayload) => void;
  onCoopMissionDone: (done: MpCoopMissionDonePayload) => void;
  onHostCoopMissionRequest: (missionId: number, requesterName: string) => void;
  onCoopKillReward: (cash: number, label: string) => void;
  onStateChange: () => void;
  getGroundHeight?: (x: number, z: number) => number;
}

/**
 * Exact shared world-space seat offset for multi-passenger vehicles (seats 1..3 + window lean-out).
 * Vehicle forward is (+sin(yaw), +cos(yaw)), right side is (-cos(yaw), +sin(yaw)).
 */
export function getPassengerSeatWorldPos(
  vehX: number,
  vehY: number,
  vehZ: number,
  vehYaw: number,
  seatIdx: number,
  leaningOut: boolean,
  vehType?: VehicleType
): { x: number; y: number; z: number } {
  // Seat 1: front-right window, Seat 2: rear-left window, Seat 3: rear-right window
  const spec = vehType ? VEHICLE_SPECS[vehType] : VEHICLE_SPECS.sedan;
  const halfW = (spec?.width ?? 2.0) * 0.5;
  const cabinHalfW = halfW * 0.86;
  const sideSign = seatIdx === 2 ? -1 : 1; // +1 = right window, -1 = left window
  const fwdOffset = seatIdx === 1 ? 0.16 : -0.74;
  // Position clearly outside the solid car cabin at the open side window sill so passenger is ALWAYS visible!
  const sideOffset = sideSign * (leaningOut ? halfW + 0.22 : cabinHalfW + 0.14);
  const yOffset =
    vehType === 'sports' || vehType === 'supercar'
      ? leaningOut
        ? 0.28
        : 0.2
      : vehType === 'suv'
      ? leaningOut
        ? 0.56
        : 0.46
      : vehType === 'van' || vehType === 'swat' || vehType === 'monster'
      ? leaningOut
        ? 0.82
        : 0.72
      : leaningOut
      ? 0.38
      : 0.28;

  const sinY = Math.sin(vehYaw);
  const cosY = Math.cos(vehYaw);
  // Local +X (vehicle left/right) mapped cleanly onto Three.js Y-rotation matrix
  const worldX = vehX + cosY * sideOffset + sinY * fwdOffset;
  const worldZ = vehZ - sinY * sideOffset + cosY * fwdOffset;
  return { x: worldX, y: vehY + yOffset, z: worldZ };
}

const VEH_TYPE_ORDER: VehicleType[] = [
  'sedan',
  'sports',
  'suv',
  'police',
  'swat',
  'van',
  'boss',
  'hovercar',
  'sub',
  'muscle',
  'supercar',
  'moto',
  'monster',
  'aerocar',
  'police_boat',
];
const WEAPON_ORDER: WeaponId[] = ['fists', 'pistol', 'smg', 'rifle', 'grenade'];

function encodeVehType(t: VehicleType): number {
  const idx = VEH_TYPE_ORDER.indexOf(t);
  return idx >= 0 ? idx : 0;
}

function decodeVehType(code: number): VehicleType {
  return VEH_TYPE_ORDER[code] || 'sedan';
}

function encodeWeapon(w: WeaponId): number {
  const idx = WEAPON_ORDER.indexOf(w);
  return idx >= 0 ? idx : 1;
}

function decodeWeapon(code: number): WeaponId {
  return WEAPON_ORDER[code] || 'pistol';
}

interface SyncedWorldActor {
  id: number;
  role: 'civilian' | 'police' | 'syndicate' | 'boss';
  isSwat: boolean;
  x: number;
  z: number;
  yaw: number;
  tx: number;
  tz: number;
  tvx: number;
  tvz: number;
  tyaw: number;
  hp: number;
  maxHp: number;
  alive: boolean;
  aiming: boolean;
  weapon: WeaponId;
  rig: CharacterRig;
  lastPacketMs: number;
  lastSeenMs: number;
}

interface SyncedWorldVehicle {
  id: number;
  type: VehicleType;
  colorHex: number;
  isTaxi: boolean;
  isPolice: boolean;
  isMission: boolean;
  hasNpcDriver: boolean;
  siren: boolean;
  destroyed: boolean;
  hp: number;
  maxHp: number;
  x: number;
  y: number;
  z: number;
  yaw: number;
  speed: number;
  tx: number;
  ty: number;
  tz: number;
  tvx: number;
  tvz: number;
  tyaw: number;
  tspeed: number;
  wheelSpin: number;
  rig: VehicleRig;
  lastPacketMs: number;
  lastSeenMs: number;
}

interface RemotePlayerEntity {
  id: string;
  name: string;
  color: string;
  kills: number;
  isHost: boolean;
  protagonist: ProtagonistId;
  outfit: OutfitStyleId;
  weapon: WeaponId;
  aiming: boolean;
  hp: number;
  maxHp: number;
  district: string;

  // Rendered transform
  x: number;
  y: number;
  z: number;
  yaw: number;
  speed: number;
  steer: number;

  // Authoritative latest snapshot + velocity for Dead Reckoning extrapolation
  tx: number;
  ty: number;
  tz: number;
  tvx: number;
  tvz: number;
  tyaw: number;
  tspeed: number;
  tsteer: number;
  braking: boolean;
  lastSeq: number;
  lastPacketMs: number;

  // Vehicle & Multi-Passenger sync
  inVehicle: boolean;
  vehicleType?: VehicleType;
  vehicleColor?: number;
  vehicleIsTaxi?: boolean;
  vehicleNitro?: boolean;
  ridingHostId?: string;
  seatIdx: number;
  leaningOut: boolean;
  vehKey: string;
  vehicleRig: VehicleRig | null;

  // 3D avatar & floating nametag
  charRig: CharacterRig;
  nametagSprite: THREE.Sprite;
  nametagCanvas: HTMLCanvasElement;
  nametagTex: THREE.CanvasTexture;
  lastTagKey: string;
  wheelSpin: number;
  lastSeenAt: number;
}

function lerpAngle(cur: number, target: number, alpha: number): number {
  let diff = target - cur;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  return cur + diff * alpha;
}

function nowTimeStr(): string {
  const d = new Date();
  return `${d.getHours().toString().padStart(2, '0')}:${d.getMinutes().toString().padStart(2, '0')}`;
}

export class MultiplayerManager {
  private scene: THREE.Scene;
  private cb: MultiplayerCallbacks;
  private rootGroup: THREE.Group;
  private worldSyncGroup: THREE.Group;

  private ws: WebSocket | null = null;
  private bc: BroadcastChannel | null = null;
  private fastBc: BroadcastChannel | null = null;
  private localFastPeers = new Set<string>();
  private mqtt: MqttWsClient | null = null;
  private rtc: P2PRtcMesh | null = null;
  private gpMp: GamePushMultiplayerTransport | null = null;
  private gpChannelId: number | null = null;
  private gpDedicatedChannel = true;
  private gpFallbackActive = false;
  private cloudTopic = '';
  private selfJoinedAt = 0;
  private peerJoinedAt = new Map<string, number>();
  private remotes = new Map<string, RemotePlayerEntity>();
  private syncedActors = new Map<number, SyncedWorldActor>();
  private syncedVehicles = new Map<number, SyncedWorldVehicle>();

  private connected = false;
  private connecting = false;
  private mode: MpTransportMode = 'gamepush';
  private roomCode = 'SANTA-VERA';
  private playerName = `Агент-${Math.floor(100 + Math.random() * 899)}`;
  private customUrl = '';
  private selfId = '';
  private selfColor = '#05d9e8';
  private isHost = false;
  private pvpEnabled = true;
  private pingMs = 0;
  private statusText = 'Не подключено';
  private activeCoopMissionTitle: string | null = null;

  private outSeq = 1;
  private sendAccum = 0;
  private cloudFallbackAccum = 0;
  private worldEntitySendAccum = 0;
  private metaSyncAccum = 0;
  private lastMetaKey = '';
  private lastSentX = 99999;
  private lastSentZ = 99999;
  private lastSentYaw = 99999;
  private lastSentAiming = false;
  private lastSentBraking = false;
  private lastSentInVeh = false;
  private lastSentNitro = false;
  private idleHeartbeatAccum = 0;
  private pingAccum = 0;
  private worldSyncAccum = 0;
  private localTabHeartbeatAccum = 0;
  private chatSeq = 1;
  private lastLocalState: LocalPlayerNetSnapshot | null = null;

  constructor(scene: THREE.Scene, callbacks: MultiplayerCallbacks) {
    this.scene = scene;
    this.cb = callbacks;
    this.rootGroup = new THREE.Group();
    this.rootGroup.name = '__mp_remote_players';
    this.scene.add(this.rootGroup);

    this.worldSyncGroup = new THREE.Group();
    this.worldSyncGroup.name = '__mp_synced_world';
    this.scene.add(this.worldSyncGroup);

    // Load saved player nickname if available
    try {
      const savedName = localStorage.getItem('vera_noir_mp_name');
      if (savedName && savedName.trim()) this.playerName = savedName.trim().slice(0, 18);
    } catch {
      // ignore
    }

    if (typeof window !== 'undefined') {
      window.addEventListener('beforeunload', () => {
        if (this.connected) {
          this.disconnect(true);
        }
      });
    }
  }

  public isConnected(): boolean {
    return this.connected;
  }

  public isHostAuthority(): boolean {
    return !this.connected || this.isHost;
  }

  public isGuestMirrorMode(): boolean {
    return this.connected && !this.isHost;
  }

  public getSelfId(): string {
    return this.selfId;
  }

  public getPlayerName(): string {
    return this.playerName;
  }

  /** Adopts Yandex Games / GamePush player display name when user still has the auto-generated default. */
  public adoptPlatformPlayerName(name: string | null): void {
    if (!name || !name.trim()) return;
    if (/^Агент-\d+$/.test(this.playerName)) {
      this.playerName = name.trim().slice(0, 18);
      this.cb.onStateChange();
    }
  }

  public setActiveCoopMissionTitle(title: string | null): void {
    if (this.activeCoopMissionTitle !== title) {
      this.activeCoopMissionTitle = title;
      this.cb.onStateChange();
    }
  }

  /** Returns ALL online players (remote + self position passed in) for co-op mission triggers & police targeting! */
  public getCoopPlayerPositions(
    selfX: number,
    selfZ: number,
    selfInVehicle: boolean
  ): { id: string; x: number; z: number; inVehicle: boolean }[] {
    const out: { id: string; x: number; z: number; inVehicle: boolean }[] = [
      { id: this.selfId || 'local', x: selfX, z: selfZ, inVehicle: selfInVehicle },
    ];
    for (const r of this.remotes.values()) {
      out.push({ id: r.id, x: r.x, z: r.z, inVehicle: r.inVehicle || !!r.ridingHostId });
    }
    return out;
  }

  /** Finds nearest remote player currently driving a car with a free passenger seat (1..3)! */
  public findNearbyRemoteDriverCar(
    x: number,
    z: number,
    maxDist = 5.4
  ): { driverId: string; driverName: string; seatIdx: number; vehicleType?: VehicleType; dist: number } | null {
    if (!this.connected) return null;
    let best: { driverId: string; driverName: string; seatIdx: number; vehicleType?: VehicleType; dist: number } | null =
      null;
    for (const r of this.remotes.values()) {
      if (!r.inVehicle || r.ridingHostId) continue;
      const d = Math.hypot(r.x - x, r.z - z);
      if (d > maxDist) continue;
      const seat = this.getFreeSeatForDriver(r.id);
      if (seat === null) continue;
      if (!best || d < best.dist) {
        best = { driverId: r.id, driverName: r.name, seatIdx: seat, vehicleType: r.vehicleType, dist: d };
      }
    }
    return best;
  }

  /** Returns first free passenger seat (1=front-right, 2=rear-left, 3=rear-right) in driver's car, or null if full. */
  public getFreeSeatForDriver(driverId: string): number | null {
    const taken = new Set<number>();
    for (const r of this.remotes.values()) {
      if (r.ridingHostId === driverId && r.seatIdx >= 1 && r.seatIdx <= 3) {
        taken.add(r.seatIdx);
      }
    }
    for (const s of [1, 2, 3]) {
      if (!taken.has(s)) return s;
    }
    return null;
  }

  /** Returns live 60 FPS interpolated transform of a remote driver's car for smooth passenger riding! */
  public getRemoteDriverTransform(driverId: string): {
    x: number;
    y: number;
    z: number;
    yaw: number;
    speed: number;
    name: string;
    inVehicle: boolean;
    vehicleType?: VehicleType;
  } | null {
    const r = this.remotes.get(driverId);
    if (!r) return null;
    return {
      x: r.x,
      y: r.y,
      z: r.z,
      yaw: r.yaw,
      speed: r.speed,
      name: r.name,
      inVehicle: r.inVehicle && !r.ridingHostId,
      vehicleType: r.vehicleType,
    };
  }

  /** Returns all passengers currently sitting inside a given driver's car (for friendly-fire exclusion & UI). */
  public getPassengersOfDriver(driverId: string): { id: string; name: string; seatIdx: number }[] {
    const list: { id: string; name: string; seatIdx: number }[] = [];
    for (const r of this.remotes.values()) {
      if (r.ridingHostId === driverId) {
        list.push({ id: r.id, name: r.name, seatIdx: r.seatIdx });
      }
    }
    return list;
  }

  public isPvpEnabled(): boolean {
    return this.pvpEnabled;
  }

  public getRemotePlayerPosition(id: string): { x: number; y: number; z: number; name: string } | null {
    const r = this.remotes.get(id);
    if (!r) return null;
    return { x: r.x, y: r.y, z: r.z, name: r.name };
  }

  public getRemotePlayersList(): MpRemotePlayerInfo[] {
    const out: MpRemotePlayerInfo[] = [];
    for (const r of this.remotes.values()) {
      out.push({
        id: r.id,
        name: r.name,
        protagonist: r.protagonist,
        outfit: r.outfit,
        x: r.x,
        y: r.y,
        z: r.z,
        yaw: r.yaw,
        speed: r.speed,
        hp: r.hp,
        maxHp: r.maxHp,
        weapon: r.weapon,
        aiming: r.aiming,
        inVehicle: r.inVehicle,
        vehicleType: r.vehicleType,
        vehicleColor: r.vehicleColor,
        vehicleIsTaxi: r.vehicleIsTaxi,
        vehicleNitro: r.vehicleNitro,
        ridingHostId: r.ridingHostId,
        seatIdx: r.seatIdx,
        district: r.district,
        kills: r.kills,
        isHost: r.isHost,
      });
    }
    return out;
  }

  private getDirectCoverageCounts(): { localFast: number; rtcDirect: number; totalDirect: number } {
    let localFast = 0;
    let rtcDirect = 0;
    let totalDirect = 0;
    for (const id of this.remotes.keys()) {
      const isLoc = this.localFastPeers.has(id);
      const isRtc = this.rtc !== null && this.rtc.hasDirectPeer(id);
      if (isLoc) localFast++;
      if (isRtc) rtcDirect++;
      if (isLoc || isRtc) totalDirect++;
    }
    return { localFast, rtcDirect, totalDirect };
  }

  public getHudSnapshot(): MpHudSnapshot {
    const cov = this.getDirectCoverageCounts();
    const p2pCount = cov.rtcDirect + cov.localFast;
    const directPing = this.rtc ? this.rtc.getAverageDirectPing() : null;
    const gpPing = this.gpMp ? this.gpMp.getPingMs() : null;

    let effectivePing: number;
    if (this.mode === 'local_tabs') {
      effectivePing = 1;
    } else if (cov.localFast > 0 && cov.rtcDirect === 0 && cov.localFast >= this.remotes.size) {
      effectivePing = 1;
    } else if (directPing !== null) {
      effectivePing = cov.localFast > 0 ? Math.max(1, Math.round((directPing + 1) * 0.5)) : directPing;
    } else if (this.mode === 'gamepush' && gpPing !== null) {
      effectivePing = gpPing;
    } else {
      effectivePing = this.pingMs;
    }

    const isTurbo60Hz =
      this.mode === 'local_tabs' ||
      cov.localFast > 0 ||
      cov.rtcDirect > 0;
    const tickHz = this.connected ? (isTurbo60Hz ? 60 : 30) : 0;

    let transportLabel = '🌐 Сервер';
    if (this.mode === 'gamepush') {
      if (cov.localFast > 0 && cov.localFast >= this.remotes.size) {
        transportLabel = '⚡ Turbo 1ms';
      } else if (cov.rtcDirect > 0) {
        transportLabel = '⚡ GP+P2P';
      } else {
        transportLabel = this.gpChannelId != null ? `🎮 GP #${this.gpChannelId}` : '🎮 GamePush';
      }
    } else if (this.mode === 'local_tabs') {
      transportLabel = '⚡ Вкладки 1ms';
    } else if (this.mode === 'quick_cloud') {
      if (cov.localFast > 0 && cov.localFast >= this.remotes.size) {
        transportLabel = '⚡ Turbo 1ms';
      } else if (cov.rtcDirect > 0) {
        transportLabel = '⚡ P2P UDP';
      } else {
        transportLabel = '☁️ Облако';
      }
    }

    return {
      connected: this.connected,
      connecting: this.connecting,
      mode: this.mode,
      roomCode: this.roomCode,
      playerName: this.playerName,
      selfId: this.selfId,
      isHost: this.isHost,
      pvpEnabled: this.pvpEnabled,
      pingMs: effectivePing,
      p2pDirectCount: p2pCount,
      localFastCount: cov.localFast,
      tickHz,
      transportLabel,
      players: this.getRemotePlayersList(),
      statusText: this.statusText,
      customUrl: this.customUrl,
      activeCoopMissionTitle: this.activeCoopMissionTitle,
      syncedWorldCount: { actors: this.syncedActors.size, vehicles: this.syncedVehicles.size },
    };
  }

  public connect(
    opts: {
      mode: MpTransportMode;
      roomCode: string;
      playerName: string;
      customUrl?: string;
    },
    initialState: LocalPlayerNetSnapshot
  ): void {
    this.disconnect(true);

    this.mode = opts.mode;
    this.roomCode =
      (opts.roomCode || 'SANTA-VERA')
        .toUpperCase()
        .replace(/[^A-Z0-9_-]/g, '')
        .slice(0, 16) || 'SANTA-VERA';
    this.playerName = (opts.playerName || this.playerName).trim().slice(0, 18) || 'Игрок';
    this.customUrl = (opts.customUrl || '').trim();
    this.lastLocalState = initialState;

    try {
      localStorage.setItem('vera_noir_mp_name', this.playerName);
    } catch {
      // ignore
    }

    if (this.mode === 'gamepush') {
      this.connectGamePush(initialState);
      return;
    }

    if (this.mode === 'quick_cloud') {
      this.connectQuickCloud(initialState);
      return;
    }

    // Automatic fallback to Local Multi-Tab mode when opened offline via file://
    if (this.mode === 'auto_ws' && typeof window !== 'undefined' && window.location.protocol === 'file:') {
      this.mode = 'local_tabs';
      this.cb.onToast(
        '🖥 Автономный режим (file://): включён локальный мультиплеер между вкладками! Открой 2-ю вкладку игры.',
        '#38bdf8'
      );
    }

    if (this.mode === 'local_tabs') {
      this.connectBroadcastChannel(initialState);
      return;
    }

    let url = this.customUrl;
    if (this.mode === 'auto_ws') {
      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      url = `${proto}//${window.location.host}/mp-ws`;
    } else if (!/^wss?:\/\//i.test(url)) {
      this.statusText = 'Укажи адрес сервера (ws:// или wss://)';
      this.cb.onToast('❌ Адрес сервера должен начинаться с ws:// или wss://', '#ef4444');
      this.cb.onStateChange();
      return;
    }

    this.connecting = true;
    this.statusText = `Подключение к ${this.roomCode}...`;
    this.cb.onStateChange();

    try {
      const ws = new WebSocket(url);
      this.ws = ws;

      ws.onopen = () => {
        if (this.ws !== ws) return;
        ws.send(
          JSON.stringify({
            type: 'join',
            room: this.roomCode,
            name: this.playerName,
            state: initialState,
          })
        );
      };

      ws.onmessage = (ev) => {
        if (this.ws !== ws) return;
        let msg: Record<string, unknown>;
        try {
          msg = JSON.parse(String(ev.data));
        } catch {
          return;
        }
        this.handleServerMessage(msg);
      };

      ws.onerror = () => {
        if (this.ws !== ws) return;
        if (!this.connected) {
          this.connecting = false;
          this.statusText = 'Сервер недоступен (попробуй «Локальные вкладки»)';
          this.cb.onToast(
            '⚠️ Онлайн-сервер не отвечает — можно выбрать режим «Локальные вкладки» или свой сервер!',
            '#f59e0b'
          );
          this.cb.onStateChange();
        }
      };

      ws.onclose = () => {
        if (this.ws !== ws) return;
        const wasConnected = this.connected;
        this.ws = null;
        this.connected = false;
        this.connecting = false;
        this.clearAllRemotes();
        this.statusText = 'Отключено';
        if (wasConnected) {
          this.pushSystemChat('Соединение с сервером закрыто.');
          this.cb.onToast('🌐 Отключено от мультиплеера', '#94a3b8');
        }
        this.cb.onStateChange();
      };
    } catch {
      this.connecting = false;
      this.statusText = 'Ошибка создания WebSocket';
      this.cb.onStateChange();
    }
  }

  /** Shared ultra-low-latency WebRTC UDP mesh factory (used by BOTH Yandex/GamePush AND Cloud modes!). */
  private createP2PMesh(sendSignalFn: (targetId: string, signal: RtcSignalPayload) => void): P2PRtcMesh {
    const rtc = new P2PRtcMesh(this.selfId, {
      sendSignal: sendSignalFn,
      onBinaryKinematics: (peerId, pkt) => {
        if (this.rtc !== rtc) return;
        this.applyBinaryKinematics(peerId, pkt);
      },
      onPeerMessage: (peerId, payload) => {
        if (this.rtc !== rtc) return;
        let msg: Record<string, unknown>;
        try {
          msg = JSON.parse(payload);
        } catch {
          return;
        }
        if (!msg) return;
        if (msg.t === 'p') {
          this.applyCompactKinematics(peerId, msg);
          return;
        }
        if (msg.type === 'ws_ent') {
          if (!this.isHost) this.applyWorldEntitySnapshot(msg);
          return;
        }
        if (!msg.senderId) msg.senderId = peerId;
        this.handleLocalTabMessage(msg);
      },
      onStatusChange: () => {
        if (this.rtc !== rtc) return;
        this.cb.onStateChange();
      },
    });
    return rtc;
  }

  /**
   * Same-origin / same-device Zero-Latency Fast-Lane (real RTT = 1ms, 60 Hz binary ArrayBuffer!).
   * Runs alongside GamePush / Cloud so players in adjacent Yandex Games tabs or same PC upgrade instantly to 1 ms!
   */
  private attachLocalFastLane(initialState: LocalPlayerNetSnapshot): void {
    this.detachLocalFastLane();
    if (typeof BroadcastChannel === 'undefined' || !this.selfId) return;
    try {
      const fbc = new BroadcastChannel(`vera_noir_turbo_${this.roomCode}`);
      this.fastBc = fbc;
      fbc.onmessage = (ev) => {
        if (this.fastBc !== fbc) return;
        const data = ev.data as Record<string, unknown> | null;
        if (!data || typeof data !== 'object') return;
        const sid = String(data.s || data.senderId || '');
        if (!sid || sid === this.selfId) return;

        // Track peer on 1-ms local fast lane & close redundant WebRTC link to same-browser tab
        if (!this.localFastPeers.has(sid)) {
          this.localFastPeers.add(sid);
          this.rtc?.removePeer(sid);
          this.cb.onStateChange();
        }

        // 26-byte binary kinematics over zero-latency BroadcastChannel
        if (data._bin instanceof ArrayBuffer) {
          const pkt = decodeBinaryKinematics(data._bin);
          if (pkt) this.applyBinaryKinematics(sid, pkt);
          return;
        }
        if (data.type === 'ws_ent') {
          if (!this.isHost) this.applyWorldEntitySnapshot(data);
          return;
        }
        if (!data.senderId) data.senderId = sid;
        this.handleLocalTabMessage(data);
      };

      // Announce presence immediately on 1-ms local lane
      fbc.postMessage({
        type: 'tab_hello',
        senderId: this.selfId,
        senderName: this.playerName,
        senderColor: this.selfColor,
        name: this.playerName,
        color: this.selfColor,
        joinedAt: this.selfJoinedAt,
        isSdkHost: this.isHost,
        state: this.lastLocalState || initialState,
      });
    } catch {
      this.fastBc = null;
    }
  }

  private detachLocalFastLane(): void {
    if (this.fastBc) {
      try {
        if (this.selfId) {
          this.fastBc.postMessage({ type: 'tab_bye', senderId: this.selfId, name: this.playerName });
        }
        this.fastBc.close();
      } catch {
        // ignore
      }
      this.fastBc = null;
    }
    this.localFastPeers.clear();
  }

  private ensurePeerDirectLink(peerId: string): void {
    if (!peerId || peerId === this.selfId) return;
    // Skip WebRTC overhead when peer is already on the 1-ms same-browser fast lane!
    if (this.localFastPeers.has(peerId)) return;
    this.rtc?.ensurePeer(peerId);
  }

  private connectQuickCloud(initialState: LocalPlayerNetSnapshot, fromGpFallback = false): void {
    const palette = ['#05d9e8', '#ff2a6d', '#4ade80', '#fbbf24', '#c084fc', '#38bdf8', '#fb923c', '#f472b6'];
    this.mode = 'quick_cloud';
    this.selfId = `cld_${Math.random().toString(36).slice(2, 9)}`;
    this.selfColor = palette[Math.floor(Math.random() * palette.length)];
    this.selfJoinedAt = Date.now();
    this.peerJoinedAt.clear();
    this.localFastPeers.clear();
    this.lastMetaKey = '';
    this.outSeq = 1;
    this.cloudTopic = `vera-noir-gta7/v1/r/${this.roomCode}`;
    this.connecting = true;
    this.connected = false;
    this.isHost = true;
    this.pingMs = 0;
    this.statusText = fromGpFallback
      ? `⚡ Turbo P2P • Поиск ближайшего узла (${this.roomCode})...`
      : `⚡ Поиск самого быстрого сервера • ${this.roomCode}...`;
    this.cb.onStateChange();

    // Direct Computer-to-Computer Binary WebRTC UDP Mesh (60 Hz, 26-byte packets, 1-25ms real ping!)
    this.rtc = this.createP2PMesh((targetId, signal) => {
      if (!this.mqtt || !this.connected || !this.cloudTopic) return;
      this.mqtt.publish(
        this.cloudTopic,
        JSON.stringify({
          type: 'rtc_sig',
          senderId: this.selfId,
          targetId,
          signal,
        })
      );
    });

    const client = new MqttWsClient({
      clientId: `vn_${this.selfId}`,
      onStatus: (st) => {
        if (this.mqtt !== client) return;
        this.statusText = st;
        this.cb.onStateChange();
      },
      onConnect: (_brokerUrl, connectMs) => {
        if (this.mqtt !== client) return;
        this.connected = true;
        this.connecting = false;
        this.pingMs = Math.max(1, Math.round(connectMs * 0.45));
        this.statusText = `⚡ Turbo P2P • Комната ${this.roomCode}`;
        client.subscribe(this.cloudTopic);

        // Open 1-ms same-browser fast lane alongside cloud + P2P mesh
        this.attachLocalFastLane(this.lastLocalState || initialState);

        // Announce presence & measure real RTT ping (2 fast startup probes)
        this.sendReliableBroadcast({
          type: 'tab_hello',
          name: this.playerName,
          color: this.selfColor,
          joinedAt: this.selfJoinedAt,
          state: this.lastLocalState || initialState,
        });
        this.mqtt.publish(
          this.cloudTopic,
          JSON.stringify({ type: 'cloud_ping', senderId: this.selfId, ts: performance.now() })
        );
        setTimeout(() => {
          if (this.mqtt === client && this.connected && this.cloudTopic) {
            this.mqtt.publish(
              this.cloudTopic,
              JSON.stringify({ type: 'cloud_ping', senderId: this.selfId, ts: performance.now() })
            );
          }
        }, 350);

        this.pushSystemChat(
          `⚡ Turbo-комната «${this.roomCode}» активна! 60 Гц бинарный P2P UDP + локальный канал 1 мс.`
        );
        this.cb.onToast(`⚡ Быстрый онлайн: комната «${this.roomCode}» готова!`, '#05d9e8');
        this.cb.onStateChange();
      },
      onMessage: (_topic, payload) => {
        if (this.mqtt !== client) return;
        let msg: Record<string, unknown>;
        try {
          msg = JSON.parse(payload);
        } catch {
          return;
        }
        if (!msg) return;

        // Compact kinematic packet via cloud fallback
        if (msg.t === 'p') {
          const sid = String(msg.s || '');
          if (!sid || sid === this.selfId) return;
          this.ensurePeerDirectLink(sid);
          this.applyCompactKinematics(sid, msg);
          return;
        }

        if (msg.type === 'cloud_ping' && msg.senderId === this.selfId) {
          const rtt = Math.max(1, Math.round(performance.now() - Number(msg.ts || 0)));
          // Smooth EMA filter prevents one random broker hiccup from spiking UI ping
          this.pingMs = this.pingMs > 0 ? Math.max(1, Math.round(this.pingMs * 0.6 + rtt * 0.4)) : rtt;
          if (!this.rtc || this.rtc.getDirectPeerCount() === 0) {
            this.cb.onStateChange();
          }
          return;
        }

        if (msg.senderId === this.selfId) return;

        // WebRTC SDP/ICE signaling packet targeted at us
        if (msg.type === 'rtc_sig') {
          if (msg.targetId === this.selfId && msg.signal) {
            void this.rtc?.handleSignal(String(msg.senderId || ''), msg.signal as RtcSignalPayload);
          }
          return;
        }

        this.handleLocalTabMessage(msg);
      },
      onDisconnect: (reason) => {
        if (this.mqtt !== client) return;
        const wasConnected = this.connected;
        this.mqtt = null;
        this.detachLocalFastLane();
        if (this.rtc) {
          this.rtc.dispose();
          this.rtc = null;
        }
        this.connected = false;
        this.connecting = false;
        this.isHost = false;
        this.activeCoopMissionTitle = null;
        this.clearAllRemotes();
        this.clearSyncedWorld();
        this.statusText = reason;
        this.cb.onToast(
          wasConnected ? `⚠️ ${reason}` : `❌ ${reason}`,
          '#f59e0b'
        );
        this.cb.onStateChange();
      },
    });

    this.mqtt = client;
    client.connect();
  }

  private wrapGamePushPayload(obj: Record<string, unknown>): Record<string, unknown> {
    if (this.gpDedicatedChannel) return obj;
    return { ...obj, _r: this.roomCode };
  }

  private applyGamePushHostBadge(hostId: string | null): void {
    for (const r of this.remotes.values()) {
      const nextHost = hostId !== null && r.id === hostId;
      if (r.isHost !== nextHost) {
        r.isHost = nextHost;
        this.redrawNametag(r);
      }
    }
  }

  private connectGamePush(initialState: LocalPlayerNetSnapshot): void {
    const palette = ['#05d9e8', '#ff2a6d', '#4ade80', '#facc15', '#c084fc', '#fb923c', '#38bdf8'];
    this.selfId = `gp_${Math.random().toString(36).slice(2, 8)}`;
    this.selfColor = palette[Math.floor(Math.random() * palette.length)];
    this.selfJoinedAt = Date.now();
    this.peerJoinedAt.clear();
    this.localFastPeers.clear();
    this.gpChannelId = null;
    this.gpDedicatedChannel = true;
    this.gpFallbackActive = false;
    this.isHost = false;
    this.connected = false;
    this.connecting = true;
    this.pingMs = 0;
    this.statusText = '⚡ Яндекс Turbo (GamePush + P2P)...';
    this.cb.onStateChange();

    const transport = new GamePushMultiplayerTransport(this.roomCode, {
      onStatus: (st) => {
        if (this.gpMp !== transport) return;
        this.statusText = st;
        this.cb.onStateChange();
      },
      onConnect: (info) => {
        if (this.gpMp !== transport) return;
        this.selfId = info.playerId;
        this.gpChannelId = info.channelId;
        this.gpDedicatedChannel = info.dedicatedChannel;
        // Adopt GamePush player name automatically if player hasn't customized one yet
        if (info.playerName && /^Агент-\d+$/.test(this.playerName)) {
          this.playerName = info.playerName;
        }
        this.isHost = info.dedicatedChannel ? info.isHost : true;
        this.connected = true;
        this.connecting = false;
        this.pingMs = transport.getPingMs() ?? Math.max(1, Math.round(info.connectMs * 0.45));
        this.statusText = `⚡ GP #${info.channelId} + P2P • Комната ${this.roomCode}`;

        // 1. Direct Binary WebRTC UDP P2P Mesh signaled over official GamePush channel!
        //    Upgrades every peer on Yandex Games to 60 Hz 26-byte UDP (1-25ms real ping, zero server relay hops!)
        if (this.rtc) this.rtc.dispose();
        this.rtc = this.createP2PMesh((targetId, signal) => {
          if (this.gpMp !== transport || !this.connected) return;
          transport.send(
            'sig',
            this.wrapGamePushPayload({
              type: 'rtc_sig',
              senderId: this.selfId,
              targetId,
              signal,
            })
          );
        });

        // 2. Parallel 1-ms Local Fast-Lane for same-browser/adjacent Yandex Games tabs!
        this.attachLocalFastLane(this.lastLocalState || initialState);

        // Announce presence & sync host flag to existing room members
        this.sendReliableBroadcast({
          type: 'tab_hello',
          name: this.playerName,
          color: this.selfColor,
          joinedAt: this.selfJoinedAt,
          isSdkHost: this.isHost,
          state: this.lastLocalState || initialState,
        });
        if (this.gpDedicatedChannel && this.isHost) {
          this.sendReliableBroadcast({ type: 'gp_host_sync', hostId: this.selfId });
        }

        // Fast dual RTT calibration pulses for accurate low-latency ping readout
        transport.sendEchoPing(performance.now());
        setTimeout(() => {
          if (this.gpMp === transport && this.connected) {
            transport.sendEchoPing(performance.now());
          }
        }, 320);

        const chNote = info.dedicatedChannel
          ? `канал #${info.channelId}`
          : `общий канал #${info.channelId}`;
        this.pushSystemChat(
          `⚡ Яндекс Turbo подключён (GamePush ${chNote} + прямой 60 Гц P2P UDP, комната «${this.roomCode}»)${this.isHost ? ' • 👑 Вы хост' : ''}!`
        );
        this.cb.onToast(`⚡ Быстрый онлайн: комната «${this.roomCode}» (#${info.channelId}) готова!`, '#4ade80');
        this.cb.onStateChange();
      },
      onMessage: (eventName, senderGpId, rawData) => {
        if (this.gpMp !== transport) return;

        // Echo ping measurement for live HUD latency when networkStats.ping isn't populated
        if (eventName === 'gp_ping') {
          const obj = (rawData && typeof rawData === 'object' ? rawData : null) as { ts?: number } | null;
          if (obj && typeof obj.ts === 'number') {
            const rtt = Math.max(1, Math.round(performance.now() - obj.ts));
            this.pingMs = this.pingMs > 0 ? Math.max(1, Math.round(this.pingMs * 0.55 + rtt * 0.45)) : rtt;
            this.cb.onStateChange();
          }
          return;
        }

        let msg: Record<string, unknown> | null = null;
        if (typeof rawData === 'string') {
          try {
            msg = JSON.parse(rawData) as Record<string, unknown>;
          } catch {
            return;
          }
        } else if (rawData && typeof rawData === 'object') {
          msg = rawData as Record<string, unknown>;
        }
        if (!msg) return;

        // Room isolation when sharing a single public GamePush channel across multiple room codes
        if (!this.gpDedicatedChannel && msg._r !== this.roomCode) {
          return;
        }

        // Direct WebRTC P2P SDP/ICE signaling over official GamePush channel!
        if (eventName === 'sig' || msg.type === 'rtc_sig') {
          const sigSender = String(msg.senderId || senderGpId || '');
          if (sigSender && sigSender !== this.selfId && msg.targetId === this.selfId && msg.signal) {
            void this.rtc?.handleSignal(sigSender, msg.signal as RtcSignalPayload);
          }
          return;
        }

        // Compact kinematic packet
        if (eventName === 'p' || msg.t === 'p') {
          const sid = String(msg.s || senderGpId || '');
          if (!sid || sid === this.selfId) return;
          this.ensurePeerDirectLink(sid);
          this.applyCompactKinematics(sid, msg);
          return;
        }

        const effectiveSender = String(msg.senderId || senderGpId || '');
        if (!effectiveSender || effectiveSender === this.selfId) return;
        if (!msg.senderId) {
          msg = { ...msg, senderId: effectiveSender };
        }

        if (msg.type === 'gp_host_sync' && this.gpDedicatedChannel) {
          const hostId = String(msg.hostId || '');
          if (hostId) {
            this.applyGamePushHostBadge(hostId);
            this.cb.onStateChange();
          }
          return;
        }

        this.handleLocalTabMessage(msg);
      },
      onHostChange: (isHost, reason) => {
        if (this.gpMp !== transport) return;
        if (!this.gpDedicatedChannel) return;
        const prevHost = this.isHost;
        this.isHost = isHost;
        if (isHost) {
          if (!prevHost) {
            this.clearSyncedWorld();
            this.pushSystemChat('👑 Вы стали хостом комнаты GamePush!');
            this.cb.onToast('👑 Вы теперь хост комнаты (симуляция мира на вас)', '#facc15');
          }
          this.applyGamePushHostBadge(null);
          this.sendReliableBroadcast({ type: 'gp_host_sync', hostId: this.selfId });
        } else if (prevHost && reason === 'becamePeer') {
          this.pushSystemChat('🔄 Хост комнаты передан другому игроку.');
        }
        this.cb.onStateChange();
      },
      onDisconnect: (reason, fallbackRecommended) => {
        if (this.gpMp !== transport) return;
        const wasConnected = this.connected;
        this.gpMp = null;
        this.gpChannelId = null;
        this.detachLocalFastLane();
        if (this.rtc) {
          this.rtc.dispose();
          this.rtc = null;
        }
        this.connected = false;
        this.connecting = false;
        this.isHost = false;
        this.activeCoopMissionTitle = null;
        this.clearAllRemotes();
        this.clearSyncedWorld();

        // Seamless Yandex Turbo Auto-Fallback: if GamePush SDK/channel isn't active on host domain,
        // automatically switch into direct Cloud + WebRTC P2P UDP + 1ms Local Fast-Lane!
        if (!wasConnected && fallbackRecommended && !this.gpFallbackActive) {
          this.gpFallbackActive = true;
          this.cb.onToast('⚡ Включаю прямой Turbo P2P (минимальный пинг)!', '#05d9e8');
          this.connectQuickCloud(this.lastLocalState || initialState, true);
          return;
        }

        this.statusText = reason;
        this.cb.onToast(wasConnected ? `⚠️ ${reason}` : `❌ ${reason}`, '#f59e0b');
        this.cb.onStateChange();
      },
    });

    this.gpMp = transport;
    void transport.connect();
  }

  private recomputePeerHost(): void {
    // On a dedicated GamePush room channel, GamePush SDK owns host election & host migration
    if (this.gpMp && this.gpDedicatedChannel) {
      return;
    }
    let hostId = this.selfId;
    let earliest = this.selfJoinedAt || Number.MAX_SAFE_INTEGER;
    for (const [id, ts] of this.peerJoinedAt.entries()) {
      if (!this.remotes.has(id)) continue;
      if (ts < earliest || (ts === earliest && id < hostId)) {
        earliest = ts;
        hostId = id;
      }
    }
    const prevHost = this.isHost;
    this.isHost = hostId === this.selfId;
    if (this.isHost && !prevHost) {
      this.clearSyncedWorld();
    }
    for (const r of this.remotes.values()) {
      const nextHost = r.id === hostId;
      if (r.isHost !== nextHost) {
        r.isHost = nextHost;
        this.redrawNametag(r);
      }
    }
  }

  private connectBroadcastChannel(initialState: LocalPlayerNetSnapshot): void {
    if (typeof BroadcastChannel === 'undefined') {
      this.statusText = 'BroadcastChannel не поддерживается браузером';
      this.cb.onToast('❌ Браузер не поддерживает локальный канал вкладок', '#ef4444');
      this.cb.onStateChange();
      return;
    }
    this.selfId = `tab_${Math.random().toString(36).slice(2, 8)}`;
    this.selfColor = '#05d9e8';
    this.selfJoinedAt = Date.now();
    this.peerJoinedAt.clear();
    this.isHost = true;
    this.connected = true;
    this.connecting = false;
    this.pingMs = 1;
    this.statusText = `Вкладки • Комната ${this.roomCode}`;

    const bc = new BroadcastChannel(`vera_noir_mp_${this.roomCode}`);
    this.bc = bc;
    bc.onmessage = (ev) => {
      const msg = ev.data as Record<string, unknown>;
      if (!msg || msg.senderId === this.selfId) return;
      this.handleLocalTabMessage(msg);
    };

    bc.postMessage({
      type: 'tab_hello',
      senderId: this.selfId,
      name: this.playerName,
      color: this.selfColor,
      joinedAt: this.selfJoinedAt,
      state: initialState,
    });

    this.pushSystemChat(
      `Подключено к локальной комнате «${this.roomCode}». Открой эту же страницу во 2-й вкладке, чтобы играть вместе!`
    );
    this.cb.onToast(`🖥 Локальный мультиплеер: комната «${this.roomCode}» активна!`, '#05d9e8');
    this.cb.onStateChange();
  }

  public disconnect(silent = false): void {
    if (this.ws) {
      const w = this.ws;
      this.ws = null;
      try {
        w.close();
      } catch {
        // ignore
      }
    }
    if (this.rtc) {
      const r = this.rtc;
      this.rtc = null;
      try {
        r.dispose();
      } catch {
        // ignore
      }
    }
    this.detachLocalFastLane();
    this.gpFallbackActive = false;
    if (this.gpMp) {
      const gpTransport = this.gpMp;
      this.gpMp = null;
      this.gpChannelId = null;
      try {
        if (gpTransport.isConnected()) {
          gpTransport.send(
            'm',
            this.wrapGamePushPayload({
              type: 'tab_bye',
              senderId: this.selfId,
              senderName: this.playerName,
              name: this.playerName,
            })
          );
        }
        gpTransport.disconnect(true);
      } catch {
        // ignore
      }
    }
    if (this.mqtt) {
      const m = this.mqtt;
      this.mqtt = null;
      try {
        if (m.isConnected() && this.cloudTopic) {
          m.publish(
            this.cloudTopic,
            JSON.stringify({ type: 'tab_bye', senderId: this.selfId, name: this.playerName })
          );
        }
        m.disconnect();
      } catch {
        // ignore
      }
    }
    if (this.bc) {
      try {
        this.bc.postMessage({ type: 'tab_bye', senderId: this.selfId, name: this.playerName });
        this.bc.close();
      } catch {
        // ignore
      }
      this.bc = null;
    }
    this.peerJoinedAt.clear();
    this.lastMetaKey = '';
    this.activeCoopMissionTitle = null;
    const was = this.connected;
    this.connected = false;
    this.connecting = false;
    this.isHost = false;
    this.clearAllRemotes();
    this.clearSyncedWorld();
    this.statusText = 'Не подключено';
    if (!silent && was) {
      this.cb.onToast('🌐 Вы вышли из онлайн-комнаты', '#94a3b8');
    }
    this.cb.onStateChange();
  }

  private isPeerBusMode(): boolean {
    return this.bc !== null || this.mqtt !== null || this.gpMp !== null;
  }

  /** Reliable broadcast: prefers 1ms local fast-lane & direct WebRTC reliable channel, falls back to GamePush/Cloud/WS/BC */
  private sendReliableBroadcast(payload: Record<string, unknown>): void {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(payload));
      return;
    }
    const wrapped = {
      ...payload,
      senderId: this.selfId,
      senderName: this.playerName,
      senderColor: this.selfColor,
    };
    if (this.bc && this.connected) {
      this.bc.postMessage(wrapped);
      return;
    }
    if (!this.connected) return;

    const isDiscoveryMsg =
      payload.type === 'tab_hello' || payload.type === 'tab_ack' || payload.type === 'gp_host_sync';

    // 1. Always push to 1-ms same-browser fast lane if active
    if (this.fastBc) {
      try {
        this.fastBc.postMessage(wrapped);
      } catch {
        // ignore
      }
    }

    // 2. Push to direct WebRTC reliable DataChannel for non-local peers
    const nonLocalPeers = Array.from(this.remotes.keys()).filter((id) => !this.localFastPeers.has(id));
    let allNonLocalDirect = nonLocalPeers.length === 0 && this.remotes.size > 0;
    if (!isDiscoveryMsg && nonLocalPeers.length > 0 && this.rtc) {
      allNonLocalDirect = this.rtc.sendReliable(JSON.stringify(wrapped), nonLocalPeers);
    }

    // 3. Only hit GamePush / Cloud relay when discovery is needed OR some peer isn't yet on direct P2P/1ms lane!
    if (isDiscoveryMsg || !allNonLocalDirect) {
      if (this.gpMp) {
        this.gpMp.send('m', this.wrapGamePushPayload(wrapped));
      } else if (this.mqtt && this.cloudTopic) {
        this.mqtt.publish(this.cloudTopic, JSON.stringify(wrapped), false);
      }
    }
  }

  /** Ultra-low-latency fire/explosion/horn event: skips TCP relay whenever 1ms Fast-Lane or WebRTC UDP covers all peers! */
  private sendFastEvent(payload: Record<string, unknown>): void {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(payload));
      return;
    }
    const wrapped = {
      ...payload,
      senderId: this.selfId,
      senderName: this.playerName,
      senderColor: this.selfColor,
    };
    if (this.bc && this.connected) {
      this.bc.postMessage(wrapped);
      return;
    }
    if (!this.connected) return;

    if (this.fastBc) {
      try {
        this.fastBc.postMessage(wrapped);
      } catch {
        // ignore
      }
    }

    const nonLocalPeers = Array.from(this.remotes.keys()).filter((id) => !this.localFastPeers.has(id));
    let allNonLocalDirect = nonLocalPeers.length === 0 && this.remotes.size > 0;
    if (nonLocalPeers.length > 0 && this.rtc) {
      allNonLocalDirect = this.rtc.sendFast(JSON.stringify(wrapped), nonLocalPeers);
    }

    if (!allNonLocalDirect) {
      if (this.gpMp) {
        this.gpMp.send('m', this.wrapGamePushPayload(wrapped));
      } else if (this.mqtt && this.cloudTopic) {
        this.mqtt.publish(this.cloudTopic, JSON.stringify(wrapped), true);
      }
    }
  }

  private sendRaw(payload: Record<string, unknown>): void {
    this.sendReliableBroadcast(payload);
  }

  /** Builds a 26-byte binary kinematics packet (0 JSON overhead) for 60 Hz P2P UDP & 1ms Fast-Lane! */
  private buildBinaryKinematicsPacket(st: LocalPlayerNetSnapshot): ArrayBuffer {
    const seq = this.outSeq++;
    const seatBits = ((st.seatIdx || 0) & 3) << 5;
    const flags =
      (st.inVehicle ? 1 : 0) |
      (st.aiming ? 2 : 0) |
      (st.braking ? 4 : 0) |
      (st.vehicleNitro ? 8 : 0) |
      (st.leaningOut ? 16 : 0) |
      seatBits;
    return encodeBinaryKinematics({
      seq: seq & 0xffff,
      x: st.x,
      y: st.y,
      z: st.z,
      yaw: st.yaw,
      vx: st.vx,
      vz: st.vz,
      speed: st.speed,
      steer: st.steer,
      flags,
    });
  }

  /** Compact kinematic packet object for GamePush / Cloud relay fallback */
  private buildCompactKinematicsObj(st: LocalPlayerNetSnapshot): Record<string, unknown> {
    const seq = this.outSeq++;
    const seatBits = ((st.seatIdx || 0) & 3) << 5;
    const flags =
      (st.inVehicle ? 1 : 0) |
      (st.aiming ? 2 : 0) |
      (st.braking ? 4 : 0) |
      (st.vehicleNitro ? 8 : 0) |
      (st.leaningOut ? 16 : 0) |
      seatBits;
    return {
      t: 'p',
      s: this.selfId,
      q: seq,
      d: [
        Math.round(st.x * 50) / 50,
        Math.round(st.y * 50) / 50,
        Math.round(st.z * 50) / 50,
        Math.round(st.yaw * 1000) / 1000,
        Math.round(st.vx * 20) / 20,
        Math.round(st.vz * 20) / 20,
        Math.round(st.speed * 20) / 20,
        Math.round(st.steer * 100) / 100,
        flags,
      ],
    };
  }

  /** Compact ~65-byte serialized kinematic array */
  private buildCompactKinematics(st: LocalPlayerNetSnapshot): string {
    return JSON.stringify(this.buildCompactKinematicsObj(st));
  }

  private sendSlowMetaIfNeeded(st: LocalPlayerNetSnapshot, force = false): void {
    const key = `${st.protagonist}|${st.outfit}|${st.weapon}|${st.hp}|${st.inVehicle ? 1 : 0}|${st.vehicleType ?? ''}|${st.vehicleColor ?? 0}|${st.vehicleIsTaxi ? 1 : 0}|${st.ridingHostId ?? ''}|${st.seatIdx ?? 0}|${st.district}`;
    if (!force && key === this.lastMetaKey) return;
    this.lastMetaKey = key;
    this.sendReliableBroadcast({ type: 'state', state: st });
  }

  // ==========================================
  // CO-OP WORLD ENTITIES & CO-OP MISSIONS API
  // ==========================================

  /** Host packs priority world police/enemies/bosses/traffic near ANY player and broadcasts compactly! */
  public sendWorldSnapshot(src: WorldEntitySyncSource): void {
    if (!this.connected || !this.isHost || this.remotes.size === 0) return;

    const focusPoints: { x: number; z: number }[] = [];
    if (this.lastLocalState) focusPoints.push({ x: this.lastLocalState.x, z: this.lastLocalState.z });
    for (const r of this.remotes.values()) {
      focusPoints.push({ x: r.x, z: r.z });
    }
    const minDistSqToAnyPlayer = (x: number, z: number): number => {
      let best = Infinity;
      for (const fp of focusPoints) {
        const d2 = (x - fp.x) * (x - fp.x) + (z - fp.z) * (z - fp.z);
        if (d2 < best) best = d2;
      }
      return best;
    };

    // Prioritize police, SWAT, syndicate, bosses FIRST, then nearest civilians (cap 22 actors!)
    const scoredActors = src.actors
      .filter((a) => a.alive)
      .map((a) => {
        const d2 = minDistSqToAnyPlayer(a.x, a.z);
        const prio = a.role === 'boss' ? 0 : a.role === 'police' || a.role === 'syndicate' ? 1 : 2;
        return { a, prio, d2 };
      })
      .filter((x) => x.prio <= 1 || x.d2 < 145 * 145)
      .sort((u, v) => (u.prio !== v.prio ? u.prio - v.prio : u.d2 - v.d2))
      .slice(0, 22);

    const packedActors = scoredActors.map(({ a }) => {
      const roleCode = a.role === 'boss' ? 4 : a.role === 'syndicate' ? 3 : a.role === 'police' ? (a.isSwat ? 2 : 1) : 0;
      const fl = (a.alive ? 1 : 0) | (a.aiming ? 2 : 0);
      return [
        a.id,
        roleCode,
        Math.round(a.x * 10) / 10,
        Math.round(a.z * 10) / 10,
        Math.round(a.yaw * 100) / 100,
        Math.round(a.vx * 10) / 10,
        Math.round(a.vz * 10) / 10,
        Math.round(a.hp),
        Math.round(a.maxHp),
        fl,
        encodeWeapon(a.weapon),
      ];
    });

    // Prioritize police cars, mission targets FIRST, then nearest traffic/parked cars (cap 16 vehicles!)
    const scoredVehs = src.vehicles
      .map((v) => {
        const d2 = minDistSqToAnyPlayer(v.x, v.z);
        const prio = v.isPolice || v.isMission ? 0 : 1;
        return { v, prio, d2 };
      })
      .filter((x) => x.prio === 0 || x.d2 < 190 * 190)
      .sort((u, v) => (u.prio !== v.prio ? u.prio - v.prio : u.d2 - v.d2))
      .slice(0, 16);

    const packedVehs = scoredVehs.map(({ v }) => {
      const fl =
        (v.siren ? 1 : 0) |
        (v.destroyed ? 2 : 0) |
        (v.isTaxi ? 4 : 0) |
        (v.isPolice ? 8 : 0) |
        (v.isMission ? 16 : 0) |
        (v.hasNpcDriver ? 32 : 0);
      return [
        v.id,
        encodeVehType(v.type),
        Math.round(v.x * 10) / 10,
        Math.round(v.y * 10) / 10,
        Math.round(v.z * 10) / 10,
        Math.round(v.yaw * 100) / 100,
        Math.round(v.vx * 10) / 10,
        Math.round(v.vz * 10) / 10,
        Math.round(v.speed * 10) / 10,
        v.colorHex,
        Math.round(v.hp),
        Math.round(v.maxHp),
        fl,
      ];
    });

    const msgObj = {
      type: 'ws_ent',
      senderId: this.selfId,
      w: src.wantedLevel,
      a: packedActors,
      v: packedVehs,
    };

    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(msgObj));
    } else if (this.bc) {
      this.bc.postMessage(msgObj);
    } else if ((this.gpMp || this.mqtt) && this.connected) {
      if (this.fastBc) {
        try {
          this.fastBc.postMessage(msgObj);
        } catch {
          // ignore
        }
      }
      const nonLocalPeers = Array.from(this.remotes.keys()).filter((id) => !this.localFastPeers.has(id));
      let allDirect = nonLocalPeers.length === 0 && this.remotes.size > 0;
      if (nonLocalPeers.length > 0 && this.rtc) {
        allDirect = this.rtc.sendFast(JSON.stringify(msgObj), nonLocalPeers);
      }
      if (!allDirect) {
        if (this.gpMp) {
          this.gpMp.send('w', this.wrapGamePushPayload(msgObj));
        } else if (this.mqtt && this.cloudTopic) {
          this.mqtt.publish(this.cloudTopic, JSON.stringify(msgObj), true);
        }
      }
    }
  }

  /** Guest reports bullet/grenade damage against a Host-owned synced cop, enemy, boss, or car! */
  public sendWorldHit(kind: 'actor' | 'vehicle', targetId: number, damage: number, weapon: WeaponId): void {
    if (!this.connected || this.isHost) return;
    this.sendReliableBroadcast({ type: 'world_hit', kind, targetId, damage, weapon });
  }

  /** Guest claims a Host-owned synced parked/traffic car so they can drive it without duplicates! */
  public sendClaimVehicle(vehId: number): void {
    if (!this.connected || this.isHost) return;
    this.sendReliableBroadcast({ type: 'world_claim_veh', vehId });
    this.removeSyncedVehicle(vehId);
  }

  /** Guest reports committing a crime so Host dispatches shared police cruisers for everyone! */
  public sendCrime(stars: number, x: number, z: number): void {
    if (!this.connected || this.isHost) return;
    this.sendReliableBroadcast({ type: 'crime', stars, x: Math.round(x), z: Math.round(z) });
  }

  /** Host broadcasts synchronized Co-Op Mission objective/markers/timer/bossHP to everyone! */
  public sendCoopMissionState(data: MpCoopMissionPayload): void {
    if (!this.connected || !this.isHost) return;
    this.activeCoopMissionTitle = data.active ? data.title : null;
    this.sendReliableBroadcast({ type: 'coop_mission', data });
  }

  /** Host broadcasts Co-Op Mission Victory + rewards to all teammates! */
  public sendCoopMissionDone(data: MpCoopMissionDonePayload): void {
    if (!this.connected || !this.isHost) return;
    this.activeCoopMissionTitle = null;
    this.sendReliableBroadcast({ type: 'coop_mission_done', data });
    this.cb.onStateChange();
  }

  /** Any player (guest or host) requests launching a Co-Op Story Mission for the room! */
  public requestCoopMissionStart(missionId: number): void {
    if (!this.connected) return;
    if (this.isHost) {
      this.cb.onHostCoopMissionRequest(missionId, this.playerName);
    } else {
      this.sendReliableBroadcast({ type: 'coop_mission_req', missionId });
      this.cb.onToast('🤝 Запрос запуска кооп-миссии отправлен хосту...', '#38bdf8');
    }
  }

  /** Host awards kill cash to a guest who eliminated a synced cop/enemy/boss! */
  public sendCoopKillReward(targetId: string, cash: number, label: string): void {
    if (!this.connected || !this.isHost) return;
    this.sendReliableBroadcast({ type: 'coop_kill_reward', targetId, cash, label });
  }

  /** Raycasts against synced police/SWAT/enemies/bosses & synced vehicles (for Guests & Passengers!). */
  public raycastSyncedWorld(
    origin: THREE.Vector3,
    dir: THREE.Vector3,
    maxDist: number
  ): { kind: 'actor' | 'vehicle'; id: number; dist: number; hitPoint: THREE.Vector3; isEnemyOrPolice: boolean } | null {
    if (!this.connected || this.isHost) return null;
    let best: {
      kind: 'actor' | 'vehicle';
      id: number;
      dist: number;
      hitPoint: THREE.Vector3;
      isEnemyOrPolice: boolean;
    } | null = null;
    const toTarget = new THREE.Vector3();

    for (const a of this.syncedActors.values()) {
      if (!a.alive) continue;
      const radius = a.role === 'boss' ? 1.0 : 0.72;
      toTarget.set(a.x - origin.x, 1.05 - origin.y, a.z - origin.z);
      const proj = toTarget.dot(dir);
      if (proj < 0.3 || proj > maxDist) continue;
      if (best && proj >= best.dist) continue;
      const perpSq = toTarget.lengthSq() - proj * proj;
      if (perpSq <= radius * radius) {
        best = {
          kind: 'actor',
          id: a.id,
          dist: proj,
          hitPoint: origin.clone().addScaledVector(dir, proj),
          isEnemyOrPolice: a.role !== 'civilian',
        };
      }
    }

    for (const v of this.syncedVehicles.values()) {
      if (v.destroyed) continue;
      const radius = v.type === 'swat' || v.type === 'van' ? 2.5 : 2.05;
      toTarget.set(v.x - origin.x, v.y + 1.0 - origin.y, v.z - origin.z);
      const proj = toTarget.dot(dir);
      if (proj < 0.5 || proj > maxDist) continue;
      if (best && proj >= best.dist) continue;
      const perpSq = toTarget.lengthSq() - proj * proj;
      if (perpSq <= radius * radius) {
        best = {
          kind: 'vehicle',
          id: v.id,
          dist: proj,
          hitPoint: origin.clone().addScaledVector(dir, proj),
          isEnemyOrPolice: v.isPolice || v.isMission,
        };
      }
    }
    return best;
  }

  /** Finds nearest synced world vehicle so a Guest can press [F] to hijack/drive it cleanly! */
  public findNearbySyncedVehicle(
    x: number,
    z: number,
    maxDist = 5.0
  ): {
    id: number;
    type: VehicleType;
    x: number;
    y: number;
    z: number;
    yaw: number;
    colorHex: number;
    isTaxi: boolean;
    isPolice: boolean;
    dist: number;
  } | null {
    if (!this.connected || this.isHost) return null;
    let best: {
      id: number;
      type: VehicleType;
      x: number;
      y: number;
      z: number;
      yaw: number;
      colorHex: number;
      isTaxi: boolean;
      isPolice: boolean;
      dist: number;
    } | null = null;
    for (const v of this.syncedVehicles.values()) {
      if (v.destroyed) continue;
      const d = Math.hypot(v.x - x, v.z - z);
      if (d <= maxDist && (!best || d < best.dist)) {
        best = {
          id: v.id,
          type: v.type,
          x: v.x,
          y: v.y,
          z: v.z,
          yaw: v.yaw,
          colorHex: v.colorHex,
          isTaxi: v.isTaxi,
          isPolice: v.isPolice,
          dist: d,
        };
      }
    }
    return best;
  }

  /** Returns all synced Host actors & vehicles within explosion/splash radius so Guest grenades deal real damage! */
  public getSyncedEntitiesInRadius(
    x: number,
    z: number,
    radius: number
  ): { kind: 'actor' | 'vehicle'; id: number; dist: number }[] {
    if (!this.connected || this.isHost) return [];
    const out: { kind: 'actor' | 'vehicle'; id: number; dist: number }[] = [];
    for (const a of this.syncedActors.values()) {
      if (!a.alive) continue;
      const d = Math.hypot(a.x - x, a.z - z);
      if (d < radius) out.push({ kind: 'actor', id: a.id, dist: d });
    }
    for (const v of this.syncedVehicles.values()) {
      if (v.destroyed) continue;
      const d = Math.hypot(v.x - x, v.z - z);
      if (d < radius) out.push({ kind: 'vehicle', id: v.id, dist: d });
    }
    return out;
  }

  /** Returns minimap blips for all synced police, SWAT, syndicate enemies, bosses & mission cars! */
  public getSyncedWorldMinimapBlips(wantedLevel: number): MinimapBlip[] {
    if (!this.connected || this.isHost) return [];
    const blips: MinimapBlip[] = [];
    for (const a of this.syncedActors.values()) {
      if (!a.alive) continue;
      if (a.role === 'syndicate' || a.role === 'boss') {
        blips.push({
          x: a.x,
          z: a.z,
          color: a.role === 'boss' ? '#ff2a6d' : '#ef4444',
          size: a.role === 'boss' ? 5.6 : 3.5,
          shape: 'circle',
        });
      } else if (a.role === 'police' && wantedLevel > 0) {
        blips.push({
          x: a.x,
          z: a.z,
          color: '#3b82f6',
          size: a.isSwat ? 4.1 : 3.3,
          shape: 'circle',
          isPolice: true,
        });
      }
    }
    for (const v of this.syncedVehicles.values()) {
      if (v.destroyed) continue;
      if (v.isPolice && wantedLevel > 0) {
        blips.push({
          x: v.x,
          z: v.z,
          color: '#ef4444',
          size: v.type === 'swat' ? 5.0 : 4.2,
          shape: 'square',
          isPolice: true,
        });
      } else if (v.isMission) {
        blips.push({
          x: v.x,
          z: v.z,
          color: '#f97316',
          size: 4.5,
          shape: 'square',
          pulse: true,
        });
      }
    }
    return blips;
  }

  public sendChat(text: string): void {
    const clean = text.trim().slice(0, 160);
    if (!clean || !this.connected) return;
    if (this.isPeerBusMode()) {
      this.sendRaw({ type: 'chat', text: clean });
      this.cb.onChat({
        id: `c_${this.chatSeq++}`,
        sender: this.playerName,
        text: clean,
        color: this.selfColor,
        time: nowTimeStr(),
      });
    } else {
      this.sendRaw({ type: 'chat', text: clean });
    }
  }

  public sendFire(from: THREE.Vector3, to: THREE.Vector3, weapon: WeaponId): void {
    if (!this.connected) return;
    this.sendFastEvent({
      type: 'fire',
      from: [Number(from.x.toFixed(2)), Number(from.y.toFixed(2)), Number(from.z.toFixed(2))],
      to: [Number(to.x.toFixed(2)), Number(to.y.toFixed(2)), Number(to.z.toFixed(2))],
      weapon,
    });
  }

  public sendHorn(x: number, z: number, isShowCar: boolean): void {
    if (!this.connected) return;
    this.sendFastEvent({ type: 'horn', x: Math.round(x), z: Math.round(z), isShowCar });
  }

  public sendExplosion(x: number, y: number, z: number, scale = 1): void {
    if (!this.connected) return;
    this.sendFastEvent({ type: 'explosion', x, y, z, scale });
  }

  public sendHit(targetId: string, damage: number, weapon: WeaponId): void {
    if (!this.connected || !this.pvpEnabled) return;
    this.sendRaw({ type: 'hit', targetId, damage, weapon });
  }

  public sendKilled(killerId: string, killerName: string): void {
    if (!this.connected) return;
    this.sendRaw({ type: 'killed', killerId, killerName });
    if (this.isPeerBusMode()) {
      this.pushSystemChat(`💥 ${killerName} устранил ${this.playerName}!`);
    }
  }

  public setPvpEnabled(enabled: boolean): void {
    this.pvpEnabled = enabled;
    if (this.connected) {
      this.sendRaw({ type: 'set_pvp', enabled });
      if (this.isPeerBusMode()) {
        this.pushSystemChat(enabled ? '⚔️ PvP-режим ВКЛЮЧЁН' : '🕊 Мирный режим ВКЛЮЧЁН (PvP выкл)');
      }
    }
    this.cb.onStateChange();
  }

  public startRoomRace(routeName: string, checkpoints: { x: number; z: number }[]): void {
    if (!this.connected) return;
    this.sendRaw({ type: 'race_start', routeName, checkpoints });
    if (this.isPeerBusMode()) {
      this.pushSystemChat(`🏁 ${this.playerName} запустил совместную гонку «${routeName}»!`);
      this.cb.onRaceChallenge(this.playerName, routeName, checkpoints);
    }
  }

  public sendRaceFinish(timeSec: number): void {
    if (!this.connected) return;
    this.sendRaw({ type: 'race_finish', timeSec: Number(timeSec.toFixed(1)) });
    if (this.isPeerBusMode()) {
      this.pushSystemChat(`🏆 ${this.playerName} финишировал в гонке за ${timeSec.toFixed(1)} сек!`);
    }
  }

  /** Raycasts against remote players for live PvP gunfire hits (excludes own driver/co-passengers!). */
  public raycastRemotePlayers(
    origin: THREE.Vector3,
    dir: THREE.Vector3,
    maxDist: number,
    excludeIds?: Set<string>
  ): { id: string; name: string; dist: number; hitPoint: THREE.Vector3 } | null {
    if (!this.connected || !this.pvpEnabled) return null;
    let best: { id: string; name: string; dist: number; hitPoint: THREE.Vector3 } | null = null;
    const toTarget = new THREE.Vector3();

    for (const r of this.remotes.values()) {
      if (excludeIds?.has(r.id)) continue;
      const radius = r.inVehicle && !r.ridingHostId ? 2.1 : 0.78;
      const centerY = r.y + (r.inVehicle && !r.ridingHostId ? 0.95 : 1.05);
      toTarget.set(r.x - origin.x, centerY - origin.y, r.z - origin.z);
      const proj = toTarget.dot(dir);
      if (proj < 0.4 || proj > maxDist) continue;
      if (best && proj >= best.dist) continue;

      const perpSq = toTarget.lengthSq() - proj * proj;
      if (perpSq <= radius * radius) {
        best = {
          id: r.id,
          name: r.name,
          dist: proj,
          hitPoint: origin.clone().addScaledVector(dir, proj),
        };
      }
    }
    return best;
  }

  public update(
    dt: number,
    elapsed: number,
    localState: LocalPlayerNetSnapshot,
    timeOfDay: number,
    weather: WeatherType,
    localVehTransform?: { x: number; y: number; z: number; yaw: number; type?: VehicleType } | null,
    hostWorldSource?: WorldEntitySyncSource | null
  ): void {
    this.lastLocalState = localState;

    if (this.connected) {
      const moved =
        Math.abs(localState.x - this.lastSentX) > 0.02 ||
        Math.abs(localState.z - this.lastSentZ) > 0.02 ||
        Math.abs(localState.yaw - this.lastSentYaw) > 0.01 ||
        Math.abs(localState.speed) > 0.06;

      // Input-edge instant flush: zero tick wait on aiming, braking, nitro, vehicle switch, or sharp turn!
      const inputEdge =
        localState.aiming !== this.lastSentAiming ||
        localState.braking !== this.lastSentBraking ||
        localState.inVehicle !== this.lastSentInVeh ||
        Boolean(localState.vehicleNitro) !== this.lastSentNitro ||
        Math.abs(localState.yaw - this.lastSentYaw) > 0.14;

      if (this.mqtt || this.gpMp) {
        const peerIds = Array.from(this.remotes.keys());
        const hasPeers = peerIds.length > 0;
        const cov = this.getDirectCoverageCounts();
        const nonLocalPeers = peerIds.filter((id) => !this.localFastPeers.has(id));
        const hasAnyDirect = cov.totalDirect > 0;

        this.metaSyncAccum += dt;
        const forceMeta = this.metaSyncAccum >= 2.8;
        if (forceMeta) this.metaSyncAccum = 0;
        this.sendSlowMetaIfNeeded(localState, forceMeta);

        this.sendAccum += dt;
        this.cloudFallbackAccum += dt;
        this.idleHeartbeatAccum += dt;

        // 60 Hz (16ms) over 1-ms Local Fast-Lane & Direct Binary WebRTC UDP; 30 Hz (32ms) on GamePush 'fast' relay!
        const activeTickInterval = hasAnyDirect ? 0.016 : this.gpMp ? 0.032 : 0.033;
        const fastTickDue =
          (inputEdge && this.sendAccum >= 0.008) ||
          (moved ? this.sendAccum >= activeTickInterval : this.idleHeartbeatAccum >= 0.65);

        if (fastTickDue && hasPeers) {
          this.sendAccum = 0;
          if (!moved && !inputEdge) this.idleHeartbeatAccum = 0;
          this.lastSentX = localState.x;
          this.lastSentZ = localState.z;
          this.lastSentYaw = localState.yaw;
          this.lastSentAiming = localState.aiming;
          this.lastSentBraking = localState.braking;
          this.lastSentInVeh = localState.inVehicle;
          this.lastSentNitro = Boolean(localState.vehicleNitro);

          // 1. 26-byte binary ArrayBuffer over 1-ms local fast lane + direct WebRTC UDP (60 Hz, 0 JSON!)
          const binBuf = this.buildBinaryKinematicsPacket(localState);
          if (this.fastBc && cov.localFast > 0) {
            try {
              this.fastBc.postMessage({ s: this.selfId, _bin: binBuf });
            } catch {
              // ignore
            }
          }

          let allNonLocalDirect = nonLocalPeers.length === 0;
          if (nonLocalPeers.length > 0 && this.rtc) {
            allNonLocalDirect = this.rtc.sendFastBinary(binBuf, nonLocalPeers);
          }

          // 2. Relay fallback ONLY for peers not yet upgraded to direct P2P / 1-ms lane!
          if (!allNonLocalDirect) {
            if (this.gpMp && (this.cloudFallbackAccum >= 0.032 || inputEdge || !moved)) {
              this.cloudFallbackAccum = 0;
              this.gpMp.send('p', this.wrapGamePushPayload(this.buildCompactKinematicsObj(localState)));
            } else if (this.mqtt && this.cloudTopic && (this.cloudFallbackAccum >= 0.085 || inputEdge || !moved)) {
              this.cloudFallbackAccum = 0;
              this.mqtt.publish(this.cloudTopic, this.buildCompactKinematics(localState), true);
            }
          }
        }

        // Periodic RTT ping probe when not fully on direct P2P/1ms
        if (cov.rtcDirect === 0 && cov.localFast === 0) {
          this.pingAccum += dt;
          if (this.pingAccum >= 3.0) {
            this.pingAccum = 0;
            if (this.gpMp) {
              const nativePing = this.gpMp.getPingMs();
              if (nativePing !== null) {
                this.pingMs = nativePing;
                this.cb.onStateChange();
              } else {
                this.gpMp.sendEchoPing(performance.now());
              }
            } else if (this.mqtt && this.cloudTopic) {
              this.mqtt.publish(
                this.cloudTopic,
                JSON.stringify({ type: 'cloud_ping', senderId: this.selfId, ts: performance.now() }),
                true
              );
            }
          }
        }
      } else {
        this.sendAccum += dt;
        this.idleHeartbeatAccum += dt;
        // 60 Hz for 1-ms BroadcastChannel tabs, 30 Hz for WebSocket server
        const wsInterval = this.bc ? 0.016 : 0.033;
        const wsDue = inputEdge || (moved ? this.sendAccum >= wsInterval : this.idleHeartbeatAccum >= 0.5);
        if (wsDue) {
          this.sendAccum = 0;
          if (!moved && !inputEdge) this.idleHeartbeatAccum = 0;
          this.lastSentX = localState.x;
          this.lastSentZ = localState.z;
          this.lastSentYaw = localState.yaw;
          this.lastSentAiming = localState.aiming;
          this.lastSentBraking = localState.braking;
          this.lastSentInVeh = localState.inVehicle;
          this.lastSentNitro = Boolean(localState.vehicleNitro);
          this.sendRaw({ type: 'state', state: localState });
        }

        if (this.ws && this.ws.readyState === WebSocket.OPEN) {
          this.pingAccum += dt;
          if (this.pingAccum >= 2.5) {
            this.pingAccum = 0;
            this.sendRaw({ type: 'ping', ts: performance.now() });
          }
        }
      }

      // Host broadcasts synchronized police, SWAT, enemies, bosses & traffic (20 Hz on P2P/1ms, 10 Hz on relay!)
      if (this.isHost && hostWorldSource && this.remotes.size > 0) {
        const cov = this.getDirectCoverageCounts();
        const allDirectOk = this.bc !== null || this.ws !== null || cov.totalDirect >= this.remotes.size;
        const worldInterval = allDirectOk ? 0.055 : this.gpMp ? 0.1 : 0.15;
        this.worldEntitySendAccum += dt;
        if (this.worldEntitySendAccum >= worldInterval) {
          this.worldEntitySendAccum = 0;
          this.sendWorldSnapshot(hostWorldSource);
        }
      }

      if (this.isHost) {
        this.worldSyncAccum += dt;
        if (this.worldSyncAccum >= 4.0) {
          this.worldSyncAccum = 0;
          this.sendRaw({ type: 'world_sync', timeOfDay, weather });
        }
      }

      if (this.isPeerBusMode()) {
        this.localTabHeartbeatAccum += dt;
        if (this.localTabHeartbeatAccum >= 3.0) {
          this.localTabHeartbeatAccum = 0;
          const now = Date.now();
          let removedAny = false;
          for (const [id, r] of this.remotes.entries()) {
            if (now - r.lastSeenAt > 11000) {
              this.removeRemoteEntity(id);
              this.rtc?.removePeer(id);
              this.localFastPeers.delete(id);
              this.peerJoinedAt.delete(id);
              removedAny = true;
            }
          }
          if (removedAny) {
            this.recomputePeerHost();
            this.cb.onStateChange();
          }
        }
      }
    }

    // Pass 1: Low-Latency Ping-Aware Dead-Reckoning + 60/120 FPS Interpolation for drivers & on-foot players!
    const nowPerf = performance.now();
    const rotAlpha = 1 - Math.exp(-24 * dt);
    const spdAlpha = 1 - Math.exp(-18 * dt);

    for (const r of this.remotes.values()) {
      if (r.ridingHostId) continue; // handled in Pass 2 locked cleanly onto driver car!
      const isDirectPeer =
        this.bc !== null || this.localFastPeers.has(r.id) || (this.rtc !== null && this.rtc.hasDirectPeer(r.id));
      const peerPingMs = this.localFastPeers.has(r.id) || this.bc !== null
        ? 1
        : this.rtc?.getPeerPing(r.id) ?? this.pingMs;
      const halfRttSec = Math.min(0.075, Math.max(0, peerPingMs * 0.0005));
      const ageSec = Math.min(0.22, Math.max(0, (nowPerf - r.lastPacketMs) / 1000));
      const leadSec = Math.min(0.24, ageSec + halfRttSec * 0.45);
      const predX = r.tx + r.tvx * leadSec;
      const predZ = r.tz + r.tvz * leadSec;

      const distErr = Math.hypot(predX - r.x, predZ - r.z);
      if (distErr > 38) {
        r.x = predX;
        r.y = r.ty;
        r.z = predZ;
        r.yaw = r.tyaw;
      } else {
        const rate = isDirectPeer ? (distErr > 3.5 ? 34 : 26) : distErr > 4.5 ? 24 : 18;
        const posAlpha = 1 - Math.exp(-rate * dt);
        r.x += (predX - r.x) * posAlpha;
        r.y += (r.ty - r.y) * posAlpha;
        r.z += (predZ - r.z) * posAlpha;
        r.yaw = lerpAngle(r.yaw, r.tyaw, rotAlpha);
      }

      const velMag = Math.hypot(r.tvx, r.tvz);
      const targetAnimSpd = Math.abs(r.tspeed) > 0.15 ? r.tspeed : velMag;
      r.speed += (targetAnimSpd - r.speed) * spdAlpha;
      r.steer += (r.tsteer - r.steer) * rotAlpha;

      if (r.inVehicle && r.vehicleRig) {
        r.vehicleRig.root.visible = true;
        r.vehicleRig.root.position.set(r.x, r.y, r.z);
        r.vehicleRig.root.rotation.y = r.yaw;
        if (r.vehicleRig.motoRider) r.vehicleRig.motoRider.root.visible = false;
        if (r.vehicleType === 'moto') {
          const leanZ = THREE.MathUtils.clamp(-r.steer * Math.min(1, Math.abs(r.speed) / 14) * 0.44, -0.42, 0.42);
          r.vehicleRig.bodyGroup.rotation.z = THREE.MathUtils.lerp(r.vehicleRig.bodyGroup.rotation.z, leanZ, Math.min(1, dt * 10));
          const sinY = Math.sin(r.yaw);
          const cosY = Math.cos(r.yaw);
          r.charRig.root.visible = true;
          r.charRig.leftLeg.visible = true;
          r.charRig.rightLeg.visible = true;
          r.charRig.root.position.set(r.x - sinY * 0.27, r.y + 0.21, r.z - cosY * 0.27);
          r.charRig.root.rotation.order = 'YXZ';
          r.charRig.root.rotation.set(0, r.yaw, r.vehicleRig.bodyGroup.rotation.z);
          r.charRig.animate(dt, 0, false, 0, 'bike_ride', THREE.MathUtils.clamp(r.steer / 0.55, -1, 1));
        } else {
          r.charRig.root.visible = false;
        }
        r.wheelSpin += r.speed * dt * 2.3;
        for (const wh of r.vehicleRig.wheels) {
          wh.rotation.x = r.wheelSpin;
        }
        for (const fw of r.vehicleRig.frontWheels) {
          fw.rotation.y = r.steer;
        }
        for (const bl of r.vehicleRig.brakeLights) {
          bl.emissiveIntensity = r.braking ? 2.6 : 0.65;
        }
        r.nametagSprite.position.set(r.x, r.y + 3.05, r.z);
      } else {
        if (r.vehicleRig) r.vehicleRig.root.visible = false;
        r.charRig.root.visible = true;
        r.charRig.leftLeg.visible = true;
        r.charRig.rightLeg.visible = true;
        r.charRig.root.position.set(r.x, r.y, r.z);
        r.charRig.root.rotation.y = r.yaw;
        r.charRig.root.rotation.z = 0;
        r.charRig.body.position.y = 0;
        r.charRig.animate(dt, Math.abs(r.speed), r.aiming, 0, undefined, 0, 0, 0);
        r.nametagSprite.position.set(r.x, r.y + 2.48 + Math.sin(elapsed * 2) * 0.03, r.z);
      }
    }

    // Pass 2: Weld Multi-Passenger remote avatars directly onto Driver's car (ZERO jitter/lag!)
    for (const r of this.remotes.values()) {
      if (!r.ridingHostId) continue;
      if (r.vehicleRig) r.vehicleRig.root.visible = false;

      let hostCar: { x: number; y: number; z: number; yaw: number; type?: VehicleType } | null = null;
      if (r.ridingHostId === this.selfId && localVehTransform) {
        hostCar = localVehTransform;
      } else {
        const drv = this.remotes.get(r.ridingHostId);
        if (drv && drv.inVehicle) {
          hostCar = { x: drv.x, y: drv.y, z: drv.z, yaw: drv.yaw, type: drv.vehicleType };
        }
      }

      if (hostCar) {
        const seatPos = getPassengerSeatWorldPos(
          hostCar.x,
          hostCar.y,
          hostCar.z,
          hostCar.yaw,
          r.seatIdx || 1,
          r.leaningOut || r.aiming,
          hostCar.type
        );
        r.x = seatPos.x;
        r.y = seatPos.y;
        r.z = seatPos.z;
        r.yaw = lerpAngle(r.yaw, r.tyaw, rotAlpha);
      } else {
        r.x += (r.tx - r.x) * (1 - Math.exp(-16 * dt));
        r.y += (r.ty - r.y) * (1 - Math.exp(-16 * dt));
        r.z += (r.tz - r.z) * (1 - Math.exp(-16 * dt));
        r.yaw = lerpAngle(r.yaw, r.tyaw, rotAlpha);
      }

      r.charRig.root.visible = true;
      r.charRig.leftLeg.visible = false;
      r.charRig.rightLeg.visible = false;
      r.charRig.root.position.set(r.x, r.y, r.z);
      r.charRig.root.rotation.y = r.yaw;
      r.charRig.animate(dt, 0, r.aiming || r.leaningOut, 0, 'idle', 0, 0, 0);
      r.charRig.body.position.y = r.leaningOut ? 0.02 : -0.06;
      r.charRig.root.rotation.z = r.leaningOut ? (r.seatIdx === 2 ? 0.22 : -0.22) : 0;
      r.nametagSprite.position.set(r.x, r.y + 2.25, r.z);
    }

    // Pass 3: Smooth 60 FPS Dead-Reckoning & Siren Animation for Synced World Police, Enemies & Traffic (Guests)
    if (!this.isHost && (this.syncedActors.size > 0 || this.syncedVehicles.size > 0)) {
      this.updateSyncedWorldEntities(dt, elapsed, nowPerf);
    }
  }

  private handleServerMessage(msg: Record<string, unknown>): void {
    const t = String(msg.type || '');
    if (t === 'pong') {
      const ts = Number(msg.ts) || 0;
      this.pingMs = Math.max(1, Math.round(performance.now() - ts));
      return;
    }
    if (t === 'error') {
      this.connecting = false;
      this.statusText = String(msg.message || 'Ошибка комнаты');
      this.cb.onToast(`❌ ${this.statusText}`, '#ef4444');
      this.cb.onStateChange();
      return;
    }
    if (t === 'welcome') {
      this.connecting = false;
      this.connected = true;
      this.selfId = String(msg.id || '');
      this.selfColor = String(msg.color || '#05d9e8');
      this.roomCode = String(msg.room || this.roomCode);
      this.isHost = msg.hostId === this.selfId;
      this.pvpEnabled = msg.pvpEnabled !== false;
      this.statusText = `Онлайн • ${this.roomCode}`;

      const players = Array.isArray(msg.players) ? (msg.players as Record<string, unknown>[]) : [];
      for (const p of players) {
        this.upsertRemoteFromPacket(p);
      }

      if (!this.isHost && typeof msg.timeOfDay === 'number') {
        this.cb.onWorldSync(msg.timeOfDay, (msg.weather as WeatherType) || 'clear');
      }

      this.pushSystemChat(
        `Вы вошли в комнату «${this.roomCode}» (${players.length + 1} игроков). Нажми [Y] для чата, [M] для списка игроков.`
      );
      this.cb.onToast(`🌐 Подключено к комнате «${this.roomCode}» (${players.length + 1} в сети)!`, '#4ade80');
      this.cb.onStateChange();
      return;
    }
    if (t === 'player_join') {
      const p = msg.player as Record<string, unknown>;
      if (p) {
        this.upsertRemoteFromPacket(p);
        const name = String(p.name || 'Игрок');
        this.pushSystemChat(`🟢 ${name} присоединился к Санта-Вере!`);
        this.cb.onToast(`🟢 ${name} вошёл в комнату`, '#4ade80');
        this.cb.onStateChange();
      }
      return;
    }
    if (t === 'player_leave') {
      const id = String(msg.id || '');
      const name = String(msg.name || 'Игрок');
      this.removeRemoteEntity(id);
      if (msg.hostId === this.selfId && !this.isHost) {
        this.isHost = true;
        this.clearSyncedWorld();
        this.pushSystemChat('👑 Вы стали хостом комнаты!');
      }
      this.pushSystemChat(`🔴 ${name} покинул комнату.`);
      this.cb.onStateChange();
      return;
    }
    if (t === 'player_state') {
      const id = String(msg.id || '');
      const st = msg.state as LocalPlayerNetSnapshot | undefined;
      if (id && st) this.applyRemoteState(id, st);
      return;
    }
    if (t === 'chat') {
      this.cb.onChat({
        id: `c_${this.chatSeq++}`,
        sender: String(msg.sender || 'Игрок'),
        text: String(msg.text || ''),
        color: String(msg.color || '#05d9e8'),
        time: nowTimeStr(),
      });
      return;
    }
    if (t === 'fire') {
      const f = msg.from as number[];
      const to = msg.to as number[];
      if (Array.isArray(f) && Array.isArray(to)) {
        this.cb.onRemoteFire(
          new THREE.Vector3(f[0], f[1], f[2]),
          new THREE.Vector3(to[0], to[1], to[2]),
          (msg.weapon as WeaponId) || 'pistol'
        );
      }
      return;
    }
    if (t === 'horn') {
      this.cb.onRemoteHorn(Number(msg.x) || 0, Number(msg.z) || 0, !!msg.isShowCar);
      return;
    }
    if (t === 'explosion') {
      this.cb.onRemoteExplosion(
        Number(msg.x) || 0,
        Number(msg.y) || 0,
        Number(msg.z) || 0,
        Number(msg.scale) || 1
      );
      return;
    }
    if (t === 'damage') {
      this.cb.onReceiveDamage(
        String(msg.fromId || ''),
        String(msg.fromName || 'Игрок'),
        Number(msg.damage) || 12,
        (msg.weapon as WeaponId) || 'pistol'
      );
      return;
    }
    if (t === 'killfeed') {
      const kId = String(msg.killerId || '');
      const rem = this.remotes.get(kId);
      if (rem) rem.kills = Number(msg.killerKills) || rem.kills + 1;
      const line = `💥 ${String(msg.killerName || 'Игрок')} устранил ${String(msg.victimName || 'Игрок')}!`;
      this.pushSystemChat(line);
      this.cb.onToast(line, '#f43f5e');
      this.cb.onStateChange();
      return;
    }
    if (t === 'world_sync') {
      if (!this.isHost && typeof msg.timeOfDay === 'number') {
        this.cb.onWorldSync(msg.timeOfDay, (msg.weather as WeatherType) || 'clear');
      }
      return;
    }
    if (t === 'pvp_changed') {
      this.pvpEnabled = !!msg.enabled;
      const label = this.pvpEnabled
        ? `⚔️ ${String(msg.by || 'Игрок')} включил PvP-режим!`
        : `🕊 ${String(msg.by || 'Игрок')} включил Мирный режим (PvP выкл)`;
      this.pushSystemChat(label);
      this.cb.onToast(label, this.pvpEnabled ? '#f43f5e' : '#38bdf8');
      this.cb.onStateChange();
      return;
    }
    if (t === 'race_start') {
      const starter = String(msg.starterName || 'Игрок');
      const routeName = String(msg.routeName || 'Большой круг Санта-Веры');
      const cps = Array.isArray(msg.checkpoints) ? (msg.checkpoints as { x: number; z: number }[]) : [];
      this.pushSystemChat(`🏁 ${starter} запустил онлайн-гонку «${routeName}»!`);
      this.cb.onRaceChallenge(starter, routeName, cps);
      return;
    }
    if (t === 'race_finish') {
      const line = `🏆 ${String(msg.winnerName || 'Игрок')} финишировал в онлайн-гонке за ${Number(msg.timeSec || 0).toFixed(1)}с!`;
      this.pushSystemChat(line);
      this.cb.onToast(line, '#fbbf24');
      return;
    }
    if (t === 'ws_ent') {
      if (!this.isHost) this.applyWorldEntitySnapshot(msg);
      return;
    }
    if (t === 'world_hit') {
      if (this.isHost) {
        this.cb.onHostReceiveWorldHit({
          fromId: String(msg.fromId || ''),
          fromName: String(msg.fromName || 'Игрок'),
          kind: msg.kind === 'vehicle' ? 'vehicle' : 'actor',
          targetId: Number(msg.targetId) || 0,
          damage: Number(msg.damage) || 18,
          weapon: (msg.weapon as WeaponId) || 'pistol',
        });
      }
      return;
    }
    if (t === 'world_claim_veh') {
      if (this.isHost) {
        this.cb.onHostReceiveClaimVehicle(Number(msg.vehId) || 0, String(msg.fromId || ''));
      }
      return;
    }
    if (t === 'crime') {
      if (this.isHost) {
        this.cb.onHostReceiveCrime(Number(msg.stars) || 1, Number(msg.x) || 0, Number(msg.z) || 0);
      }
      return;
    }
    if (t === 'coop_mission' && msg.data) {
      const data = msg.data as MpCoopMissionPayload;
      this.activeCoopMissionTitle = data.active ? data.title : null;
      this.cb.onCoopMissionUpdate(data);
      this.cb.onStateChange();
      return;
    }
    if (t === 'coop_mission_done' && msg.data) {
      this.activeCoopMissionTitle = null;
      this.cb.onCoopMissionDone(msg.data as MpCoopMissionDonePayload);
      this.cb.onStateChange();
      return;
    }
    if (t === 'coop_mission_req') {
      if (this.isHost) {
        this.cb.onHostCoopMissionRequest(Number(msg.missionId) || 1, String(msg.fromName || 'Игрок'));
      }
      return;
    }
    if (t === 'coop_kill_reward') {
      this.cb.onCoopKillReward(Number(msg.cash) || 150, String(msg.label || 'Враг устранён'));
    }
  }

  private handleLocalTabMessage(msg: Record<string, unknown>): void {
    const t = String(msg.type || '');
    const senderId = String(msg.senderId || '');
    const senderName = String(msg.senderName || msg.name || 'Вкладка');
    const senderColor = String(msg.senderColor || msg.color || '#ff2a6d');

    if (t === 'tab_hello') {
      const joinedAt = Number(msg.joinedAt) || Date.now();
      this.peerJoinedAt.set(senderId, joinedAt);
      this.upsertRemoteFromPacket({
        id: senderId,
        name: senderName,
        color: senderColor,
        kills: 0,
        isHost: Boolean(msg.isSdkHost),
        state: msg.state,
      });
      this.recomputePeerHost();
      this.ensurePeerDirectLink(senderId);
      // Reply with our own presence so both players immediately see each other
      this.sendReliableBroadcast({
        type: 'tab_ack',
        name: this.playerName,
        color: this.selfColor,
        joinedAt: this.selfJoinedAt,
        isSdkHost: this.isHost,
        state: this.lastLocalState,
      });
      this.pushSystemChat(`🟢 ${senderName} зашёл в комнату!`);
      this.cb.onToast(`🟢 ${senderName} в вашей комнате!`, '#4ade80');
      this.cb.onStateChange();
      return;
    }
    if (t === 'tab_ack') {
      const existed = this.remotes.has(senderId);
      const joinedAt = Number(msg.joinedAt) || Date.now();
      this.peerJoinedAt.set(senderId, joinedAt);
      this.upsertRemoteFromPacket({
        id: senderId,
        name: senderName,
        color: senderColor,
        kills: 0,
        isHost: Boolean(msg.isSdkHost),
        state: msg.state,
      });
      this.recomputePeerHost();
      this.ensurePeerDirectLink(senderId);
      if (!existed) {
        this.pushSystemChat(`🟢 ${senderName} уже в комнате!`);
        this.cb.onStateChange();
      }
      return;
    }
    if (t === 'tab_bye') {
      this.removeRemoteEntity(senderId);
      this.rtc?.removePeer(senderId);
      this.localFastPeers.delete(senderId);
      this.peerJoinedAt.delete(senderId);
      this.recomputePeerHost();
      this.pushSystemChat(`🔴 ${senderName} вышел из комнаты.`);
      this.cb.onStateChange();
      return;
    }
    if (t === 'world_sync') {
      if (!this.isHost && typeof msg.timeOfDay === 'number') {
        this.cb.onWorldSync(msg.timeOfDay, (msg.weather as WeatherType) || 'clear');
      }
      return;
    }
    if (t === 'state' && msg.state) {
      if (!this.remotes.has(senderId)) {
        this.peerJoinedAt.set(senderId, Date.now());
        this.upsertRemoteFromPacket({
          id: senderId,
          name: senderName,
          color: senderColor,
          kills: 0,
          isHost: false,
          state: msg.state,
        });
        this.recomputePeerHost();
        this.ensurePeerDirectLink(senderId);
        this.cb.onStateChange();
      } else {
        this.ensurePeerDirectLink(senderId);
        this.applyRemoteState(senderId, msg.state as LocalPlayerNetSnapshot);
      }
      return;
    }
    if (t === 'chat') {
      this.cb.onChat({
        id: `c_${this.chatSeq++}`,
        sender: senderName,
        text: String(msg.text || ''),
        color: senderColor,
        time: nowTimeStr(),
      });
      return;
    }
    if (t === 'fire') {
      const f = msg.from as number[];
      const to = msg.to as number[];
      if (Array.isArray(f) && Array.isArray(to)) {
        this.cb.onRemoteFire(
          new THREE.Vector3(f[0], f[1], f[2]),
          new THREE.Vector3(to[0], to[1], to[2]),
          (msg.weapon as WeaponId) || 'pistol'
        );
      }
      return;
    }
    if (t === 'horn') {
      this.cb.onRemoteHorn(Number(msg.x) || 0, Number(msg.z) || 0, !!msg.isShowCar);
      return;
    }
    if (t === 'explosion') {
      this.cb.onRemoteExplosion(
        Number(msg.x) || 0,
        Number(msg.y) || 0,
        Number(msg.z) || 0,
        Number(msg.scale) || 1
      );
      return;
    }
    if (t === 'hit' && msg.targetId === this.selfId && this.pvpEnabled) {
      this.cb.onReceiveDamage(senderId, senderName, Number(msg.damage) || 12, (msg.weapon as WeaponId) || 'pistol');
      return;
    }
    if (t === 'killed') {
      const line = `💥 ${String(msg.killerName || 'Игрок')} устранил ${senderName}!`;
      this.pushSystemChat(line);
      this.cb.onToast(line, '#f43f5e');
      return;
    }
    if (t === 'set_pvp') {
      this.pvpEnabled = !!msg.enabled;
      this.cb.onStateChange();
      return;
    }
    if (t === 'race_start') {
      const cps = Array.isArray(msg.checkpoints) ? (msg.checkpoints as { x: number; z: number }[]) : [];
      this.cb.onRaceChallenge(senderName, String(msg.routeName || 'Онлайн-гонка'), cps);
      return;
    }
    if (t === 'race_finish') {
      const line = `🏆 ${senderName} финишировал в гонке за ${Number(msg.timeSec || 0).toFixed(1)}с!`;
      this.pushSystemChat(line);
      this.cb.onToast(line, '#fbbf24');
      return;
    }
    if (t === 'ws_ent') {
      if (!this.isHost) this.applyWorldEntitySnapshot(msg);
      return;
    }
    if (t === 'world_hit') {
      if (this.isHost) {
        this.cb.onHostReceiveWorldHit({
          fromId: senderId,
          fromName: senderName,
          kind: msg.kind === 'vehicle' ? 'vehicle' : 'actor',
          targetId: Number(msg.targetId) || 0,
          damage: Number(msg.damage) || 18,
          weapon: (msg.weapon as WeaponId) || 'pistol',
        });
      }
      return;
    }
    if (t === 'world_claim_veh') {
      if (this.isHost) {
        this.cb.onHostReceiveClaimVehicle(Number(msg.vehId) || 0, senderId);
      }
      return;
    }
    if (t === 'crime') {
      if (this.isHost) {
        this.cb.onHostReceiveCrime(Number(msg.stars) || 1, Number(msg.x) || 0, Number(msg.z) || 0);
      }
      return;
    }
    if (t === 'coop_mission' && msg.data) {
      if (!this.isHost) {
        const data = msg.data as MpCoopMissionPayload;
        this.activeCoopMissionTitle = data.active ? data.title : null;
        this.cb.onCoopMissionUpdate(data);
        this.cb.onStateChange();
      }
      return;
    }
    if (t === 'coop_mission_done' && msg.data) {
      if (!this.isHost) {
        this.activeCoopMissionTitle = null;
        this.cb.onCoopMissionDone(msg.data as MpCoopMissionDonePayload);
        this.cb.onStateChange();
      }
      return;
    }
    if (t === 'coop_mission_req') {
      if (this.isHost) {
        this.cb.onHostCoopMissionRequest(Number(msg.missionId) || 1, senderName);
      }
      return;
    }
    if (t === 'coop_kill_reward' && msg.targetId === this.selfId) {
      this.cb.onCoopKillReward(Number(msg.cash) || 150, String(msg.label || 'Враг устранён'));
    }
  }

  /** Applies 26-byte zero-JSON binary kinematics frame from direct WebRTC UDP or 1ms Local Fast-Lane! */
  private applyBinaryKinematics(id: string, pkt: BinaryKinematicsPacket): void {
    const r = this.remotes.get(id);
    if (!r) return;

    // 16-bit wraparound-safe sequence ordering (drops stale out-of-order UDP packets cleanly)
    if (pkt.seq > 0 && r.lastSeq > 0) {
      const diff = (pkt.seq - (r.lastSeq & 0xffff)) & 0xffff;
      if (diff === 0 || diff > 32768) {
        return;
      }
    }
    if (pkt.seq > 0) r.lastSeq = pkt.seq;

    r.lastSeenAt = Date.now();
    r.lastPacketMs = performance.now();
    r.tx = pkt.x;
    r.ty = pkt.y;
    r.tz = pkt.z;
    r.tyaw = pkt.yaw;
    r.tvx = pkt.vx;
    r.tvz = pkt.vz;
    r.tspeed = pkt.speed;
    r.tsteer = pkt.steer;

    const flags = pkt.flags | 0;
    r.inVehicle = (flags & 1) !== 0;
    r.aiming = (flags & 2) !== 0;
    r.braking = (flags & 4) !== 0;
    r.vehicleNitro = (flags & 8) !== 0;
    r.leaningOut = (flags & 16) !== 0;
    const seatFromFlags = (flags >> 5) & 3;
    if (r.ridingHostId && seatFromFlags > 0) r.seatIdx = seatFromFlags;
  }

  /** Applies compact ~65-byte kinematic UDP/cloud frame with sequence-number ordering & velocity! */
  private applyCompactKinematics(id: string, msg: Record<string, unknown>): void {
    const r = this.remotes.get(id);
    if (!r) return;
    const d = msg.d as number[];
    if (!Array.isArray(d) || d.length < 9) return;

    const seq = Number(msg.q) || 0;
    if (seq > 0 && seq <= r.lastSeq && r.lastSeq - seq < 2000) {
      return;
    }
    if (seq > 0) r.lastSeq = seq;

    r.lastSeenAt = Date.now();
    r.lastPacketMs = performance.now();
    r.tx = d[0];
    r.ty = d[1];
    r.tz = d[2];
    r.tyaw = d[3];
    r.tvx = d[4];
    r.tvz = d[5];
    r.tspeed = d[6];
    r.tsteer = d[7];

    const flags = d[8] | 0;
    r.inVehicle = (flags & 1) !== 0;
    r.aiming = (flags & 2) !== 0;
    r.braking = (flags & 4) !== 0;
    r.vehicleNitro = (flags & 8) !== 0;
    r.leaningOut = (flags & 16) !== 0;
    const seatFromFlags = (flags >> 5) & 3;
    if (r.ridingHostId && seatFromFlags > 0) r.seatIdx = seatFromFlags;
  }

  private upsertRemoteFromPacket(p: Record<string, unknown>): void {
    const id = String(p.id || '');
    if (!id || id === this.selfId) return;
    const st = (p.state as LocalPlayerNetSnapshot | null) || null;
    let entity = this.remotes.get(id);
    if (!entity) {
      const protag: ProtagonistId = st?.protagonist || 'mateo';
      const charRig = createCharacterMesh(protag);
      const { sprite, canvas, tex } = this.createNametagSprite();
      this.rootGroup.add(charRig.root);
      this.rootGroup.add(sprite);

      entity = {
        id,
        name: String(p.name || 'Игрок'),
        color: String(p.color || '#05d9e8'),
        kills: Number(p.kills) || 0,
        isHost: !!p.isHost,
        protagonist: protag,
        outfit: st?.outfit || 'default',
        weapon: st?.weapon || 'fists',
        aiming: !!st?.aiming,
        hp: st?.hp ?? 100,
        maxHp: st?.maxHp ?? 100,
        district: st?.district || 'Санта-Вера',
        x: st?.x ?? -58,
        y: st?.y ?? 0,
        z: st?.z ?? 84,
        yaw: st?.yaw ?? 0,
        speed: st?.speed ?? 0,
        steer: st?.steer ?? 0,
        tx: st?.x ?? -58,
        ty: st?.y ?? 0,
        tz: st?.z ?? 84,
        tvx: st?.vx ?? 0,
        tvz: st?.vz ?? 0,
        tyaw: st?.yaw ?? 0,
        tspeed: st?.speed ?? 0,
        tsteer: st?.steer ?? 0,
        braking: !!st?.braking,
        lastSeq: 0,
        lastPacketMs: performance.now(),
        inVehicle: !!st?.inVehicle,
        vehicleType: st?.vehicleType,
        vehicleColor: st?.vehicleColor,
        vehicleIsTaxi: st?.vehicleIsTaxi,
        vehicleNitro: st?.vehicleNitro,
        ridingHostId: st?.ridingHostId,
        seatIdx: st?.seatIdx || 0,
        leaningOut: !!st?.leaningOut,
        vehKey: '',
        vehicleRig: null,
        charRig,
        nametagSprite: sprite,
        nametagCanvas: canvas,
        nametagTex: tex,
        lastTagKey: '',
        wheelSpin: 0,
        lastSeenAt: Date.now(),
      };
      this.remotes.set(id, entity);
      this.redrawNametag(entity);
    }
    if (st) this.applyRemoteState(id, st);
  }

  private applyRemoteState(id: string, st: LocalPlayerNetSnapshot): void {
    const r = this.remotes.get(id);
    if (!r) return;
    const nowPerf = performance.now();
    const dtEst = Math.max(0.025, Math.min(0.4, (nowPerf - r.lastPacketMs) / 1000));

    const hasVel = typeof st.vx === 'number' && typeof st.vz === 'number';
    r.tvx = hasVel ? st.vx : (st.x - r.tx) / dtEst;
    r.tvz = hasVel ? st.vz : (st.z - r.tz) / dtEst;

    const prevRiding = r.ridingHostId;
    r.ridingHostId = st.ridingHostId || undefined;
    r.seatIdx = st.seatIdx || 0;
    r.leaningOut = !!st.leaningOut;

    if (r.ridingHostId === this.selfId && prevRiding !== this.selfId) {
      this.cb.onToast(`🚗 ${r.name} сел к вам пассажиром (место #${r.seatIdx || 1})!`, '#4ade80');
      this.cb.onStateChange();
    } else if (prevRiding === this.selfId && r.ridingHostId !== this.selfId) {
      this.cb.onToast(`🚪 ${r.name} вышел из вашей машины.`, '#94a3b8');
      this.cb.onStateChange();
    }

    r.lastSeenAt = Date.now();
    r.lastPacketMs = nowPerf;
    r.tx = st.x;
    r.ty = st.y;
    r.tz = st.z;
    r.tyaw = st.yaw;
    r.tspeed = st.speed;
    r.tsteer = typeof st.steer === 'number' ? st.steer : 0;
    r.braking = !!st.braking;
    r.hp = st.hp;
    r.maxHp = st.maxHp || 100;
    r.aiming = !!st.aiming;
    r.district = st.district || r.district;

    if (st.protagonist && st.protagonist !== r.protagonist) {
      this.rootGroup.remove(r.charRig.root);
      r.protagonist = st.protagonist;
      r.charRig = createCharacterMesh(st.protagonist);
      this.rootGroup.add(r.charRig.root);
      r.outfit = 'default';
    }

    if (st.outfit && st.outfit !== r.outfit) {
      r.outfit = st.outfit;
      const o = OUTFIT_STYLES[st.outfit];
      if (o) {
        if (st.outfit === 'default') r.charRig.resetOutfit();
        else r.charRig.applyOutfit(o.jacket, o.shirt, o.pants);
      }
    }

    if (st.weapon && st.weapon !== r.weapon) {
      r.weapon = st.weapon;
      r.charRig.setWeapon(st.weapon);
    }

    // Sync remote vehicle mesh cleanly when player enters/switches vehicle
    r.inVehicle = !!st.inVehicle;
    r.vehicleType = st.vehicleType;
    r.vehicleColor = st.vehicleColor;
    r.vehicleIsTaxi = st.vehicleIsTaxi;
    r.vehicleNitro = st.vehicleNitro;

    if (r.inVehicle && r.vehicleType) {
      const nextKey = `${r.vehicleType}|${r.vehicleColor ?? 0}|${r.vehicleIsTaxi ? 1 : 0}`;
      if (nextKey !== r.vehKey) {
        if (r.vehicleRig) {
          this.rootGroup.remove(r.vehicleRig.root);
          r.vehicleRig = null;
        }
        r.vehKey = nextKey;
        r.vehicleRig = createVehicleMesh(r.vehicleType, r.vehicleColor, !!r.vehicleIsTaxi);
        r.vehicleRig.root.position.set(r.x, r.y, r.z);
        r.vehicleRig.root.rotation.y = r.yaw;
        this.rootGroup.add(r.vehicleRig.root);
      }
    }

    this.redrawNametag(r);
  }

  private createNametagSprite(): { sprite: THREE.Sprite; canvas: HTMLCanvasElement; tex: THREE.CanvasTexture } {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 64;
    const tex = new THREE.CanvasTexture(canvas);
    tex.minFilter = THREE.LinearFilter;
    const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false });
    const sprite = new THREE.Sprite(mat);
    sprite.scale.set(3.2, 0.8, 1);
    return { sprite, canvas, tex };
  }

  private redrawNametag(r: RemotePlayerEntity): void {
    const hpPct = Math.max(0, Math.min(100, Math.round((r.hp / Math.max(1, r.maxHp)) * 100)));
    const key = `${r.name}|${hpPct}|${r.isHost ? 1 : 0}|${r.inVehicle ? 1 : 0}`;
    if (key === r.lastTagKey) return;
    r.lastTagKey = key;

    const ctx = r.nametagCanvas.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, 256, 64);

    // Pill backdrop
    ctx.fillStyle = 'rgba(10, 15, 30, 0.82)';
    ctx.beginPath();
    ctx.roundRect?.(16, 6, 224, 52, 14);
    ctx.fill();
    ctx.strokeStyle = r.color;
    ctx.lineWidth = 2.5;
    ctx.stroke();

    // Name text
    ctx.font = 'bold 20px Inter, system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#f8fafc';
    const prefix = r.isHost ? '👑 ' : r.inVehicle ? '🚗 ' : '';
    ctx.fillText(`${prefix}${r.name}`, 128, 25);

    // HP bar
    ctx.fillStyle = 'rgba(255,255,255,0.16)';
    ctx.fillRect(38, 44, 180, 7);
    ctx.fillStyle = hpPct > 50 ? '#4ade80' : hpPct > 25 ? '#fbbf24' : '#ef4444';
    ctx.fillRect(38, 44, Math.round(180 * (hpPct / 100)), 7);

    r.nametagTex.needsUpdate = true;
  }

  private removeRemoteEntity(id: string): void {
    const r = this.remotes.get(id);
    if (!r) return;
    this.rootGroup.remove(r.charRig.root);
    if (r.vehicleRig) this.rootGroup.remove(r.vehicleRig.root);
    this.rootGroup.remove(r.nametagSprite);
    r.nametagTex.dispose();
    (r.nametagSprite.material as THREE.Material).dispose();
    this.remotes.delete(id);
  }

  private clearAllRemotes(): void {
    for (const id of Array.from(this.remotes.keys())) {
      this.removeRemoteEntity(id);
    }
  }

  // ==========================================
  // SYNCED WORLD ENTITIES MIRROR (POLICE, SWAT, ENEMIES, BOSSES, TRAFFIC!)
  // ==========================================

  private applyWorldEntitySnapshot(msg: Record<string, unknown>): void {
    const nowMs = Date.now();
    const nowPerf = performance.now();

    if (typeof msg.w === 'number') {
      this.cb.onHostWantedSync(msg.w);
    }

    const seenActors = new Set<number>();
    const rawActors = Array.isArray(msg.a) ? (msg.a as number[][]) : [];
    for (const row of rawActors) {
      if (!Array.isArray(row) || row.length < 11) continue;
      const id = row[0] | 0;
      const roleCode = row[1] | 0;
      const role: SyncedWorldActor['role'] =
        roleCode === 4 ? 'boss' : roleCode === 3 ? 'syndicate' : roleCode === 1 || roleCode === 2 ? 'police' : 'civilian';
      const isSwat = roleCode === 2;
      const x = row[2];
      const z = row[3];
      const yaw = row[4];
      const vx = row[5];
      const vz = row[6];
      const hp = row[7];
      const maxHp = row[8] || 100;
      const fl = row[9] | 0;
      const alive = (fl & 1) !== 0;
      const aiming = (fl & 2) !== 0;
      const weapon = decodeWeapon(row[10] | 0);

      seenActors.add(id);
      let ent = this.syncedActors.get(id);
      if (!ent) {
        const appearance = isSwat ? 'swat' : role;
        const rig = createCharacterMesh(appearance, id);
        rig.setWeapon(weapon);
        const gy = this.cb.getGroundHeight ? this.cb.getGroundHeight(x, z) : 0;
        rig.root.position.set(x, gy, z);
        rig.root.rotation.y = yaw;
        this.worldSyncGroup.add(rig.root);

        ent = {
          id,
          role,
          isSwat,
          x,
          z,
          yaw,
          tx: x,
          tz: z,
          tvx: vx,
          tvz: vz,
          tyaw: yaw,
          hp,
          maxHp,
          alive,
          aiming,
          weapon,
          rig,
          lastPacketMs: nowPerf,
          lastSeenMs: nowMs,
        };
        this.syncedActors.set(id, ent);
      } else {
        ent.tx = x;
        ent.tz = z;
        ent.tvx = vx;
        ent.tvz = vz;
        ent.tyaw = yaw;
        ent.hp = hp;
        ent.maxHp = maxHp;
        ent.alive = alive;
        ent.aiming = aiming;
        if (ent.weapon !== weapon) {
          ent.weapon = weapon;
          ent.rig.setWeapon(weapon);
        }
        ent.lastPacketMs = nowPerf;
        ent.lastSeenMs = nowMs;
      }
    }

    // Remove actors that died or left host's sync radius
    for (const [id, ent] of this.syncedActors.entries()) {
      if (!seenActors.has(id) && nowMs - ent.lastSeenMs > 420) {
        this.removeSyncedActor(id);
      }
    }

    const seenVehs = new Set<number>();
    const rawVehs = Array.isArray(msg.v) ? (msg.v as number[][]) : [];
    for (const row of rawVehs) {
      if (!Array.isArray(row) || row.length < 13) continue;
      const id = row[0] | 0;
      const type = decodeVehType(row[1] | 0);
      const x = row[2];
      const y = row[3];
      const z = row[4];
      const yaw = row[5];
      const vx = row[6];
      const vz = row[7];
      const speed = row[8];
      const colorHex = row[9] | 0;
      const hp = row[10];
      const maxHp = row[11] || 100;
      const fl = row[12] | 0;
      const siren = (fl & 1) !== 0;
      const destroyed = (fl & 2) !== 0;
      const isTaxi = (fl & 4) !== 0;
      const isPolice = (fl & 8) !== 0;
      const isMission = (fl & 16) !== 0;
      const hasNpcDriver = (fl & 32) !== 0;

      seenVehs.add(id);
      let ent = this.syncedVehicles.get(id);
      if (!ent) {
        const rig = createVehicleMesh(type, colorHex, isTaxi, id);
        if (rig.motoRider) rig.motoRider.root.visible = hasNpcDriver && !destroyed;
        rig.root.position.set(x, y, z);
        rig.root.rotation.y = yaw;
        this.worldSyncGroup.add(rig.root);

        ent = {
          id,
          type,
          colorHex,
          isTaxi,
          isPolice,
          isMission,
          hasNpcDriver,
          siren,
          destroyed,
          hp,
          maxHp,
          x,
          y,
          z,
          yaw,
          speed,
          tx: x,
          ty: y,
          tz: z,
          tvx: vx,
          tvz: vz,
          tyaw: yaw,
          tspeed: speed,
          wheelSpin: 0,
          rig,
          lastPacketMs: nowPerf,
          lastSeenMs: nowMs,
        };
        this.syncedVehicles.set(id, ent);
      } else {
        ent.tx = x;
        ent.ty = y;
        ent.tz = z;
        ent.tvx = vx;
        ent.tvz = vz;
        ent.tyaw = yaw;
        ent.tspeed = speed;
        ent.hp = hp;
        ent.maxHp = maxHp;
        ent.siren = siren;
        ent.destroyed = destroyed;
        ent.isPolice = isPolice;
        ent.isMission = isMission;
        ent.hasNpcDriver = hasNpcDriver;
        ent.lastPacketMs = nowPerf;
        ent.lastSeenMs = nowMs;
      }
    }

    for (const [id, ent] of this.syncedVehicles.entries()) {
      if (!seenVehs.has(id) && nowMs - ent.lastSeenMs > 450) {
        this.removeSyncedVehicle(id);
      }
    }
  }

  private updateSyncedWorldEntities(dt: number, elapsed: number, nowPerf: number): void {
    const posAlpha = 1 - Math.exp(-15 * dt);
    const rotAlpha = 1 - Math.exp(-16 * dt);
    const sirenRed = Math.floor(elapsed * 8) % 2 === 0;

    for (const a of this.syncedActors.values()) {
      a.rig.root.visible = a.alive;
      if (!a.alive) continue;
      const age = Math.min(0.28, Math.max(0, (nowPerf - a.lastPacketMs) / 1000));
      const px = a.tx + a.tvx * age;
      const pz = a.tz + a.tvz * age;
      if (Math.hypot(px - a.x, pz - a.z) > 28) {
        a.x = px;
        a.z = pz;
        a.yaw = a.tyaw;
      } else {
        a.x += (px - a.x) * posAlpha;
        a.z += (pz - a.z) * posAlpha;
        a.yaw = lerpAngle(a.yaw, a.tyaw, rotAlpha);
      }
      const gy = this.cb.getGroundHeight ? this.cb.getGroundHeight(a.x, a.z) : 0;
      a.rig.root.position.set(a.x, gy, a.z);
      a.rig.root.rotation.y = a.yaw;
      a.rig.animate(dt, Math.hypot(a.tvx, a.tvz), a.aiming, 0, undefined, 0, 0, 0);
    }

    for (const v of this.syncedVehicles.values()) {
      const age = Math.min(0.28, Math.max(0, (nowPerf - v.lastPacketMs) / 1000));
      const px = v.tx + v.tvx * age;
      const pz = v.tz + v.tvz * age;
      if (Math.hypot(px - v.x, pz - v.z) > 35) {
        v.x = px;
        v.y = v.ty;
        v.z = pz;
        v.yaw = v.tyaw;
      } else {
        v.x += (px - v.x) * posAlpha;
        v.y += (v.ty - v.y) * posAlpha;
        v.z += (pz - v.z) * posAlpha;
        v.yaw = lerpAngle(v.yaw, v.tyaw, rotAlpha);
      }
      v.speed += (v.tspeed - v.speed) * posAlpha;
      v.rig.root.position.set(v.x, v.y, v.z);
      v.rig.root.rotation.y = v.yaw;
      v.wheelSpin += v.speed * dt * 2.2;
      for (const wh of v.rig.wheels) {
        wh.rotation.x = v.wheelSpin;
      }
      if (v.rig.motoRider) {
        const showRider = v.hasNpcDriver && !v.destroyed;
        v.rig.motoRider.root.visible = showRider;
        if (showRider) {
          v.rig.motoRider.animate(dt, 0, false, 0, 'bike_ride', 0);
        }
      }
      // Police flashing red/blue lightbar!
      if (v.rig.redLightMesh && v.rig.blueLightMesh) {
        const rMat = v.rig.redLightMesh.material as THREE.MeshStandardMaterial;
        const bMat = v.rig.blueLightMesh.material as THREE.MeshStandardMaterial;
        rMat.emissiveIntensity = v.siren ? (sirenRed ? 4.2 : 0.25) : 0.25;
        bMat.emissiveIntensity = v.siren ? (sirenRed ? 0.25 : 4.2) : 0.25;
      }
    }
  }

  private removeSyncedActor(id: number): void {
    const ent = this.syncedActors.get(id);
    if (!ent) return;
    this.worldSyncGroup.remove(ent.rig.root);
    this.syncedActors.delete(id);
  }

  private removeSyncedVehicle(id: number): void {
    const ent = this.syncedVehicles.get(id);
    if (!ent) return;
    this.worldSyncGroup.remove(ent.rig.root);
    this.syncedVehicles.delete(id);
  }

  private clearSyncedWorld(): void {
    for (const id of Array.from(this.syncedActors.keys())) {
      this.removeSyncedActor(id);
    }
    for (const id of Array.from(this.syncedVehicles.keys())) {
      this.removeSyncedVehicle(id);
    }
  }

  private pushSystemChat(text: string): void {
    this.cb.onChat({
      id: `sys_${this.chatSeq++}`,
      sender: 'СЕРВЕР',
      text,
      color: '#38bdf8',
      time: nowTimeStr(),
      system: true,
    });
  }
}
