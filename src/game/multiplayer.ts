import * as THREE from 'three';
import { OUTFIT_STYLES } from './constants';
import { MqttWsClient } from './mqtt-ws';
import { P2PRtcMesh, RtcSignalPayload } from './p2p-rtc';
import { CharacterRig, createCharacterMesh, createVehicleMesh, VehicleRig } from './models';
import {
  MpChatMessage,
  MpHudSnapshot,
  MpRemotePlayerInfo,
  MpTransportMode,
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
  district: string;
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
  onStateChange: () => void;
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

  // Vehicle sync
  inVehicle: boolean;
  vehicleType?: VehicleType;
  vehicleColor?: number;
  vehicleIsTaxi?: boolean;
  vehicleNitro?: boolean;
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

  private ws: WebSocket | null = null;
  private bc: BroadcastChannel | null = null;
  private mqtt: MqttWsClient | null = null;
  private rtc: P2PRtcMesh | null = null;
  private cloudTopic = '';
  private selfJoinedAt = 0;
  private peerJoinedAt = new Map<string, number>();
  private remotes = new Map<string, RemotePlayerEntity>();

  private connected = false;
  private connecting = false;
  private mode: MpTransportMode = 'quick_cloud';
  private roomCode = 'SANTA-VERA';
  private playerName = `Агент-${Math.floor(100 + Math.random() * 899)}`;
  private customUrl = '';
  private selfId = '';
  private selfColor = '#05d9e8';
  private isHost = false;
  private pvpEnabled = true;
  private pingMs = 0;
  private statusText = 'Не подключено';

  private outSeq = 1;
  private sendAccum = 0;
  private cloudFallbackAccum = 0;
  private metaSyncAccum = 0;
  private lastMetaKey = '';
  private lastSentX = 99999;
  private lastSentZ = 99999;
  private lastSentYaw = 99999;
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
        district: r.district,
        kills: r.kills,
        isHost: r.isHost,
      });
    }
    return out;
  }

  public getHudSnapshot(): MpHudSnapshot {
    const p2pCount = this.rtc ? this.rtc.getDirectPeerCount() : 0;
    const directPing = this.rtc ? this.rtc.getAverageDirectPing() : null;
    const effectivePing = directPing !== null ? directPing : this.pingMs;

    let transportLabel = '🌐 Сервер';
    if (this.mode === 'local_tabs') transportLabel = '🖥 Вкладки';
    else if (this.mode === 'quick_cloud') transportLabel = p2pCount > 0 ? '⚡ P2P' : '☁️ Облако';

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
      transportLabel,
      players: this.getRemotePlayersList(),
      statusText: this.statusText,
      customUrl: this.customUrl,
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

  private connectQuickCloud(initialState: LocalPlayerNetSnapshot): void {
    const palette = ['#05d9e8', '#ff2a6d', '#4ade80', '#fbbf24', '#c084fc', '#38bdf8', '#fb923c', '#f472b6'];
    this.selfId = `cld_${Math.random().toString(36).slice(2, 9)}`;
    this.selfColor = palette[Math.floor(Math.random() * palette.length)];
    this.selfJoinedAt = Date.now();
    this.peerJoinedAt.clear();
    this.lastMetaKey = '';
    this.outSeq = 1;
    this.cloudTopic = `vera-noir-gta7/v1/r/${this.roomCode}`;
    this.connecting = true;
    this.connected = false;
    this.isHost = true;
    this.pingMs = 0;
    this.statusText = `Поиск самого быстрого сервера • ${this.roomCode}...`;
    this.cb.onStateChange();

    // Direct Computer-to-Computer WebRTC UDP Mesh!
    // Automatically upgrades every cloud peer to 30 Hz direct UDP (1-35ms real ping!)
    const rtc = new P2PRtcMesh(this.selfId, {
      sendSignal: (targetId, signal) => {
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
      },
      onPeerMessage: (peerId, payload) => {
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
        if (!msg.senderId) msg.senderId = peerId;
        this.handleLocalTabMessage(msg);
      },
      onStatusChange: () => {
        if (this.rtc !== rtc) return;
        this.cb.onStateChange();
      },
    });
    this.rtc = rtc;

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
        this.pingMs = Math.max(5, Math.round(connectMs * 0.5));
        this.statusText = `⚡ Облако + P2P • Комната ${this.roomCode}`;
        client.subscribe(this.cloudTopic);

        // Announce presence & measure real RTT ping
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

        this.pushSystemChat(
          `⚡ Комната «${this.roomCode}» готова! При подключении друга автоматически включится прямой P2P UDP-канал с минимальным пингом.`
        );
        this.cb.onToast(`⚡ Быстрый онлайн: комната «${this.roomCode}» активна!`, '#05d9e8');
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
          this.rtc?.ensurePeer(sid);
          this.applyCompactKinematics(sid, msg);
          return;
        }

        if (msg.type === 'cloud_ping' && msg.senderId === this.selfId) {
          const rtt = Math.max(1, Math.round(performance.now() - Number(msg.ts || 0)));
          // Smooth EMA filter prevents one random broker hiccup from spiking UI ping
          this.pingMs = this.pingMs > 0 ? Math.round(this.pingMs * 0.65 + rtt * 0.35) : rtt;
          if (!this.rtc || this.rtc.getDirectPeerCount() === 0) {
            this.cb.onStateChange();
          }
          return;
        }

        if (msg.senderId === this.selfId) return;

        // WebRTC SDP/ICE signaling packet targeted at us
        if (msg.type === 'rtc_sig') {
          if (msg.targetId === this.selfId && msg.signal) {
            this.rtc?.handleSignal(String(msg.senderId || ''), msg.signal as RtcSignalPayload);
          }
          return;
        }

        this.handleLocalTabMessage(msg);
      },
      onDisconnect: (reason) => {
        if (this.mqtt !== client) return;
        const wasConnected = this.connected;
        this.mqtt = null;
        if (this.rtc) {
          this.rtc.dispose();
          this.rtc = null;
        }
        this.connected = false;
        this.connecting = false;
        this.isHost = false;
        this.clearAllRemotes();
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

  private recomputePeerHost(): void {
    let hostId = this.selfId;
    let earliest = this.selfJoinedAt || Number.MAX_SAFE_INTEGER;
    for (const [id, ts] of this.peerJoinedAt.entries()) {
      if (!this.remotes.has(id)) continue;
      if (ts < earliest || (ts === earliest && id < hostId)) {
        earliest = ts;
        hostId = id;
      }
    }
    this.isHost = hostId === this.selfId;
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
    const was = this.connected;
    this.connected = false;
    this.connecting = false;
    this.isHost = false;
    this.clearAllRemotes();
    this.statusText = 'Не подключено';
    if (!silent && was) {
      this.cb.onToast('🌐 Вы вышли из онлайн-комнаты', '#94a3b8');
    }
    this.cb.onStateChange();
  }

  private isPeerBusMode(): boolean {
    return this.bc !== null || this.mqtt !== null;
  }

  /** Reliable broadcast: prefers direct WebRTC reliable channel for all covered peers, falls back to cloud/WS/BC */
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
    if (this.mqtt && this.connected && this.cloudTopic) {
      const serialized = JSON.stringify(wrapped);
      const peerIds = Array.from(this.remotes.keys());
      const allDirect =
        payload.type !== 'tab_hello' &&
        payload.type !== 'tab_ack' &&
        this.rtc !== null &&
        this.rtc.sendReliable(serialized, peerIds);
      if (!allDirect) {
        this.mqtt.publish(this.cloudTopic, serialized, false);
      }
    }
  }

  private sendRaw(payload: Record<string, unknown>): void {
    this.sendReliableBroadcast(payload);
  }

  /** Compact ~55-byte kinematic array: [seq, x, y, z, yaw, vx, vz, speed, steer, flags] */
  private buildCompactKinematics(st: LocalPlayerNetSnapshot): string {
    const seq = this.outSeq++;
    const flags =
      (st.inVehicle ? 1 : 0) |
      (st.aiming ? 2 : 0) |
      (st.braking ? 4 : 0) |
      (st.vehicleNitro ? 8 : 0);
    return JSON.stringify({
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
    });
  }

  private sendSlowMetaIfNeeded(st: LocalPlayerNetSnapshot, force = false): void {
    const key = `${st.protagonist}|${st.outfit}|${st.weapon}|${st.hp}|${st.inVehicle ? 1 : 0}|${st.vehicleType ?? ''}|${st.vehicleColor ?? 0}|${st.vehicleIsTaxi ? 1 : 0}|${st.district}`;
    if (!force && key === this.lastMetaKey) return;
    this.lastMetaKey = key;
    this.sendReliableBroadcast({ type: 'state', state: st });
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
    this.sendRaw({
      type: 'fire',
      from: [Number(from.x.toFixed(2)), Number(from.y.toFixed(2)), Number(from.z.toFixed(2))],
      to: [Number(to.x.toFixed(2)), Number(to.y.toFixed(2)), Number(to.z.toFixed(2))],
      weapon,
    });
  }

  public sendHorn(x: number, z: number, isShowCar: boolean): void {
    if (!this.connected) return;
    this.sendRaw({ type: 'horn', x: Math.round(x), z: Math.round(z), isShowCar });
  }

  public sendExplosion(x: number, y: number, z: number, scale = 1): void {
    if (!this.connected) return;
    this.sendRaw({ type: 'explosion', x, y, z, scale });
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

  /** Raycasts against remote players for live PvP gunfire hits! */
  public raycastRemotePlayers(
    origin: THREE.Vector3,
    dir: THREE.Vector3,
    maxDist: number
  ): { id: string; name: string; dist: number; hitPoint: THREE.Vector3 } | null {
    if (!this.connected || !this.pvpEnabled) return null;
    let best: { id: string; name: string; dist: number; hitPoint: THREE.Vector3 } | null = null;
    const toTarget = new THREE.Vector3();

    for (const r of this.remotes.values()) {
      const radius = r.inVehicle ? 2.1 : 0.75;
      const centerY = r.y + (r.inVehicle ? 0.95 : 1.05);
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
    weather: WeatherType
  ): void {
    this.lastLocalState = localState;

    if (this.connected) {
      const moved =
        Math.abs(localState.x - this.lastSentX) > 0.025 ||
        Math.abs(localState.z - this.lastSentZ) > 0.025 ||
        Math.abs(localState.yaw - this.lastSentYaw) > 0.012 ||
        Math.abs(localState.speed) > 0.08;

      if (this.mqtt) {
        // Hybrid Quick Cloud + Direct WebRTC UDP Mesh!
        const peerIds = Array.from(this.remotes.keys());
        const hasPeers = peerIds.length > 0;
        const p2pDirectCount = this.rtc ? this.rtc.getDirectPeerCount() : 0;

        // 1. Metadata sync ONLY when outfit/weapon/vehicle/hp changes or every 2.8s keepalive
        this.metaSyncAccum += dt;
        const forceMeta = this.metaSyncAccum >= 2.8;
        if (forceMeta) this.metaSyncAccum = 0;
        this.sendSlowMetaIfNeeded(localState, forceMeta);

        // 2. Fast compact ~55-byte kinematic updates:
        //    - 30 Hz directly over UDP WebRTC to P2P peers!
        //    - 10 Hz over cloud relay ONLY if some peer isn't on direct P2P yet (and throttled when idle!)
        this.sendAccum += dt;
        this.cloudFallbackAccum += dt;
        this.idleHeartbeatAccum += dt;

        const fastTickDue = moved ? this.sendAccum >= 0.033 : this.idleHeartbeatAccum >= 0.65;
        if (fastTickDue && hasPeers) {
          this.sendAccum = 0;
          if (!moved) this.idleHeartbeatAccum = 0;
          this.lastSentX = localState.x;
          this.lastSentZ = localState.z;
          this.lastSentYaw = localState.yaw;

          const compactPayload = this.buildCompactKinematics(localState);
          const allDirect = this.rtc !== null && this.rtc.sendFast(compactPayload, peerIds);

          // Only touch cloud broker if not every peer is on direct P2P yet (at max 10 Hz + anti-bufferbloat!)
          if (!allDirect && this.cloudTopic && (this.cloudFallbackAccum >= 0.095 || !moved)) {
            this.cloudFallbackAccum = 0;
            this.mqtt.publish(this.cloudTopic, compactPayload, true);
          }
        }

        // Cloud ping ONLY when not on direct P2P (direct P2P pings directly over UDP every 2s!)
        if (p2pDirectCount === 0 && this.cloudTopic) {
          this.pingAccum += dt;
          if (this.pingAccum >= 4.5) {
            this.pingAccum = 0;
            this.mqtt.publish(
              this.cloudTopic,
              JSON.stringify({ type: 'cloud_ping', senderId: this.selfId, ts: performance.now() }),
              true
            );
          }
        }
      } else {
        // Dedicated WebSocket server / Local BroadcastChannel: 25 Hz crisp sync!
        this.sendAccum += dt;
        this.idleHeartbeatAccum += dt;
        const wsDue = moved ? this.sendAccum >= 0.04 : this.idleHeartbeatAccum >= 0.5;
        if (wsDue) {
          this.sendAccum = 0;
          if (!moved) this.idleHeartbeatAccum = 0;
          this.lastSentX = localState.x;
          this.lastSentZ = localState.z;
          this.lastSentYaw = localState.yaw;
          this.sendRaw({ type: 'state', state: localState });
        }

        if (this.ws && this.ws.readyState === WebSocket.OPEN) {
          this.pingAccum += dt;
          if (this.pingAccum >= 3.0) {
            this.pingAccum = 0;
            this.sendRaw({ type: 'ping', ts: performance.now() });
          }
        }
      }

      // Host syncs world clock & weather every 4s
      if (this.isHost) {
        this.worldSyncAccum += dt;
        if (this.worldSyncAccum >= 4.0) {
          this.worldSyncAccum = 0;
          this.sendRaw({ type: 'world_sync', timeOfDay, weather });
        }
      }

      // Peer presence pruning (drop tabs/cloud peers closed without unload event)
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

    // AAA Dead-Reckoning + Velocity-Extrapolated 60/120 FPS Interpolation!
    const nowPerf = performance.now();
    const rotAlpha = 1 - Math.exp(-18 * dt);
    const spdAlpha = 1 - Math.exp(-14 * dt);

    for (const r of this.remotes.values()) {
      // Project authoritative target forward by velocity (clamped to 280ms so packet drops never overshoot!)
      const ageSec = Math.min(0.28, Math.max(0, (nowPerf - r.lastPacketMs) / 1000));
      const predX = r.tx + r.tvx * ageSec;
      const predZ = r.tz + r.tvz * ageSec;

      const distErr = Math.hypot(predX - r.x, predZ - r.z);
      if (distErr > 38) {
        // Teleported — snap immediately
        r.x = predX;
        r.y = r.ty;
        r.z = predZ;
        r.yaw = r.tyaw;
      } else {
        // Adaptive convergence: silky smooth when close, brisk catch-up on large latency delta
        const rate = distErr > 4.5 ? 24 : 17;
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
        r.charRig.root.visible = false;
        r.vehicleRig.root.visible = true;
        r.vehicleRig.root.position.set(r.x, r.y, r.z);
        r.vehicleRig.root.rotation.y = r.yaw;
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
        r.charRig.root.position.set(r.x, r.y, r.z);
        r.charRig.root.rotation.y = r.yaw;
        r.charRig.animate(dt, Math.abs(r.speed), r.aiming, 0, undefined, 0, 0, 0);
        r.nametagSprite.position.set(r.x, r.y + 2.48 + Math.sin(elapsed * 2) * 0.03, r.z);
      }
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
        isHost: false,
        state: msg.state,
      });
      this.recomputePeerHost();
      this.rtc?.ensurePeer(senderId);
      // Reply with our own presence so both players immediately see each other
      this.sendReliableBroadcast({
        type: 'tab_ack',
        name: this.playerName,
        color: this.selfColor,
        joinedAt: this.selfJoinedAt,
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
        isHost: false,
        state: msg.state,
      });
      this.recomputePeerHost();
      this.rtc?.ensurePeer(senderId);
      if (!existed) {
        this.pushSystemChat(`🟢 ${senderName} уже в комнате!`);
        this.cb.onStateChange();
      }
      return;
    }
    if (t === 'tab_bye') {
      this.removeRemoteEntity(senderId);
      this.rtc?.removePeer(senderId);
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
        this.rtc?.ensurePeer(senderId);
        this.cb.onStateChange();
      } else {
        this.rtc?.ensurePeer(senderId);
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
    }
  }

  /** Applies compact ~55-byte kinematic UDP/cloud frame with sequence-number ordering & velocity! */
  private applyCompactKinematics(id: string, msg: Record<string, unknown>): void {
    const r = this.remotes.get(id);
    if (!r) return;
    const d = msg.d as number[];
    if (!Array.isArray(d) || d.length < 9) return;

    const seq = Number(msg.q) || 0;
    // Reject out-of-order stale UDP packets (allow wraparound or reconnect reset if gap > 2000)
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

    // Estimate velocity automatically if caller sent a legacy snapshot without vx/vz
    const hasVel = typeof st.vx === 'number' && typeof st.vz === 'number';
    r.tvx = hasVel ? st.vx : (st.x - r.tx) / dtEst;
    r.tvz = hasVel ? st.vz : (st.z - r.tz) / dtEst;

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
