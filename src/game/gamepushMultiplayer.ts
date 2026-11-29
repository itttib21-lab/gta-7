import {
  GamePushChannelInfo,
  GamePushMultiplayerMessage,
  GamePushSDK,
  gamepushSdk,
} from './gamepushSdk';

export const GP_MP_CHANNEL_TEMPLATE = 'vera_room';
export const GP_MP_ROOM_TAG_PREFIX = 'room_';
export const GP_MP_MAX_ROOM_PLAYERS = 16;

export interface GamePushMpEvents {
  onStatus: (status: string) => void;
  onConnect: (info: {
    channelId: number;
    channelName: string;
    dedicatedChannel: boolean;
    isHost: boolean;
    playerId: string;
    playerName: string | null;
    connectMs: number;
  }) => void;
  onMessage: (eventName: string, senderGpId: string, data: unknown) => void;
  onHostChange: (isHost: boolean, reason: string) => void;
  onDisconnect: (reason: string) => void;
}

function normalizeChannelList(
  res: { items?: GamePushChannelInfo[] } | GamePushChannelInfo[] | null | undefined
): GamePushChannelInfo[] {
  if (!res) return [];
  if (Array.isArray(res)) return res;
  if (Array.isArray(res.items)) return res.items;
  return [];
}

function hasFreeCapacity(ch: GamePushChannelInfo): boolean {
  if (!ch || typeof ch.id !== 'number') return false;
  if (ch.isJoined) return true;
  if (typeof ch.capacity === 'number' && ch.capacity > 0 && typeof ch.membersCount === 'number') {
    return ch.membersCount < ch.capacity;
  }
  return true;
}

function isAlreadyJoinedError(err: unknown): boolean {
  const msg = String(err instanceof Error ? err.message : err ?? '').toLowerCase();
  return msg.includes('already') || msg.includes('member') || msg.includes('joined');
}

function roomCodeToTagSlug(roomCode: string): string {
  return roomCode
    .toLowerCase()
    .replace(/[^a-z0-9_-]/g, '')
    .slice(0, 24) || 'santa-vera';
}

/**
 * Official GamePush Realtime Multiplayer Transport (`gp.channels` + `gp.multiplayer`).
 *
 * Room resolution order:
 * 1. If `roomCode` is a numeric GamePush Channel ID (e.g. "123") -> join & connect directly to that channel.
 * 2. Search existing public channel by tags `['vera_room', 'room_<slug>']` or exact name match -> join & connect.
 * 3. Create a new room channel via template `'vera_room'` (`gp.channels.createChannel`) -> join & connect.
 * 4. Fallback if no template exists yet in GamePush dashboard -> join first available public project channel
 *    and multiplex rooms cleanly by `roomCode` tag inside messages.
 */
export class GamePushMultiplayerTransport {
  private readonly roomCode: string;
  private readonly events: GamePushMpEvents;

  private gp: GamePushSDK | null = null;
  private channelId: number | null = null;
  private dedicatedChannel = true;
  private connected = false;
  private disposed = false;

  private boundOnMessage: ((msg: GamePushMultiplayerMessage) => void) | null = null;
  private boundHandlers: Array<{ event: string; fn: (...args: unknown[]) => void }> = [];

  constructor(roomCode: string, events: GamePushMpEvents) {
    this.roomCode = roomCode;
    this.events = events;
  }

  public isConnected(): boolean {
    return this.connected && !this.disposed;
  }

  public getChannelId(): number | null {
    return this.channelId;
  }

  public isDedicatedChannel(): boolean {
    return this.dedicatedChannel;
  }

  public isSdkHost(): boolean {
    return Boolean(this.gp?.multiplayer?.isHost);
  }

  public getPingMs(): number | null {
    const stats = this.gp?.multiplayer?.networkStats;
    const raw = stats?.ping ?? stats?.rtt ?? stats?.latency;
    if (typeof raw === 'number' && Number.isFinite(raw) && raw > 0) {
      return Math.round(raw);
    }
    return null;
  }

