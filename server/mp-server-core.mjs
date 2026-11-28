import { WebSocketServer } from 'ws';

const MAX_ROOM_PLAYERS = 16;
const PLAYER_COLORS = ['#05d9e8', '#ff2a6d', '#fbbf24', '#4ade80', '#c084fc', '#fb923c', '#38bdf8', '#f472b6'];

function sanitizeRoom(raw) {
  const cleaned = String(raw || 'SANTA-VERA')
    .toUpperCase()
    .replace(/[^A-Z0-9_-]/g, '')
    .slice(0, 16);
  return cleaned || 'SANTA-VERA';
}

function sanitizeName(raw, fallbackId) {
  const cleaned = String(raw || '')
    .trim()
    .replace(/[<>]/g, '')
    .slice(0, 18);
  return cleaned || `Игрок-${fallbackId.slice(-3)}`;
}

/**
 * Attaches the VERA NOIR Multiplayer WebSocket Server to any Node HTTP Server
 * strictly on `wsPath` (default `/mp-ws`), leaving Vite HMR websockets completely untouched!
 */
export function attachMultiplayerWebSocket(httpServer, wsPath = '/mp-ws') {
  const wss = new WebSocketServer({ noServer: true });
  /** @type {Map<string, { code: string, hostId: string | null, pvpEnabled: boolean, timeOfDay: number, weather: string, clients: Map<string, any> }>} */
  const rooms = new Map();
  let seq = 1;

  const getOrCreateRoom = (code) => {
    let r = rooms.get(code);
    if (!r) {
      r = {
        code,
        hostId: null,
        pvpEnabled: true,
        timeOfDay: 8.8,
        weather: 'clear',
        clients: new Map(),
      };
      rooms.set(code, r);
    }
    return r;
  };

  const sendJson = (ws, obj) => {
    if (ws.readyState === 1) {
      ws.send(JSON.stringify(obj));
    }
  };

  const broadcastRoom = (room, obj, excludeId = null) => {
    const payload = JSON.stringify(obj);
    for (const [cid, entry] of room.clients.entries()) {
      if (cid === excludeId) continue;
      if (entry.ws.readyState === 1) {
        entry.ws.send(payload);
      }
    }
  };

  const removeClient = (client) => {
    if (!client.room) return;
    const room = client.room;
    room.clients.delete(client.id);
    client.room = null;

    if (room.clients.size === 0) {
      rooms.delete(room.code);
      return;
    }

    let hostChanged = false;
    if (room.hostId === client.id) {
      const nextHost = room.clients.keys().next().value || null;
      room.hostId = nextHost;
      hostChanged = true;
    }

    broadcastRoom(room, {
      type: 'player_leave',
      id: client.id,
      name: client.name,
      hostId: room.hostId,
      hostChanged,
    });
  };

  httpServer.on('upgrade', (req, socket, head) => {
    const urlPath = (req.url || '').split('?')[0];
    if (urlPath !== wsPath) {
      // Important: do NOT destroy socket — let Vite HMR or other handlers process it!
      return;
    }
    wss.handleUpgrade(req, socket, head, (ws) => {
      wss.emit('connection', ws, req);
    });
  });

  wss.on('connection', (ws) => {
    const id = `p_${(seq++).toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
    const color = PLAYER_COLORS[(seq - 1) % PLAYER_COLORS.length];
    const client = {
      id,
      ws,
      name: `Игрок-${id.slice(-3)}`,
      color,
      kills: 0,
      room: null,
      state: null,
      alive: true,
    };

    ws.on('pong', () => {
      client.alive = true;
    });

    ws.on('message', (rawBuf) => {
      let msg;
      try {
        msg = JSON.parse(rawBuf.toString());
      } catch {
        return;
      }
      if (!msg || typeof msg.type !== 'string') return;

      if (msg.type === 'ping') {
        sendJson(ws, { type: 'pong', ts: msg.ts });
        return;
      }

      if (msg.type === 'join') {
        removeClient(client);
        const roomCode = sanitizeRoom(msg.room);
        const room = getOrCreateRoom(roomCode);
        if (room.clients.size >= MAX_ROOM_PLAYERS) {
          sendJson(ws, { type: 'error', message: `Комната ${roomCode} заполнена (макс. ${MAX_ROOM_PLAYERS} игроков)` });
          return;
        }
        client.name = sanitizeName(msg.name, id);
        client.state = msg.state || null;
        client.room = room;
        if (!room.hostId) {
          room.hostId = id;
        }
        room.clients.set(id, client);

        const existingPlayers = [];
        for (const [cid, entry] of room.clients.entries()) {
          if (cid === id) continue;
          existingPlayers.push({
            id: cid,
            name: entry.name,
            color: entry.color,
            kills: entry.kills,
            isHost: room.hostId === cid,
            state: entry.state,
          });
        }

        sendJson(ws, {
          type: 'welcome',
          id,
          name: client.name,
          color: client.color,
          room: room.code,
          hostId: room.hostId,
          pvpEnabled: room.pvpEnabled,
          timeOfDay: room.timeOfDay,
          weather: room.weather,
          players: existingPlayers,
        });

        broadcastRoom(
          room,
          {
            type: 'player_join',
            player: {
              id,
              name: client.name,
              color: client.color,
              kills: client.kills,
              isHost: room.hostId === id,
              state: client.state,
            },
          },
          id
        );
        return;
      }

      const room = client.room;
      if (!room) return;

      if (msg.type === 'state' && msg.state) {
        client.state = msg.state;
        broadcastRoom(room, { type: 'player_state', id, state: msg.state }, id);
      } else if (msg.type === 'p' && Array.isArray(msg.d)) {
        broadcastRoom(room, { type: 'p', id, s: msg.s, d: msg.d, r: msg.r || undefined }, id);
      } else if (msg.type === 'chat') {
        const text = String(msg.text || '').trim().slice(0, 160);
        if (!text) return;
        broadcastRoom(room, {
          type: 'chat',
          id,
          sender: client.name,
          color: client.color,
          text,
        });
      } else if (msg.type === 'fire') {
        broadcastRoom(
          room,
          { type: 'fire', id, from: msg.from, to: msg.to, weapon: msg.weapon },
          id
        );
      } else if (msg.type === 'horn') {
        broadcastRoom(
          room,
          { type: 'horn', id, x: msg.x, z: msg.z, isShowCar: !!msg.isShowCar },
          id
        );
      } else if (msg.type === 'explosion') {
        broadcastRoom(
          room,
          { type: 'explosion', id, x: msg.x, y: msg.y, z: msg.z, scale: msg.scale || 1 },
          id
        );
      } else if (msg.type === 'hit') {
        if (!room.pvpEnabled) return;
        const target = room.clients.get(msg.targetId);
        if (target && target.ws.readyState === 1) {
          sendJson(target.ws, {
            type: 'damage',
            fromId: id,
            fromName: client.name,
            damage: Math.min(80, Math.max(1, Number(msg.damage) || 12)),
            weapon: msg.weapon || 'pistol',
          });
        }
      } else if (msg.type === 'killed') {
        const killer = room.clients.get(msg.killerId);
        if (killer) killer.kills++;
        broadcastRoom(room, {
          type: 'killfeed',
          victimId: id,
          victimName: client.name,
          killerId: msg.killerId,
          killerName: killer ? killer.name : String(msg.killerName || 'Игрок'),
          killerKills: killer ? killer.kills : 1,
        });
      } else if (msg.type === 'world_sync') {
        if (room.hostId !== id) return;
        if (typeof msg.timeOfDay === 'number') room.timeOfDay = msg.timeOfDay;
        if (typeof msg.weather === 'string') room.weather = msg.weather;
        broadcastRoom(
          room,
          { type: 'world_sync', timeOfDay: room.timeOfDay, weather: room.weather },
          id
        );
      } else if (msg.type === 'set_pvp') {
        room.pvpEnabled = !!msg.enabled;
        broadcastRoom(room, {
          type: 'pvp_changed',
          enabled: room.pvpEnabled,
          by: client.name,
        });
      } else if (msg.type === 'race_start') {
        broadcastRoom(room, {
          type: 'race_start',
          starterName: client.name,
          routeName: String(msg.routeName || 'Большой круг Санта-Веры'),
          checkpoints: Array.isArray(msg.checkpoints) ? msg.checkpoints.slice(0, 12) : [],
        });
      } else if (msg.type === 'race_finish') {
        broadcastRoom(room, {
          type: 'race_finish',
          winnerId: id,
          winnerName: client.name,
          timeSec: Number(msg.timeSec) || 0,
        });
      } else if (msg.type === 'ws_ent') {
        if (room.hostId !== id) return;
        broadcastRoom(room, { type: 'ws_ent', w: msg.w, a: msg.a, v: msg.v }, id);
      } else if (msg.type === 'world_hit') {
        const host = room.hostId ? room.clients.get(room.hostId) : null;
        if (host && host.id !== id && host.ws.readyState === 1) {
          sendJson(host.ws, {
            type: 'world_hit',
            fromId: id,
            fromName: client.name,
            kind: msg.kind,
            targetId: msg.targetId,
            damage: Math.min(260, Math.max(1, Number(msg.damage) || 18)),
            weapon: msg.weapon || 'pistol',
          });
        }
      } else if (msg.type === 'world_claim_veh') {
        const host = room.hostId ? room.clients.get(room.hostId) : null;
        if (host && host.id !== id && host.ws.readyState === 1) {
          sendJson(host.ws, {
            type: 'world_claim_veh',
            fromId: id,
            vehId: msg.vehId,
          });
        }
      } else if (msg.type === 'crime') {
        const host = room.hostId ? room.clients.get(room.hostId) : null;
        if (host && host.id !== id && host.ws.readyState === 1) {
          sendJson(host.ws, {
            type: 'crime',
            fromId: id,
            stars: Math.min(5, Math.max(1, Number(msg.stars) || 1)),
            x: Number(msg.x) || 0,
            z: Number(msg.z) || 0,
          });
        }
      } else if (msg.type === 'coop_mission') {
        if (room.hostId !== id) return;
        broadcastRoom(room, { type: 'coop_mission', data: msg.data }, id);
      } else if (msg.type === 'coop_mission_done') {
        if (room.hostId !== id) return;
        broadcastRoom(room, { type: 'coop_mission_done', data: msg.data }, id);
      } else if (msg.type === 'coop_mission_req') {
        const host = room.hostId ? room.clients.get(room.hostId) : null;
        if (host && host.ws.readyState === 1) {
          sendJson(host.ws, {
            type: 'coop_mission_req',
            fromId: id,
            fromName: client.name,
            missionId: Number(msg.missionId) || 1,
          });
        }
      } else if (msg.type === 'coop_kill_reward') {
        const target = room.clients.get(msg.targetId);
        if (target && target.ws.readyState === 1) {
          sendJson(target.ws, {
            type: 'coop_kill_reward',
            cash: Number(msg.cash) || 150,
            label: String(msg.label || 'Враг устранён'),
          });
        }
      }
    });

    ws.on('close', () => removeClient(client));
    ws.on('error', () => removeClient(client));
  });

  // Periodic heartbeat to prune dead sockets cleanly
  const heartbeat = setInterval(() => {
    for (const room of rooms.values()) {
      for (const entry of room.clients.values()) {
        if (!entry.alive) {
          entry.ws.terminate();
          removeClient(entry);
          continue;
        }
        entry.alive = false;
        if (entry.ws.readyState === 1) entry.ws.ping();
      }
    }
  }, 25000);
  heartbeat.unref?.();

  return {
    wss,
    getStats: () => ({
      rooms: rooms.size,
      players: Array.from(rooms.values()).reduce((sum, r) => sum + r.clients.size, 0),
    }),
  };
}
