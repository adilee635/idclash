import express from 'express';
import http from 'http';
import path from 'path';
import { WebSocket, WebSocketServer } from 'ws';
import { createServer as createViteServer } from 'vite';

type TeamId = 'alpha' | 'bravo' | 'none';
type GameModeId = 'campaign' | 'tdm' | 'ffa' | 'survival' | 'practice' | 'custom';
type MapId =
  | 'modern_city'
  | 'green_forest'
  | 'desert_base'
  | 'snow_mountain'
  | 'abandoned_village'
  | 'industrial_zone';

interface ServerPlayer {
  id: string;
  ws: WebSocket;
  name: string;
  camoId: string;
  helmet: string;
  weaponId: string;
  roomId: string | null;
  team: TeamId;
  ready: boolean;
  ping: number;
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch: number;
  crouch: boolean;
  hp: number;
  armor: number;
  kills: number;
  deaths: number;
  score: number;
  alive: boolean;
  respawnAt: number;
}

interface ServerRoom {
  id: string;
  code: string;
  name: string;
  hostId: string;
  mode: GameModeId;
  mapId: MapId;
  isPrivate: boolean;
  withBots: boolean;
  maxPlayers: number;
  status: 'lobby' | 'playing';
  players: Map<string, ServerPlayer>;
  alphaScore: number;
  bravoScore: number;
  scoreLimit: number;
  matchEndAt: number;
}

const PORT = 3000;
const app = express();
app.use(express.json());

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, service: 'shadow-strike' });
});

const server = http.createServer(app);
const wss = new WebSocketServer({ server, path: '/ws' });

const players = new Map<string, ServerPlayer>();
const rooms = new Map<string, ServerRoom>();

function generateRoomCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 6; i++) code += chars[Math.floor(Math.random() * chars.length)];
  return code;
}

function send(ws: WebSocket, type: string, payload: unknown) {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify({ type, payload }));
  }
}

function serializeRoomSummary(room: ServerRoom) {
  const host = room.players.get(room.hostId);
  return {
    id: room.id,
    code: room.code,
    name: room.name,
    hostName: host?.name || 'Host',
    mode: room.mode,
    mapId: room.mapId,
    playerCount: room.players.size,
    maxPlayers: room.maxPlayers,
    isPrivate: room.isPrivate,
    status: room.status,
    withBots: room.withBots,
  };
}

function serializeRoomDetails(room: ServerRoom) {
  return {
    id: room.id,
    code: room.code,
    name: room.name,
    hostId: room.hostId,
    mode: room.mode,
    mapId: room.mapId,
    isPrivate: room.isPrivate,
    status: room.status,
    withBots: room.withBots,
    maxPlayers: room.maxPlayers,
    players: Array.from(room.players.values()).map((p) => ({
      id: p.id,
      name: p.name,
      team: p.team,
      ready: p.ready,
      isHost: p.id === room.hostId,
      ping: p.ping,
      camoId: p.camoId,
      weaponId: p.weaponId,
    })),
  };
}

function broadcastRoomList() {
  const publicRooms = Array.from(rooms.values())
    .filter((r) => !r.isPrivate)
    .map(serializeRoomSummary);
  const onlineUsers = Array.from(players.values()).map((p) => p.name);
  for (const p of players.values()) {
    send(p.ws, 'rooms_update', { rooms: publicRooms, onlineUsers });
  }
}

function broadcastRoomState(room: ServerRoom) {
  const details = serializeRoomDetails(room);
  for (const p of room.players.values()) {
    send(p.ws, 'room_details', details);
  }
}

function leaveCurrentRoom(player: ServerPlayer) {
  if (!player.roomId) return;
  const room = rooms.get(player.roomId);
  player.roomId = null;
  if (!room) return;

  room.players.delete(player.id);
  if (room.players.size === 0) {
    rooms.delete(room.id);
  } else {
    if (room.hostId === player.id) {
      const nextHost = room.players.values().next().value as ServerPlayer | undefined;
      if (nextHost) room.hostId = nextHost.id;
    }
    broadcastRoomState(room);
  }
  broadcastRoomList();
}

