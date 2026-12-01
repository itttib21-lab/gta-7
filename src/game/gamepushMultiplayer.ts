import {
  GamePushChannelInfo,
  GamePushChannelsAPI,
  GamePushMultiplayerMessage,
  GamePushSDK,
  gamepushSdk,
} from './gamepushSdk';

export const GP_MP_CHANNEL_TEMPLATE = 'vera_room';
export const GP_MP_FALLBACK_TEMPLATES = ['vera_room', 'VERA_ROOM', 'room', 'lobby', 'multiplayer'];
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
  onDisconnect: (reason: string, fallbackRecommended?: boolean) => void;
}

function extractGpError(err: unknown): string {
  if (!err) return '';
  if (typeof err === 'string') return err;
  if (err instanceof Error) return err.message || String(err);
  if (typeof err === 'object') {
    const obj = err as Record<string, unknown>;
    const candidate = obj.message ?? obj.error ?? obj.code ?? obj.reason;
    if (typeof candidate === 'string' && candidate.trim()) return candidate.trim();
    if (candidate && typeof candidate === 'object') return extractGpError(candidate);
    try {
      const json = JSON.stringify(obj);
      if (json && json !== '{}') return json;
    } catch {
      // ignore circular
    }
  }
  return String(err);
}

function extractChannelInfo(raw: unknown): GamePushChannelInfo | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const nested =
    (obj.channel && typeof obj.channel === 'object' ? (obj.channel as Record<string, unknown>) : null) ??
    (obj.data && typeof obj.data === 'object' ? (obj.data as Record<string, unknown>) : null) ??
    obj;
  const idNum = Number(nested.id);
  if (!Number.isFinite(idNum) || idNum <= 0) return null;
  return { ...(nested as unknown as GamePushChannelInfo), id: idNum };
}

function normalizeChannelList(res: unknown): GamePushChannelInfo[] {
  if (!res) return [];
  const rawArr = Array.isArray(res)
    ? res
    : typeof res === 'object' && Array.isArray((res as { items?: unknown[] }).items)
    ? (res as { items: unknown[] }).items
    : [];
  const out: GamePushChannelInfo[] = [];
  for (const entry of rawArr) {
    const ch = extractChannelInfo(entry);
    if (ch) out.push(ch);
  }
  return out;
}

function hasFreeCapacity(ch: GamePushChannelInfo): boolean {
  if (!ch || typeof ch.id !== 'number' || ch.id <= 0) return false;
  if (ch.isJoined) return true;
  if (typeof ch.capacity === 'number' && ch.capacity > 0 && typeof ch.membersCount === 'number') {
    return ch.membersCount < ch.capacity;
  }
  return true;
}

function isAlreadyJoinedError(err: unknown): boolean {
  const msg = extractGpError(err).toLowerCase();
  return (
    msg.includes('already_in_channel') ||
    msg.includes('already') ||
    msg.includes('member') ||
    msg.includes('joined')
  );
}

function isTemplateMissingError(err: unknown): boolean {
  const msg = extractGpError(err).toLowerCase();
  return (
    msg.includes('channel_template_not_found') ||
    msg.includes('template_not_found') ||
    msg.includes('empty_channel_template')
  );
}

function roomCodeToTagSlug(roomCode: string): string {
  return (
    roomCode
      .toLowerCase()
      .replace(/[^a-z0-9_-]/g, '')
      .slice(0, 24) || 'santa-vera'
  );
}

function formatReadableGpError(rawErr: string, fallbackHint?: string): string {
  const low = rawErr.toLowerCase();
  if (low.includes('origin_not_allowed')) {
    return 'Домен не разрешён в настройках проекта GamePush (добавьте этот URL в GamePush → Настройки → Разрешённые домены)';
  }
  if (low.includes('player_not_found')) {
    return 'Игрок GamePush не инициализирован — откройте игру внутри платформы/песочницы GamePush';
  }
  if (low.includes('project_not_found')) {
    return 'Проект GamePush не найден или неактивен (проверьте Project ID и Public Token)';
  }
  if (low.includes('channel_capacity_reached')) {
    return 'Комната переполнена (достигнут лимит игроков канала GamePush)';
  }
  if (low.includes('access_denied')) {
    return 'Нет доступа к каналу GamePush (убедитесь, что канал не приватный и без пароля)';
  }
  if (fallbackHint) return fallbackHint;
  return rawErr || 'Ошибка подключения к GamePush';
}