  public async connect(): Promise<void> {
    const startMs = performance.now();
    this.events.onStatus('🎮 Подключение к GamePush SDK...');

    const gp = await gamepushSdk.ensureSdkReady(4500);
    if (this.disposed) return;

    if (!gp) {
      this.events.onDisconnect(
        'GamePush SDK не загружен (откройте игру на платформе или используйте «⚡ Облако + P2P»)'
      );
      return;
    }

    if (!gp.multiplayer?.connect || !gp.channels) {
      this.events.onDisconnect(
        'Модуль GamePush Multiplayer недоступен в текущей сборке SDK — проверьте включение «Мультиплеер» в панели GamePush'
      );
      return;
    }

    this.gp = gp;

    try {
      this.events.onStatus(`🎮 Поиск комнаты «${this.roomCode}» в GamePush...`);
      const resolved = await this.resolveOrCreateChannel(gp);
      if (this.disposed) return;

      this.channelId = resolved.channel.id;
      this.dedicatedChannel = resolved.dedicated;

      // Ensure membership in the GamePush channel before calling gp.multiplayer.connect
      if (!resolved.channel.isJoined && gp.channels.join) {
        this.events.onStatus(`🎮 Вход в канал GamePush #${resolved.channel.id}...`);
        try {
          await gp.channels.join({ channelId: resolved.channel.id });
        } catch (joinErr) {
          if (!isAlreadyJoinedError(joinErr)) {
            throw joinErr;
          }
        }
      }
      if (this.disposed) return;

      // Attach listeners before connect() so we never miss becameHost / initial events
      this.attachSdkListeners(gp);

      // 'smooth' (20Hz) pairs seamlessly with our 60/120 FPS dead-reckoning interpolator
      try {
        gp.multiplayer.setMode?.('smooth');
      } catch {
        // optional in some SDK builds
      }

      this.events.onStatus(`🎮 Подключение к мультиплееру (канал #${resolved.channel.id})...`);
      await gp.multiplayer.connect({ channelId: resolved.channel.id });
      if (this.disposed) {
        this.cleanupSdkSession();
        return;
      }

      this.connected = true;
      const gpPlayerId = gp.player?.id != null ? `gp_${gp.player.id}` : `gp_${Math.random().toString(36).slice(2, 9)}`;
      const gpPlayerName = gamepushSdk.getPlayerName();
      const connectMs = Math.max(8, Math.round(performance.now() - startMs));

      this.events.onConnect({
        channelId: resolved.channel.id,
        channelName: resolved.channel.name || this.roomCode,
        dedicatedChannel: resolved.dedicated,
        isHost: Boolean(gp.multiplayer.isHost),
        playerId: gpPlayerId,
        playerName: gpPlayerName,
        connectMs,
      });
    } catch (err) {
      if (this.disposed) return;
      this.detachSdkListeners();
      const rawMsg = err instanceof Error ? err.message : String(err ?? 'Ошибка подключения');
      this.events.onDisconnect(`GamePush Multiplayer: ${rawMsg}`);
    }
  }

  public send(eventName: string, data: unknown, target: 'all' | number | string = 'all'): boolean {
    if (!this.connected || this.disposed || !this.gp?.multiplayer?.sendMessage) return false;
    try {
      this.gp.multiplayer.sendMessage(eventName, data, target);
      return true;
    } catch {
      return false;
    }
  }

  public sendEchoPing(ts: number): boolean {
    if (!this.connected || this.disposed || !this.gp?.multiplayer?.sendMessage) return false;
    const myId = this.gp.player?.id;
    if (myId == null) return false;
    try {
      this.gp.multiplayer.sendMessage('gp_ping', { ts }, { target: myId, echo: true });
      return true;
    } catch {
      return false;
    }
  }

  public disconnect(leaveChannel = true): void {
    if (this.disposed) return;
    this.disposed = true;
    this.connected = false;
    this.detachSdkListeners();
    this.cleanupSdkSession(leaveChannel);
  }

  private cleanupSdkSession(leaveChannel = true): void {
    const gp = this.gp;
    const chId = this.channelId;
    this.gp = null;
    this.channelId = null;
    if (!gp || chId == null) return;

    try {
      void Promise.resolve(gp.multiplayer?.disconnect?.({ channelId: chId })).catch(() => {});
    } catch {
      // ignore
    }
    if (leaveChannel && gp.channels?.leave) {
      try {
        void Promise.resolve(gp.channels.leave({ channelId: chId })).catch(() => {});
      } catch {
        // ignore
      }
    }
  }

  private attachSdkListeners(gp: GamePushSDK): void {
    const mp = gp.multiplayer;
    if (!mp) return;

    this.boundOnMessage = (msg: GamePushMultiplayerMessage) => {
      if (this.disposed || !msg) return;
      const senderGpId = msg.senderId != null ? `gp_${msg.senderId}` : '';
      this.events.onMessage(String(msg.eventName || ''), senderGpId, msg.data);
    };
    mp.onMessage?.(this.boundOnMessage);

    const listen = (event: string, fn: (...args: unknown[]) => void) => {
      if (!mp.on) return;
      mp.on(event, fn);
      this.boundHandlers.push({ event, fn });
    };

    listen('becameHost', () => {
      if (this.disposed) return;
      this.events.onHostChange(true, 'becameHost');
    });

    listen('becamePeer', () => {
      if (this.disposed) return;
      this.events.onHostChange(false, 'becamePeer');
    });

    listen('hostMigrated', () => {
      if (this.disposed) return;
      this.events.onHostChange(Boolean(mp.isHost), 'hostMigrated');
    });

    listen('disconnect', () => {
      if (this.disposed || !this.connected) return;
      this.connected = false;
      this.detachSdkListeners();
      this.events.onDisconnect('Соединение с GamePush Multiplayer прервано');
    });

    listen('error:connect', (err: unknown) => {
      if (this.disposed) return;
      const msg = err instanceof Error ? err.message : String(err ?? 'error:connect');
      this.connected = false;
      this.detachSdkListeners();
      this.events.onDisconnect(`GamePush ошибка входа: ${msg}`);
    });
  }

