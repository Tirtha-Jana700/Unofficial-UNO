import crypto from 'node:crypto';
import 'dotenv/config';
import express from 'express';
import http from 'node:http';
import path from 'node:path';
import { createServer as createViteServer } from 'vite';
import { type RawData, type WebSocket, WebSocketServer } from 'ws';
import { UnoRoom, type RoomInitOptions } from './server/room.ts';

const PORT = Number(process.env.PORT || 3000);
const ROOM_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

const rooms = new Map<string, UnoRoom>();
const issuedCodes = new Set<string>();

function generateRoomCode(): string {
  for (let attempt = 0; attempt < 40; attempt++) {
    let code = '';
    for (let i = 0; i < 6; i++) {
      code += ROOM_ALPHABET[crypto.randomInt(0, ROOM_ALPHABET.length)];
    }
    if (!rooms.has(code) && !issuedCodes.has(code)) {
      issuedCodes.add(code);
      if (issuedCodes.size > 5000) {
        const first = issuedCodes.values().next().value;
        if (first) issuedCodes.delete(first);
      }
      return code;
    }
  }
  const fallback = crypto.randomBytes(3).toString('hex').toUpperCase();
  issuedCodes.add(fallback);
  return fallback;
}

function getOrCreateRoom(code: string, options?: RoomInitOptions): UnoRoom {
  const normalized = code.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
  let room = rooms.get(normalized);
  if (!room) {
    room = new UnoRoom(
      normalized,
      (emptyCode) => {
        rooms.delete(emptyCode);
      },
      options
    );
    rooms.set(normalized, room);
  }
  return room;
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '64kb' }));

  // --- REST API Routes ---

  // List currently active rooms (public & private metadata only — never exposes passwords)
  app.get('/api/rooms', (_req, res) => {
    const activeRooms = Array.from(rooms.values())
      .filter((room) => !room.isEmpty())
      .map((room) => room.getSummary())
      .sort((a, b) => {
        const aJoinable = a.phase === 'lobby' && a.playerCount < a.maxPlayers ? 0 : 1;
        const bJoinable = b.phase === 'lobby' && b.playerCount < b.maxPlayers ? 0 : 1;
        if (aJoinable !== bJoinable) return aJoinable - bJoinable;
        return b.playerCount - a.playerCount;
      });
    res.json({ rooms: activeRooms });
  });

  // Create a fresh unique 6-character room (public or private with roomName + password, mode, maxPlayers, maxSpectators)
  app.post('/api/rooms', (req, res) => {
    const body = req.body ?? {};
    const visibility = body.visibility === 'private' ? 'private' : 'public';
    const roomName = String(body.roomName ?? '').trim().slice(0, 32);
    const password = String(body.password ?? '').trim().slice(0, 48);
    const gameMode =
      body.gameMode === 'no_mercy' || body.gameMode === 'flip' ? body.gameMode : 'classic';
    const rawMaxPlayers = Number(body.maxPlayers);
    const maxPlayers = Number.isFinite(rawMaxPlayers)
      ? Math.max(2, Math.min(10, Math.floor(rawMaxPlayers)))
      : 4;
    const rawMaxSpectators = Number(body.maxSpectators);
    const maxSpectators = Number.isFinite(rawMaxSpectators)
      ? Math.max(0, Math.min(10, Math.floor(rawMaxSpectators)))
      : 4;

    if (visibility === 'private') {
      if (roomName.length < 2) {
        res.status(400).json({ error: 'Private rooms require a room name (at least 2 characters).' });
        return;
      }
      if (password.length < 3) {
        res.status(400).json({ error: 'Private rooms require a password (at least 3 characters).' });
        return;
      }
    }

    const code = generateRoomCode();
    getOrCreateRoom(code, {
      visibility,
      roomName,
      password,
      gameMode,
      maxPlayers,
      maxSpectators,
    });
    res.json({ code, visibility, roomName, gameMode, maxPlayers, maxSpectators });
  });

  // Inspect public room metadata & verify visibility/password before joining
  app.get('/api/rooms/:code', (req, res) => {
    const code = String(req.params.code || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
    if (code.length !== 6) {
      res.status(400).json({ error: 'Room code must be 6 characters.' });
      return;
    }
    const room = rooms.get(code);
    if (!room) {
      res.status(404).json({ error: 'Room not found. Check the 6-character code.' });
      return;
    }
    res.json(room.getSummary());
  });

  // Verify room access (visibility + password + seat availability) before opening WebSocket
  app.post('/api/rooms/:code/verify', (req, res) => {
    const code = String(req.params.code || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
    if (code.length !== 6) {
      res.status(400).json({ error: 'Room code must be 6 characters.' });
      return;
    }
    const room = rooms.get(code);
    if (!room) {
      res.status(404).json({ error: 'Room not found. Check the 6-character code.' });
      return;
    }
    const summary = room.getSummary();
    const expectedVisibility = req.body?.visibility === 'private' ? 'private' : 'public';
    const password = String(req.body?.password ?? '');
    const asSpectator = Boolean(req.body?.asSpectator);

    if (summary.visibility === 'private' && expectedVisibility !== 'private' && !password.trim()) {
      res.status(403).json({
        error: 'This is a private room. Enter the room password to join.',
        visibility: 'private',
        roomName: summary.roomName,
      });
      return;
    }
    if (summary.visibility === 'private' && !room.verifyPassword(password)) {
      res.status(403).json({
        error: 'Incorrect room password.',
        visibility: 'private',
        roomName: summary.roomName,
      });
      return;
    }
    if (asSpectator) {
      if (summary.maxSpectators <= 0) {
        res.status(403).json({ error: 'Spectators are disabled by the room owner.' });
        return;
      }
      if (summary.spectatorCount >= summary.maxSpectators) {
        res.status(403).json({ error: `Spectator seats are full (${summary.maxSpectators}/${summary.maxSpectators}).` });
        return;
      }
    } else {
      if (summary.phase !== 'lobby') {
        res.status(409).json({
          error:
            summary.maxSpectators > summary.spectatorCount
              ? 'Game already in progress. Use the Spectator button to watch.'
              : 'Game already in progress and spectators are full.',
        });
        return;
      }
      if (summary.playerCount >= summary.maxPlayers) {
        res.status(409).json({
          error:
            summary.maxSpectators > summary.spectatorCount
              ? `Room is full (${summary.playerCount}/${summary.maxPlayers}). Use Spectator to watch.`
              : `Room is full (${summary.playerCount}/${summary.maxPlayers}).`,
        });
        return;
      }
    }

    res.json({ ok: true, summary });
  });

  // WebRTC ICE server config (Google STUN + optional TURN from server env variables)
  app.get('/api/turn-config', (_req, res) => {
    const iceServers: Array<{ urls: string | string[]; username?: string; credential?: string }> = [
      {
        urls: [
          'stun:stun.l.google.com:19302',
          'stun:stun1.l.google.com:19302',
          'stun:stun2.l.google.com:19302',
        ],
      },
    ];
    if (process.env.TURN_URLS && process.env.TURN_USERNAME && process.env.TURN_CREDENTIAL) {
      iceServers.push({
        urls: process.env.TURN_URLS.split(',').map((s) => s.trim()).filter(Boolean),
        username: process.env.TURN_USERNAME,
        credential: process.env.TURN_CREDENTIAL,
      });
    }
    res.json({ iceServers });
  });

  // --- HTTP & WebSocket Server ---
  const server = http.createServer(app);
  const wss = new WebSocketServer({ noServer: true });

  server.on('upgrade', (request, socket, head) => {
    try {
      const url = new URL(request.url || '/', `http://${request.headers.host || 'localhost'}`);
      const match = url.pathname.match(/^\/ws\/room\/([A-Za-z0-9]{6})$/);
      if (!match) {
        socket.destroy();
        return;
      }
      const roomCode = match[1].toUpperCase();
      wss.handleUpgrade(request, socket, head, (ws) => {
        wss.emit('connection', ws, request, roomCode);
      });
    } catch {
      socket.destroy();
    }
  });

  wss.on('connection', (ws: WebSocket, _request: http.IncomingMessage, roomCode: string) => {
    const room = rooms.get(roomCode);
    if (!room) {
      ws.send(JSON.stringify({ event: 'join_error', payload: { message: 'Room not found or has closed.' } }));
      ws.close(4004, 'Room not found');
      return;
    }
    let joinedPlayerId: string | null = null;

    ws.on('message', (raw: RawData) => {
      try {
        const parsed = JSON.parse(String(raw));
        if (!parsed || typeof parsed.event !== 'string') return;
        const payload = (parsed.payload && typeof parsed.payload === 'object' ? parsed.payload : {}) as Record<
          string,
          unknown
        >;

        if (parsed.event === 'join_room') {
          const result = room.handleJoin(ws, {
            playerId: typeof payload.playerId === 'string' ? payload.playerId : undefined,
            name: String(payload.name ?? 'Player'),
            avatarColor: String(payload.avatarColor ?? '#D72600'),
            asSpectator: Boolean(payload.asSpectator),
            visibility: payload.visibility === 'private' ? 'private' : payload.visibility === 'public' ? 'public' : undefined,
            password: typeof payload.password === 'string' ? payload.password : undefined,
            isCreator: Boolean(payload.isCreator),
          });
          if (!result.ok) {
            ws.send(JSON.stringify({ event: 'join_error', payload: { message: result.error } }));
            ws.close(4003, 'Join rejected');
            return;
          }
          joinedPlayerId = result.playerId;
          return;
        }

        if (!joinedPlayerId) return;

        if (parsed.event === 'leave_room') {
          const leavingId = joinedPlayerId;
          joinedPlayerId = null;
          room.handleLeave(leavingId);
          return;
        }

        if (parsed.event === 'ping') {
          ws.send(JSON.stringify({ event: 'pong', payload: { ts: Date.now() } }));
          return;
        }

        room.handleMessage(joinedPlayerId, parsed.event, payload);
      } catch {
        // Ignore malformed packets
      }
    });

    ws.on('close', () => {
      if (joinedPlayerId) {
        room.handleDisconnect(joinedPlayerId);
      }
    });
  });

  // --- Vite Dev Middleware / Static Production Assets ---
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`UNO Arena server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();