/**
 * Official GamePush Realtime Multiplayer Transport (`gp.channels` + `gp.multiplayer`).
 *
 * Room resolution order:
 * 1. Direct numeric GamePush Channel ID (e.g. "123" or "#123") -> fetch/join & connect directly.
 * 2. Search existing public room channel by tags `['vera_room', 'room_<slug>']` or exact name match.
 * 3. Create a dedicated room channel via template `'vera_room'` (with automatic minimal-payload & alias fallbacks).
 * 4. Graceful fallback to any open public project channel, joined/owned channel, or `gp.channels.mainChatId`,
 *    multiplexing room codes cleanly inside message payloads.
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
      return Math.max(1, Math.round(raw));
    }
    return null;
  }

  private getCachedChannel(slug: string): { id: number; dedicated: boolean } | null {
    try {
      const raw = sessionStorage.getItem(`vera_gp_ch_${slug}`);
      if (!raw) return null;
      const parsed = JSON.parse(raw) as { id?: number; dedicated?: boolean; ts?: number };
      if (
        typeof parsed.id === 'number' &&
        parsed.id > 0 &&
        typeof parsed.ts === 'number' &&
        Date.now() - parsed.ts < 10 * 60 * 1000
      ) {
        return { id: parsed.id, dedicated: Boolean(parsed.dedicated) };
      }
    } catch {
      // ignore storage errors
    }
    return null;
  }

  private setCachedChannel(slug: string, id: number, dedicated: boolean): void {
    try {
      sessionStorage.setItem(`vera_gp_ch_${slug}`, JSON.stringify({ id, dedicated, ts: Date.now() }));
    } catch {
      // ignore
    }
  }

  private clearCachedChannel(slug: string): void {
    try {
      sessionStorage.removeItem(`vera_gp_ch_${slug}`);
    } catch {
      // ignore
    }
  }

  public async connect(): Promise<void> {
    const startMs = performance.now();
    this.events.onStatus('⚡ Быстрое подключение к GamePush Turbo...');

    const gp = await gamepushSdk.ensureSdkReady(2600);
    if (this.disposed) return;

    if (!gp) {
      this.events.onDisconnect(
        'GamePush SDK не загружен — переход на прямой Turbo P2P...',
        true
      );
      return;
    }

    if (!gp.multiplayer?.connect || !gp.channels) {
      this.events.onDisconnect(
        'Модуль GamePush Multiplayer недоступен — переход на прямой Turbo P2P...',
        true
      );
      return;
    }

    this.gp = gp;
    const slug = roomCodeToTagSlug(this.roomCode.trim());

    try {
      this.events.onStatus(`⚡ Поиск комнаты «${this.roomCode}»...`);
      const resolved = await this.resolveOrCreateChannel(gp);
      if (this.disposed) return;

      this.channelId = resolved.channel.id;
      this.dedicatedChannel = resolved.dedicated;
      this.setCachedChannel(slug, resolved.channel.id, resolved.dedicated);

      // Ensure membership in the GamePush channel before calling gp.multiplayer.connect
      if (!resolved.channel.isJoined && gp.channels.join) {
        this.events.onStatus(`⚡ Вход в канал #${resolved.channel.id}...`);
        try {
          await gp.channels.join({ channelId: resolved.channel.id });
        } catch (joinErr) {
          if (!isAlreadyJoinedError(joinErr)) {
            this.clearCachedChannel(slug);
            throw joinErr;
          }
        }
      }
      if (this.disposed) return;

      // Attach listeners before connect() so we never miss becameHost / initial events
      this.attachSdkListeners(gp);

      // 'fast' mode removes SDK-side smoothing buffer for lowest possible latency (our 60/120 FPS dead-reckoning + P2P UDP handles smoothness!)
      try {
        gp.multiplayer.setMode?.('fast');
      } catch {
        // optional in some SDK builds
      }

      this.events.onStatus(`⚡ Синхронизация (канал #${resolved.channel.id})...`);
      await gp.multiplayer.connect({ channelId: resolved.channel.id });
      if (this.disposed) {
        this.cleanupSdkSession();
        return;
      }

      this.connected = true;
      const gpPlayerId =
        gp.player?.id != null ? `gp_${gp.player.id}` : `gp_${Math.random().toString(36).slice(2, 9)}`;
      const gpPlayerName = gamepushSdk.getPlayerName();
      const connectMs = Math.max(1, Math.round(performance.now() - startMs));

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
      this.clearCachedChannel(slug);
      this.detachSdkListeners();
      const rawMsg = extractGpError(err);
      const low = rawMsg.toLowerCase();
      // If platform sandbox / domain / missing template prevents GamePush channel, recommend instant Turbo P2P fallback
      const shouldFallback =
        !this.connected &&
        (low.includes('origin_not_allowed') ||
          low.includes('player_not_found') ||
          low.includes('project_not_found') ||
          low.includes('канал не найден') ||
          low.includes('channel_not_found'));
      this.events.onDisconnect(`GamePush Multiplayer: ${formatReadableGpError(rawMsg)}`, shouldFallback);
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
    this.cleanupSdkSession(leaveChannel && this.dedicatedChannel);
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
      const msg = formatReadableGpError(extractGpError(err));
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

  private async fetchChannelSafe(channels: GamePushChannelsAPI, channelId: number): Promise<GamePushChannelInfo | null> {
    if (!channels.fetchChannel) return null;
    try {
      const ch = extractChannelInfo(await channels.fetchChannel({ channelId }));
      if (ch) return ch;
    } catch (err) {
      const msg = extractGpError(err).toLowerCase();
      // Some SDK builds / docs accept `{ id }` instead of `{ channelId }`
      if (msg.includes('empty_channel_id')) {
        try {
          const ch2 = extractChannelInfo(await channels.fetchChannel({ id: channelId }));
          if (ch2) return ch2;
        } catch {
          // rethrow original below
        }
      }
      throw err;
    }
    return null;
  }

  private async tryCreateFromTemplate(
    channels: GamePushChannelsAPI,
    templateTag: string,
    trimmedRoom: string,
    roomTag: string
  ): Promise<{ channel: GamePushChannelInfo | null; error: string }> {
    if (!channels.createChannel) return { channel: null, error: '' };
    // Attempt 1: full room metadata (works when template allows editing fields)
    try {
      const created = extractChannelInfo(
        await channels.createChannel({
          template: templateTag,
          tags: [GP_MP_CHANNEL_TEMPLATE, roomTag],
          name: `VERA: ${trimmedRoom}`,
          description: `Santa Vera room ${trimmedRoom}`,
          capacity: GP_MP_MAX_ROOM_PLAYERS,
          private: false,
          visible: true,
        })
      );
      if (created) return { channel: created, error: '' };
    } catch (err) {
      const firstErr = extractGpError(err);
      if (isTemplateMissingError(err)) {
        return { channel: null, error: firstErr };
      }
      // Attempt 2: minimal call in case template locks capacity / privacy / description editing
      try {
        const createdMin = extractChannelInfo(
          await channels.createChannel({
            template: templateTag,
            tags: [GP_MP_CHANNEL_TEMPLATE, roomTag],
            name: `VERA: ${trimmedRoom}`,
          })
        );
        if (createdMin) return { channel: createdMin, error: '' };
      } catch {
        // Attempt 3: bare template only (uses 100% template defaults from GamePush dashboard)
        try {
          const createdBare = extractChannelInfo(await channels.createChannel({ template: templateTag }));
          if (createdBare) return { channel: createdBare, error: '' };
        } catch (err3) {
          return { channel: null, error: extractGpError(err3) || firstErr };
        }
      }
      return { channel: null, error: firstErr };
    }
    return { channel: null, error: '' };
  }

  private async resolveOrCreateChannel(
    gp: GamePushSDK
  ): Promise<{ channel: GamePushChannelInfo; dedicated: boolean }> {
    const channels = gp.channels!;
    const trimmed = this.roomCode.trim();
    const numericMatch = trimmed.match(/^#?(\d+)$/);

    // 1. Direct numeric GamePush Channel ID (e.g. "90", "#90", "123")
    if (numericMatch) {
      const numericId = Number(numericMatch[1]);
      if (numericId > 0) {
        try {
          const ch = await this.fetchChannelSafe(channels, numericId);
          if (ch) {
            return { channel: ch, dedicated: true };
          }
        } catch (err) {
          const rawErr = extractGpError(err);
          const low = rawErr.toLowerCase();
          if (low.includes('channel_not_found')) {
            throw new Error(
              `Канал #${numericId} не найден в GamePush (проверьте ID в панели GamePush → Каналы и отключите «Только в тестовой версии»).`
            );
          }
          // If guestAcl blocks fetchChannel before joining, try joining directly by ID
          if (channels.join) {
            try {
              await channels.join({ channelId: numericId });
              return { channel: { id: numericId, name: `#${numericId}`, isJoined: true }, dedicated: true };
            } catch (joinErr) {
              if (isAlreadyJoinedError(joinErr)) {
                return { channel: { id: numericId, name: `#${numericId}`, isJoined: true }, dedicated: true };
              }
              const jErr = extractGpError(joinErr);
              throw new Error(formatReadableGpError(jErr || rawErr));
            }
          }
          throw new Error(formatReadableGpError(rawErr));
        }
      }
    }

    const slug = roomCodeToTagSlug(trimmed);
    const roomTag = `${GP_MP_ROOM_TAG_PREFIX}${slug}`;

    // 1b. Instant session cache hit (< 150ms reconnect into previously resolved room!)
    const cached = this.getCachedChannel(slug);
    if (cached && channels.fetchChannel) {
      try {
        const ch = await this.fetchChannelSafe(channels, cached.id);
        if (ch && hasFreeCapacity(ch) && !ch.hasPassword && !ch.private) {
          return { channel: ch, dedicated: cached.dedicated };
        }
      } catch {
        this.clearCachedChannel(slug);
      }
    }

    // 2. Parallel lookup by room tags AND exact room name (2x faster discovery!)
    if (channels.fetchChannels) {
      const [tagRes, searchRes] = await Promise.allSettled([
        channels.fetchChannels({
          tags: [GP_MP_CHANNEL_TEMPLATE, roomTag],
          limit: 10,
        }),
        channels.fetchChannels({
          search: trimmed,
          limit: 10,
        }),
      ]);

      if (tagRes.status === 'fulfilled') {
        const byTags = normalizeChannelList(tagRes.value);
        const matchByTag = byTags.find((c) => hasFreeCapacity(c) && !c.hasPassword && !c.private);
        if (matchByTag) {
          return { channel: matchByTag, dedicated: true };
        }
      }

      if (searchRes.status === 'fulfilled') {
        const bySearch = normalizeChannelList(searchRes.value);
        const exactNameMatch = bySearch.find(
          (c) =>
            hasFreeCapacity(c) &&
            !c.hasPassword &&
            !c.private &&
            String(c.name || '').toUpperCase().includes(trimmed.toUpperCase())
        );
        if (exactNameMatch) {
          return { channel: exactNameMatch, dedicated: true };
        }
      }
    }

    // 3. Create a dedicated room channel via template ('vera_room' + common fallbacks)
    let lastCreateErr = '';
    if (channels.createChannel) {
      for (const tplTag of GP_MP_FALLBACK_TEMPLATES) {
        const res = await this.tryCreateFromTemplate(channels, tplTag, trimmed, roomTag);
        if (res.channel) {
          return { channel: res.channel, dedicated: true };
        }
        if (res.error) {
          lastCreateErr = res.error;
          // Stop early on project/origin/player errors instead of hammering templates
          const low = res.error.toLowerCase();
          if (
            low.includes('origin_not_allowed') ||
            low.includes('player_not_found') ||
            low.includes('project_not_found') ||
            low.includes('player_banned')
          ) {
            throw new Error(formatReadableGpError(res.error));
          }
        }
      }
    }

    // 4. Graceful fallback: use any existing public / joined / owned channel configured in GamePush dashboard
    //    and isolate rooms cleanly by roomCode inside our message payloads
    if (channels.fetchChannels) {
      const queries: Array<Parameters<NonNullable<GamePushChannelsAPI['fetchChannels']>>[0]> = [
        { limit: 30 },
        { location: 'AUTO', limit: 30 },
        { onlyJoined: true, limit: 30 },
        { onlyOwned: true, limit: 30 },
      ];
      for (const q of queries) {
        try {
          const list = normalizeChannelList(await channels.fetchChannels(q));
          const candidate =
            list.find((c) => hasFreeCapacity(c) && !c.hasPassword && !c.private) ??
            list.find((c) => hasFreeCapacity(c) && c.isJoined);
          if (candidate) {
            return { channel: candidate, dedicated: false };
          }
        } catch {
          // try next query
        }
      }
    }

    // 5. Fallback to GamePush Main Chat channel (`gp.channels.mainChatId`) if enabled in project settings
    const mainChatId = Number(channels.mainChatId);
    if (Number.isFinite(mainChatId) && mainChatId > 0) {
      try {
        const mainCh = await this.fetchChannelSafe(channels, mainChatId);
        if (mainCh && hasFreeCapacity(mainCh) && !mainCh.hasPassword) {
          return { channel: mainCh, dedicated: false };
        }
      } catch {
        // Fallback directly to mainChatId even if guest fetchChannel is restricted
        return { channel: { id: mainChatId, name: `Main #${mainChatId}` }, dedicated: false };
      }
    }

    const detail = lastCreateErr ? ` (${lastCreateErr})` : '';
    throw new Error(
      `Канал не найден в GamePush${detail}. Откройте панель GamePush → Каналы → «Добавить шаблон» с тегом «${GP_MP_CHANNEL_TEMPLATE}» (НЕ приватный, галочка «Виден в поиске», без пароля) ИЛИ создайте 1 публичный канал («Виден в поиске») / введите числовой ID канала.`
    );
  }
}