function assignTeamForRoom(room: ServerRoom): TeamId {
  if (room.mode === 'ffa') return 'none';
  let alpha = 0;
  let bravo = 0;
  for (const p of room.players.values()) {
    if (p.team === 'alpha') alpha++;
    else if (p.team === 'bravo') bravo++;
  }
  return alpha <= bravo ? 'alpha' : 'bravo';
}

function resetPlayerForMatch(p: ServerPlayer, mode: GameModeId) {
  p.hp = 100;
  p.armor = 50;
  p.kills = 0;
  p.deaths = 0;
  p.score = 0;
  p.alive = true;
  p.respawnAt = 0;
  p.x = p.team === 'bravo' ? 12 : -12;
  p.y = 0.5;
  p.z = p.team === 'bravo' ? -45 : 45;
  if (mode === 'ffa') p.team = 'none';
}

wss.on('connection', (ws) => {
  const playerId = `p_${Math.random().toString(36).slice(2, 10)}`;
  const player: ServerPlayer = {
    id: playerId,
    ws,
    name: `Operator-${playerId.slice(2, 6).toUpperCase()}`,
    camoId: 'urban_slate',
    helmet: 'ops_core',
    weaponId: 'm4a1',
    roomId: null,
    team: 'alpha',
    ready: false,
    ping: 15,
    x: 0,
    y: 0.5,
    z: 40,
    yaw: 0,
    pitch: 0,
    crouch: false,
    hp: 100,
    armor: 50,
    kills: 0,
    deaths: 0,
    score: 0,
    alive: true,
    respawnAt: 0,
  };

  players.set(playerId, player);
  send(ws, 'welcome', {
    playerId,
    rooms: Array.from(rooms.values())
      .filter((r) => !r.isPrivate)
      .map(serializeRoomSummary),
    onlineUsers: Array.from(players.values()).map((p) => p.name),
  });

  ws.on('message', (raw) => {
    let msg: { type: string; payload?: Record<string, unknown> };
    try {
      msg = JSON.parse(raw.toString());
    } catch {
      return;
    }
    const payload = msg.payload || {};

    switch (msg.type) {
      case 'identify': {
        if (typeof payload.name === 'string' && payload.name.trim()) {
          player.name = payload.name.trim().slice(0, 20);
        }
        if (typeof payload.camoId === 'string') player.camoId = payload.camoId;
        if (typeof payload.helmet === 'string') player.helmet = payload.helmet;
        if (typeof payload.weaponId === 'string') player.weaponId = payload.weaponId;
        if (player.roomId && rooms.has(player.roomId)) {
          broadcastRoomState(rooms.get(player.roomId)!);
        }
        broadcastRoomList();
        break;
      }

      case 'ping_check': {
        send(ws, 'pong_check', { ts: payload.ts, serverTs: Date.now() });
        if (typeof payload.lastRtt === 'number') {
          player.ping = Math.max(1, Math.min(999, Math.round(payload.lastRtt)));
        }
        break;
      }

      case 'create_room': {
        leaveCurrentRoom(player);
        const roomId = `room_${Math.random().toString(36).slice(2, 8)}`;
        const mode = (payload.mode as GameModeId) || 'tdm';
        const mapId = (payload.mapId as MapId) || 'modern_city';
        const isPrivate = Boolean(payload.isPrivate);
        const withBots = payload.withBots !== undefined ? Boolean(payload.withBots) : true;
        const roomName =
          typeof payload.name === 'string' && payload.name.trim()
            ? payload.name.trim().slice(0, 28)
            : `${player.name}'s Tactical Lobby`;

        const room: ServerRoom = {
          id: roomId,
          code: generateRoomCode(),
          name: roomName,
          hostId: player.id,
          mode,
          mapId,
          isPrivate,
          withBots,
          maxPlayers: 10,
          status: 'lobby',
          players: new Map(),
          alphaScore: 0,
          bravoScore: 0,
          scoreLimit: mode === 'ffa' ? 25 : 40,
          matchEndAt: 0,
        };

        player.team = mode === 'ffa' ? 'none' : 'alpha';
        player.ready = true;
        player.roomId = roomId;
        room.players.set(player.id, player);
        rooms.set(roomId, room);

        broadcastRoomState(room);
        broadcastRoomList();
        break;
      }

      case 'join_room': {
        const targetRoomId = typeof payload.roomId === 'string' ? payload.roomId : '';
        const targetCode = typeof payload.code === 'string' ? payload.code.trim().toUpperCase() : '';
        let room: ServerRoom | undefined = rooms.get(targetRoomId);
        if (!room && targetCode) {
          room = Array.from(rooms.values()).find((r) => r.code === targetCode);
        }
        if (!room) {
          send(ws, 'error_msg', { message: 'Room not found or invite code expired.' });
          break;
        }
        if (room.players.size >= room.maxPlayers) {
          send(ws, 'error_msg', { message: 'Room is full.' });
          break;
        }
        leaveCurrentRoom(player);
        player.team = assignTeamForRoom(room);
        player.ready = false;
        player.roomId = room.id;
        room.players.set(player.id, player);

        broadcastRoomState(room);
        broadcastRoomList();

        if (room.status === 'playing') {
          resetPlayerForMatch(player, room.mode);
          send(ws, 'match_started', {
            room: serializeRoomDetails(room),
            team: player.team,
            timeRemainingSec: Math.max(1, Math.ceil((room.matchEndAt - Date.now()) / 1000)),
          });
        }
        break;
      }

      case 'quick_match': {
        const preferredMode = (payload.mode as GameModeId) || 'tdm';
        const preferredMap = (payload.mapId as MapId) || 'modern_city';
        let open = Array.from(rooms.values()).find(
          (r) => !r.isPrivate && r.players.size < r.maxPlayers && r.mode === preferredMode,
        );
        if (!open) {
          open = Array.from(rooms.values()).find((r) => !r.isPrivate && r.players.size < r.maxPlayers);
        }
        if (open) {
          leaveCurrentRoom(player);
          player.team = assignTeamForRoom(open);
          player.ready = true;
          player.roomId = open.id;
          open.players.set(player.id, player);
          broadcastRoomState(open);
          broadcastRoomList();
          if (open.status === 'playing') {
            resetPlayerForMatch(player, open.mode);
            send(ws, 'match_started', {
              room: serializeRoomDetails(open),
              team: player.team,
              timeRemainingSec: Math.max(1, Math.ceil((open.matchEndAt - Date.now()) / 1000)),
            });
          }
        } else {
          // Create new public lobby
          leaveCurrentRoom(player);
          const roomId = `room_${Math.random().toString(36).slice(2, 8)}`;
          const room: ServerRoom = {
            id: roomId,
            code: generateRoomCode(),
            name: `Quick Match — ${preferredMode.toUpperCase()}`,
            hostId: player.id,
            mode: preferredMode,
            mapId: preferredMap,
            isPrivate: false,
            withBots: true,
            maxPlayers: 10,
            status: 'lobby',
            players: new Map(),
            alphaScore: 0,
            bravoScore: 0,
            scoreLimit: preferredMode === 'ffa' ? 25 : 40,
            matchEndAt: 0,
          };
          player.team = preferredMode === 'ffa' ? 'none' : 'alpha';
          player.ready = true;
          player.roomId = roomId;
          room.players.set(player.id, player);
          rooms.set(roomId, room);
          broadcastRoomState(room);
          broadcastRoomList();
        }
        break;
      }

      case 'leave_room': {
        leaveCurrentRoom(player);
        send(ws, 'left_room', {});
        break;
      }

      case 'switch_team': {
        if (!player.roomId) break;
        const room = rooms.get(player.roomId);
        if (!room || room.mode === 'ffa') break;
        const nextTeam = (payload.team as TeamId) || (player.team === 'alpha' ? 'bravo' : 'alpha');
        player.team = nextTeam === 'bravo' ? 'bravo' : 'alpha';
        broadcastRoomState(room);
        break;
      }

      case 'set_ready': {
        if (!player.roomId) break;
        const room = rooms.get(player.roomId);
        if (!room) break;
        player.ready = Boolean(payload.ready);
        broadcastRoomState(room);
        break;
      }

      case 'update_room': {
        if (!player.roomId) break;
        const room = rooms.get(player.roomId);
        if (!room || room.hostId !== player.id) break;
        if (typeof payload.mapId === 'string') room.mapId = payload.mapId as MapId;
        if (typeof payload.mode === 'string') room.mode = payload.mode as GameModeId;
        if (typeof payload.withBots === 'boolean') room.withBots = payload.withBots;
        if (room.mode === 'ffa') {
          for (const p of room.players.values()) p.team = 'none';
        } else {
          for (const p of room.players.values()) {
            if (p.team === 'none') p.team = assignTeamForRoom(room);
          }
        }
        broadcastRoomState(room);
        broadcastRoomList();
        break;
      }

      case 'send_invite': {
        if (!player.roomId) break;
        const room = rooms.get(player.roomId);
        if (!room) break;
        const targetName = typeof payload.targetName === 'string' ? payload.targetName.trim() : '';
        for (const p of players.values()) {
          if (p.id === player.id) continue;
          if (!targetName || p.name.toLowerCase() === targetName.toLowerCase()) {
            send(p.ws, 'friend_invite', {
              id: `inv_${Date.now()}_${Math.random()}`,
              fromName: player.name,
              roomCode: room.code,
              roomName: room.name,
              mapId: room.mapId,
              mode: room.mode,
              timestamp: Date.now(),
            });
          }
        }
        break;
      }

      case 'start_match': {
        if (!player.roomId) break;
        const room = rooms.get(player.roomId);
        if (!room || room.hostId !== player.id) break;
        room.status = 'playing';
        room.alphaScore = 0;
        room.bravoScore = 0;
        room.scoreLimit = room.mode === 'ffa' ? 25 : 40;
        room.matchEndAt = Date.now() + 360 * 1000;

        for (const p of room.players.values()) {
          resetPlayerForMatch(p, room.mode);
          send(p.ws, 'match_started', {
            room: serializeRoomDetails(room),
            team: p.team,
            timeRemainingSec: 360,
          });
        }
        broadcastRoomList();
        break;
      }

      case 'player_state': {
        if (!player.roomId) break;
        if (typeof payload.x === 'number') player.x = payload.x;
        if (typeof payload.y === 'number') player.y = payload.y;
        if (typeof payload.z === 'number') player.z = payload.z;
        if (typeof payload.yaw === 'number') player.yaw = payload.yaw;
        if (typeof payload.pitch === 'number') player.pitch = payload.pitch;
        if (typeof payload.crouch === 'boolean') player.crouch = payload.crouch;
        if (typeof payload.weaponId === 'string') player.weaponId = payload.weaponId;
        break;
      }

      case 'player_fire': {
        if (!player.roomId) break;
        const room = rooms.get(player.roomId);
        if (!room || room.status !== 'playing') break;
        for (const p of room.players.values()) {
          if (p.id !== player.id) {
            send(p.ws, 'remote_fire', {
              shooterId: player.id,
              weaponId: payload.weaponId,
              origin: payload.origin,
              dir: payload.dir,
            });
          }
        }
        break;
      }

      case 'player_grenade': {
        if (!player.roomId) break;
        const room = rooms.get(player.roomId);
        if (!room || room.status !== 'playing') break;
        for (const p of room.players.values()) {
          if (p.id !== player.id) {
            send(p.ws, 'remote_grenade', {
              ownerId: player.id,
              ownerName: player.name,
              ownerTeam: player.team,
              origin: payload.origin,
              vel: payload.vel,
            });
          }
        }
        break;
      }

      case 'player_hit': {
        if (!player.roomId) break;
        const room = rooms.get(player.roomId);
        if (!room || room.status !== 'playing') break;
        const targetId = typeof payload.targetId === 'string' ? payload.targetId : '';
        const target = room.players.get(targetId);
        if (!target || !target.alive) break;
        if (room.mode !== 'ffa' && target.team === player.team) break;

        const dmg = Math.max(1, Math.min(250, Number(payload.damage) || 25));
        const isHeadshot = Boolean(payload.isHeadshot);
        const weaponId = typeof payload.weaponId === 'string' ? payload.weaponId : 'M4A1 Tactical';

        let rem = dmg;
        if (target.armor > 0) {
          const abs = Math.min(target.armor, Math.round(dmg * 0.55));
          target.armor -= abs;
          rem -= abs;
        }
        target.hp = Math.max(0, target.hp - rem);

        send(target.ws, 'take_damage', {
          amount: dmg,
          attackerName: player.name,
          attackerTeam: player.team,
          attackerPos: [player.x, player.y, player.z],
          weaponName: weaponId.toUpperCase(),
          isHeadshot,
        });

        if (target.hp <= 0) {
          target.alive = false;
          target.deaths++;
          target.respawnAt = Date.now() + 3200;
          player.kills++;
          player.score += isHeadshot ? 150 : 100;

          if (player.team === 'alpha') room.alphaScore++;
          else if (player.team === 'bravo') room.bravoScore++;
          else room.alphaScore++;

          const killEntry = {
            id: `kf_${Date.now()}_${Math.random()}`,
            killer: player.name,
            victim: target.name,
            weapon: weaponId.toUpperCase(),
            isHeadshot,
            killerTeam: player.team,
            victimTeam: target.team,
            timestamp: Date.now(),
          };
          for (const p of room.players.values()) {
            send(p.ws, 'kill_event', {
              entry: killEntry,
              alphaScore: room.alphaScore,
              bravoScore: room.bravoScore,
            });
          }

          if (
            (room.mode === 'ffa' && player.kills >= room.scoreLimit) ||
            (room.mode !== 'ffa' &&
              (room.alphaScore >= room.scoreLimit || room.bravoScore >= room.scoreLimit))
          ) {
            room.status = 'lobby';
            const winnerText =
              room.mode === 'ffa'
                ? `${player.name} WINS FREE FOR ALL`
                : room.alphaScore >= room.scoreLimit
                  ? 'ALPHA SQUAD VICTORY'
                  : 'BRAVO SQUAD VICTORY';
            for (const p of room.players.values()) {
              send(p.ws, 'match_end', { winnerText });
            }
            broadcastRoomState(room);
            broadcastRoomList();
          }
        }
        break;
      }
    }
  });

  ws.on('close', () => {
    leaveCurrentRoom(player);
    players.delete(playerId);
    broadcastRoomList();
  });
});