  private detachSdkListeners(): void {
    const mp = this.gp?.multiplayer;
    if (!mp) {
      this.boundHandlers = [];
      this.boundOnMessage = null;
      return;
    }
    if (this.boundOnMessage && mp.offMessage) {
      try {
        mp.offMessage(this.boundOnMessage);
      } catch {
        // ignore
      }
    }
    this.boundOnMessage = null;

    if (mp.off) {
      for (const h of this.boundHandlers) {
        try {
          mp.off(h.event, h.fn);
        } catch {
          // ignore
        }
      }
    }
    this.boundHandlers = [];
  }

  private async resolveOrCreateChannel(
    gp: GamePushSDK
  ): Promise<{ channel: GamePushChannelInfo; dedicated: boolean }> {
    const channels = gp.channels!;
    const trimmed = this.roomCode.trim();

    // 1. Direct numeric GamePush Channel ID (e.g. "90" or "123")
    if (/^\d+$/.test(trimmed) && channels.fetchChannel) {
      const numericId = Number(trimmed);
      const ch = await channels.fetchChannel({ channelId: numericId });
      if (ch && typeof ch.id === 'number') {
        return { channel: ch, dedicated: true };
      }
    }

    const slug = roomCodeToTagSlug(trimmed);
    const roomTag = `${GP_MP_ROOM_TAG_PREFIX}${slug}`;

    // 2. Look up existing room channel by tags ['vera_room', 'room_<slug>']
    if (channels.fetchChannels) {
      try {
        const byTags = normalizeChannelList(
          await channels.fetchChannels({
            tags: [GP_MP_CHANNEL_TEMPLATE, roomTag],
            limit: 10,
          })
        );
        const matchByTag = byTags.find((c) => hasFreeCapacity(c) && !c.hasPassword);
        if (matchByTag) {
          return { channel: matchByTag, dedicated: true };
        }
      } catch {
        // continue to search/create fallback
      }

      // 2b. Look up static channel created in dashboard whose name matches roomCode
      try {
        const bySearch = normalizeChannelList(
          await channels.fetchChannels({
            search: trimmed,
            limit: 10,
          })
        );
        const exactNameMatch = bySearch.find(
          (c) =>
            hasFreeCapacity(c) &&
            !c.hasPassword &&
            String(c.name || '').toUpperCase().includes(trimmed.toUpperCase())
        );
        if (exactNameMatch) {
          return { channel: exactNameMatch, dedicated: true };
        }
      } catch {
        // continue
      }
    }

    // 3. Create a dedicated room channel via template 'vera_room'
    let createErrMsg = '';
    if (channels.createChannel) {
      try {
        const created = await channels.createChannel({
          template: GP_MP_CHANNEL_TEMPLATE,
          tags: [GP_MP_CHANNEL_TEMPLATE, roomTag],
          name: `VERA: ${trimmed}`,
          description: `Santa Vera room ${trimmed}`,
          capacity: GP_MP_MAX_ROOM_PLAYERS,
          private: false,
          visible: true,
        });
        if (created && typeof created.id === 'number') {
          return { channel: created, dedicated: true };
        }
      } catch (err) {
        createErrMsg = err instanceof Error ? err.message : String(err ?? '');
      }
    }

    // 4. Graceful fallback: use any existing public project channel configured in GamePush dashboard
    // and isolate rooms by roomCode inside our message payloads
    if (channels.fetchChannels) {
      try {
        const anyChannels = normalizeChannelList(await channels.fetchChannels({ limit: 20 }));
        const publicOpen = anyChannels.find((c) => hasFreeCapacity(c) && !c.hasPassword && !c.private);
        if (publicOpen) {
          return { channel: publicOpen, dedicated: false };
        }
      } catch {
        // ignore
      }
    }

    throw new Error(
      createErrMsg
        ? `Не найден шаблон канала «${GP_MP_CHANNEL_TEMPLATE}» или открытый канал в панели GamePush (${createErrMsg}). Создайте в GamePush → Каналы шаблон «${GP_MP_CHANNEL_TEMPLATE}» или публичный канал с мультиплеером.`
        : `В панели GamePush не создан канал для мультиплеера. Создайте в GamePush → Каналы шаблон «${GP_MP_CHANNEL_TEMPLATE}» (или любой публичный канал) и включите Мультиплеер.`
    );
  }
}