// 20Hz Authoritative State Sync Loop
setInterval(() => {
  const now = Date.now();
  for (const room of rooms.values()) {
    if (room.status !== 'playing') continue;

    // Handle server-authoritative respawns
    for (const p of room.players.values()) {
      if (!p.alive && p.respawnAt > 0 && now >= p.respawnAt) {
        p.alive = true;
        p.hp = 100;
        p.armor = 50;
        p.respawnAt = 0;
      }
    }

    if (now >= room.matchEndAt) {
      room.status = 'lobby';
      const winnerText =
        room.alphaScore === room.bravoScore
          ? 'MATCH DRAW'
          : room.alphaScore > room.bravoScore
            ? 'ALPHA SQUAD VICTORY'
            : 'BRAVO SQUAD VICTORY';
      for (const p of room.players.values()) {
        send(p.ws, 'match_end', { winnerText });
      }
      broadcastRoomState(room);
      broadcastRoomList();
      continue;
    }

    const snapshots = Array.from(room.players.values()).map((p) => ({
      id: p.id,
      name: p.name,
      team: p.team,
      x: p.x,
      y: p.y,
      z: p.z,
      yaw: p.yaw,
      pitch: p.pitch,
      crouch: p.crouch,
      hp: p.hp,
      armor: p.armor,
      kills: p.kills,
      deaths: p.deaths,
      score: p.score,
      ping: p.ping,
      weaponId: p.weaponId,
      camoId: p.camoId,
      helmet: p.helmet,
      alive: p.alive,
    }));

    for (const p of room.players.values()) {
      send(p.ws, 'match_state', {
        players: snapshots,
        alphaScore: room.alphaScore,
        bravoScore: room.bravoScore,
        timeRemainingSec: Math.max(0, Math.ceil((room.matchEndAt - now) / 1000)),
      });
    }
  }
}, 50);

async function startServer() {
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Shadow Strike server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
