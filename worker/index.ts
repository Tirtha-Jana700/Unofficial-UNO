import { randomHex, randomInt } from '../server/crypto.ts';
import { UnoRoom, type RoomInitOptions, type RoomSocket } from '../server/room.ts';
import type { OpenRoomSummary } from '../src/shared/types.ts';

// Minimal self-contained Cloudflare Workers / Durable Objects runtime types
// (keeps strict `tsc --noEmit` compatible with Vite's DOM lib without global collisions)
interface CfWebSocket {
  accept(): void;
  send(message: string | ArrayBuffer | ArrayBufferView): void;
  close(code?: number, reason?: string): void;
  addEventListener(type: 'message', listener: (event: { data: string | ArrayBuffer }) => void): void;
  addEventListener(type: 'close' | 'error', listener: () => void): void;
}

interface CfWebSocketPairConstructor {
  new (): { 0: CfWebSocket; 1: CfWebSocket };
}

interface CfResponseInit extends ResponseInit {
  webSocket?: CfWebSocket;
}

interface CfDurableObjectStorage {
  get<T = unknown>(key: string): Promise<T | undefined>;
  put<T>(key: string, value: T): Promise<void>;
  delete(key: string): Promise<boolean>;
}

interface CfDurableObjectState {
  readonly storage: CfDurableObjectStorage;
  waitUntil(promise: Promise<unknown>): void;
}

interface CfDurableObjectStub {
  fetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response>;
}

interface CfDurableObjectNamespace {
  idFromName(name: string): unknown;
  get(id: unknown): CfDurableObjectStub;
}

interface CfFetcher {
  fetch(request: Request): Promise<Response>;
}

export interface Env {
  UNO_ROOM: CfDurableObjectNamespace;
  ROOM_DIRECTORY: CfDurableObjectNamespace;
  ASSETS?: CfFetcher;
  TURN_URLS?: string;
  TURN_USERNAME?: string;
  TURN_CREDENTIAL?: string;
}

const ROOM_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const DIRECTORY_STALE_MS = 30 * 60 * 1000;
const EMPTY_CREATED_ROOM_TTL_MS = 120 * 1000;

function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
    },
  });
}

function normalizeRoomCode(raw: string): string {
  return raw.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
}

async function readJsonBody(request: Request): Promise<Record<string, unknown>> {
  try {
    const parsed = await request.json();
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

/**
 * Global Durable Object tracking active open rooms for `/api/rooms` discovery
 * and guaranteeing unique 6-character room code allocation across the edge.
 */
export class RoomDirectoryDO {
  private readonly state: CfDurableObjectState;
  private entries: Map<string, { summary: OpenRoomSummary; updatedAt: number }> | null = null;
  private issuedCodes = new Set<string>();

  constructor(state: CfDurableObjectState) {
    this.state = state;
  }

  private async loadEntries(): Promise<Map<string, { summary: OpenRoomSummary; updatedAt: number }>> {
    if (this.entries) return this.entries;
    const stored = await this.state.storage.get<Array<[string, { summary: OpenRoomSummary; updatedAt: number }]>>(
      'rooms_v1'
    );
    this.entries = new Map(Array.isArray(stored) ? stored : []);
    this.pruneStale();
    return this.entries;
  }

  private pruneStale(): boolean {
    if (!this.entries) return false;
    const now = Date.now();
    let changed = false;
    for (const [code, item] of this.entries) {
      if (now - item.updatedAt > DIRECTORY_STALE_MS) {
        this.entries.delete(code);
        changed = true;
      }
    }
    return changed;
  }

  private persistEntries(): void {
    if (!this.entries) return;
    const snapshot = Array.from(this.entries.entries());
    this.state.waitUntil(this.state.storage.put('rooms_v1', snapshot).catch(() => {}));
  }

  private allocateCode(activeMap: Map<string, { summary: OpenRoomSummary; updatedAt: number }>): string {
    for (let attempt = 0; attempt < 40; attempt++) {
      let code = '';
      for (let i = 0; i < 6; i++) {
        code += ROOM_ALPHABET[randomInt(0, ROOM_ALPHABET.length)];
      }
      if (!activeMap.has(code) && !this.issuedCodes.has(code)) {
        this.issuedCodes.add(code);
        if (this.issuedCodes.size > 5000) {
          const first = this.issuedCodes.values().next().value;
          if (first) this.issuedCodes.delete(first);
        }
        return code;
      }
    }
    const fallback = randomHex(3).toUpperCase();
    this.issuedCodes.add(fallback);
    return fallback;
  }

  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);
    const activeMap = await this.loadEntries();

    if (request.method === 'GET' && url.pathname === '/rooms') {
      if (this.pruneStale()) {
        this.persistEntries();
      }
      const rooms = Array.from(activeMap.values())
        .map((item) => item.summary)
        .filter((summary) => summary.playerCount > 0 || summary.spectatorCount > 0)
        .sort((a, b) => {
          const aJoinable = a.phase === 'lobby' && a.playerCount < a.maxPlayers ? 0 : 1;
          const bJoinable = b.phase === 'lobby' && b.playerCount < b.maxPlayers ? 0 : 1;
          if (aJoinable !== bJoinable) return aJoinable - bJoinable;
          return b.playerCount - a.playerCount;
        });
      return jsonResponse({ rooms });
    }

    if (request.method === 'POST' && url.pathname === '/allocate-code') {
      const code = this.allocateCode(activeMap);
      return jsonResponse({ code });
    }

    if (request.method === 'POST' && url.pathname === '/upsert') {
      const body = await readJsonBody(request);
      const summary = body.summary as OpenRoomSummary | undefined;
      if (summary && typeof summary.code === 'string' && summary.code.length === 6) {
        activeMap.set(summary.code, { summary, updatedAt: Date.now() });
        this.persistEntries();
      }
      return jsonResponse({ ok: true });
    }

    if (request.method === 'POST' && url.pathname === '/remove') {
      const body = await readJsonBody(request);
      const code = normalizeRoomCode(String(body.code ?? ''));
      if (code && activeMap.delete(code)) {
        this.persistEntries();
      }
      return jsonResponse({ ok: true });
    }

    return jsonResponse({ error: 'Not found' }, 404);
  }
}

/**
 * Per-room Durable Object hosting an authoritative `UnoRoom` instance and
 * all live WebSocket connections for that 6-character room code.
 */
export class UnoRoomDO {
  private readonly state: CfDurableObjectState;
  private readonly env: Env;
  private room: UnoRoom | null = null;
  private idleCreationTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(state: CfDurableObjectState, env: Env) {
    this.state = state;
    this.env = env;
  }

  private clearIdleCreationTimer(): void {
    if (this.idleCreationTimer) {
      clearTimeout(this.idleCreationTimer);
      this.idleCreationTimer = null;
    }
  }

  private getDirectoryStub(): CfDurableObjectStub {
    const id = this.env.ROOM_DIRECTORY.idFromName('global');
    return this.env.ROOM_DIRECTORY.get(id);
  }

  private syncDirectoryUpsert(summary: OpenRoomSummary): void {
    const stub = this.getDirectoryStub();
    this.state.waitUntil(
      stub
        .fetch('https://directory.internal/upsert', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ summary }),
        })
        .catch(() => {})
    );
  }

  private syncDirectoryRemove(code: string): void {
    const stub = this.getDirectoryStub();
    this.state.waitUntil(
      stub
        .fetch('https://directory.internal/remove', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ code }),
        })
        .catch(() => {})
    );
  }

  private createSocketAdapter(serverWs: CfWebSocket): {
    socket: RoomSocket;
    markClosed: () => void;
  } {
    let isOpen = true;
    const socket: RoomSocket = {
      get readyState() {
        return isOpen ? 1 : 3;
      },
      send(data: string) {
        if (!isOpen) return;
        try {
          serverWs.send(data);
        } catch {
          isOpen = false;
        }
      },
      close(code?: number, reason?: string) {
        if (!isOpen) return;
        isOpen = false;
        try {
          serverWs.close(code, reason);
        } catch {
          // Ignore close errors on already-closed sockets
        }
      },
    };
    return {
      socket,
      markClosed: () => {
        isOpen = false;
      },
    };
  }

  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);

    // Initialize a new room inside this Durable Object
    if (request.method === 'POST' && url.pathname === '/init') {
      const body = await readJsonBody(request);
      const code = normalizeRoomCode(String(body.code ?? ''));
      if (code.length !== 6) {
        return jsonResponse({ error: 'Invalid room code.' }, 400);
      }
      const options: RoomInitOptions = {
        visibility: body.visibility === 'private' ? 'private' : 'public',
        roomName: typeof body.roomName === 'string' ? body.roomName : '',
        password: typeof body.password === 'string' ? body.password : '',
        gameMode: body.gameMode === 'no_mercy' || body.gameMode === 'flip' ? body.gameMode : 'classic',
        maxPlayers: typeof body.maxPlayers === 'number' ? body.maxPlayers : 4,
        maxSpectators: typeof body.maxSpectators === 'number' ? body.maxSpectators : 4,
      };

      this.clearIdleCreationTimer();
      this.room = new UnoRoom(
        code,
        (emptyCode) => {
          this.clearIdleCreationTimer();
          this.room = null;
          this.syncDirectoryRemove(emptyCode);
        },
        options,
        (summary) => {
          this.syncDirectoryUpsert(summary);
        }
      );

      // Auto-clean abandoned newly created rooms if nobody joins within 2 minutes
      this.idleCreationTimer = setTimeout(() => {
        this.idleCreationTimer = null;
        if (this.room && this.room.isEmpty()) {
          const expiredCode = this.room.code;
          this.room = null;
          this.syncDirectoryRemove(expiredCode);
        }
      }, EMPTY_CREATED_ROOM_TTL_MS);

      return jsonResponse({ ok: true, summary: this.room.getSummary() });
    }

    // Room metadata lookup
    if (request.method === 'GET' && url.pathname === '/summary') {
      if (!this.room) {
        return jsonResponse({ error: 'Room not found. Check the 6-character code.' }, 404);
      }
      return jsonResponse(this.room.getSummary());
    }

    // Verify visibility, password, phase, and capacity before opening WebSocket
    if (request.method === 'POST' && url.pathname === '/verify') {
      if (!this.room) {
        return jsonResponse({ error: 'Room not found. Check the 6-character code.' }, 404);
      }
      const body = await readJsonBody(request);
      const summary = this.room.getSummary();
      const expectedVisibility = body.visibility === 'private' ? 'private' : 'public';
      const password = String(body.password ?? '');
      const asSpectator = Boolean(body.asSpectator);

      if (summary.visibility === 'private' && expectedVisibility !== 'private' && !password.trim()) {
        return jsonResponse(
          {
            error: 'This is a private room. Enter the room password to join.',
            visibility: 'private',
            roomName: summary.roomName,
          },
          403
        );
      }
      if (summary.visibility === 'private' && !this.room.verifyPassword(password)) {
        return jsonResponse(
          {
            error: 'Incorrect room password.',
            visibility: 'private',
            roomName: summary.roomName,
          },
          403
        );
      }
      if (asSpectator) {
        if (summary.maxSpectators <= 0) {
          return jsonResponse({ error: 'Spectators are disabled by the room owner.' }, 403);
        }
        if (summary.spectatorCount >= summary.maxSpectators) {
          return jsonResponse(
            { error: `Spectator seats are full (${summary.maxSpectators}/${summary.maxSpectators}).` },
            403
          );
        }
      } else {
        if (summary.phase !== 'lobby') {
          return jsonResponse(
            {
              error:
                summary.maxSpectators > summary.spectatorCount
                  ? 'Game already in progress. Use the Spectator button to watch.'
                  : 'Game already in progress and spectators are full.',
            },
            409
          );
        }
        if (summary.playerCount >= summary.maxPlayers) {
          return jsonResponse(
            {
              error:
                summary.maxSpectators > summary.spectatorCount
                  ? `Room is full (${summary.playerCount}/${summary.maxPlayers}). Use Spectator to watch.`
                  : `Room is full (${summary.playerCount}/${summary.maxPlayers}).`,
            },
            409
          );
        }
      }

      return jsonResponse({ ok: true, summary });
    }

    // Live WebSocket upgrade for room gameplay, chat, and voice signaling
    if (request.headers.get('Upgrade')?.toLowerCase() === 'websocket') {
      const PairCtor = (globalThis as unknown as { WebSocketPair: CfWebSocketPairConstructor }).WebSocketPair;
      const pair = new PairCtor();
      const clientWs = pair[0];
      const serverWs = pair[1];
      serverWs.accept();

      if (!this.room) {
        try {
          serverWs.send(JSON.stringify({ event: 'join_error', payload: { message: 'Room not found or has closed.' } }));
          serverWs.close(4004, 'Room not found');
        } catch {
          // Ignore close errors
        }
        return new Response(null, { status: 101, webSocket: clientWs } as CfResponseInit);
      }

      const activeRoom = this.room;
      const { socket, markClosed } = this.createSocketAdapter(serverWs);
      let joinedPlayerId: string | null = null;
      let disconnectedHandled = false;

      const handleSocketClosed = () => {
        markClosed();
        if (disconnectedHandled) return;
        disconnectedHandled = true;
        if (joinedPlayerId) {
          const pid = joinedPlayerId;
          joinedPlayerId = null;
          activeRoom.handleDisconnect(pid);
        }
      };

      serverWs.addEventListener('message', (evt) => {
        try {
          const text = typeof evt.data === 'string' ? evt.data : new TextDecoder().decode(evt.data);
          const parsed = JSON.parse(text);
          if (!parsed || typeof parsed.event !== 'string') return;
          const payload = (parsed.payload && typeof parsed.payload === 'object' ? parsed.payload : {}) as Record<
            string,
            unknown
          >;

          if (parsed.event === 'join_room') {
            this.clearIdleCreationTimer();
            const result = activeRoom.handleJoin(socket, {
              playerId: typeof payload.playerId === 'string' ? payload.playerId : undefined,
              name: String(payload.name ?? 'Player'),
              avatarColor: String(payload.avatarColor ?? '#D72600'),
              asSpectator: Boolean(payload.asSpectator),
              visibility:
                payload.visibility === 'private'
                  ? 'private'
                  : payload.visibility === 'public'
                  ? 'public'
                  : undefined,
              password: typeof payload.password === 'string' ? payload.password : undefined,
              isCreator: Boolean(payload.isCreator),
            });
            if (!result.ok) {
              socket.send(JSON.stringify({ event: 'join_error', payload: { message: result.error } }));
              socket.close(4003, 'Join rejected');
              return;
            }
            joinedPlayerId = result.playerId;
            return;
          }

          if (!joinedPlayerId) return;

          if (parsed.event === 'leave_room') {
            const leavingId = joinedPlayerId;
            joinedPlayerId = null;
            disconnectedHandled = true;
            activeRoom.handleLeave(leavingId);
            return;
          }

          if (parsed.event === 'ping') {
            socket.send(JSON.stringify({ event: 'pong', payload: { ts: Date.now() } }));
            return;
          }

          activeRoom.handleMessage(joinedPlayerId, parsed.event, payload);
        } catch {
          // Ignore malformed packets
        }
      });

      serverWs.addEventListener('close', handleSocketClosed);
      serverWs.addEventListener('error', handleSocketClosed);

      return new Response(null, { status: 101, webSocket: clientWs } as CfResponseInit);
    }

    return jsonResponse({ error: 'Not found' }, 404);
  }
}

function getRoomStub(env: Env, code: string): CfDurableObjectStub {
  const id = env.UNO_ROOM.idFromName(code);
  return env.UNO_ROOM.get(id);
}

function getDirectoryStub(env: Env): CfDurableObjectStub {
  const id = env.ROOM_DIRECTORY.idFromName('global');
  return env.ROOM_DIRECTORY.get(id);
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    const { pathname } = url;

    // --- WebSocket room route: /ws/room/:code ---
    const wsMatch = pathname.match(/^\/ws\/room\/([A-Za-z0-9]{6})$/);
    if (wsMatch) {
      if (request.headers.get('Upgrade')?.toLowerCase() !== 'websocket') {
        return new Response('Expected WebSocket upgrade', { status: 426 });
      }
      const code = wsMatch[1].toUpperCase();
      return getRoomStub(env, code).fetch(request);
    }

    // --- REST API: List & create rooms ---
    if (pathname === '/api/rooms') {
      if (request.method === 'GET') {
        return getDirectoryStub(env).fetch('https://directory.internal/rooms');
      }

      if (request.method === 'POST') {
        const body = await readJsonBody(request);
        const visibility = body.visibility === 'private' ? 'private' : 'public';
        const roomName = String(body.roomName ?? '').trim().slice(0, 32);
        const password = String(body.password ?? '').trim().slice(0, 48);
        const gameMode = body.gameMode === 'no_mercy' || body.gameMode === 'flip' ? body.gameMode : 'classic';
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
            return jsonResponse({ error: 'Private rooms require a room name (at least 2 characters).' }, 400);
          }
          if (password.length < 3) {
            return jsonResponse({ error: 'Private rooms require a password (at least 3 characters).' }, 400);
          }
        }

        const allocRes = await getDirectoryStub(env).fetch('https://directory.internal/allocate-code', {
          method: 'POST',
        });
        const allocData = (await allocRes.json()) as { code: string };
        const code = normalizeRoomCode(allocData.code);

        const initRes = await getRoomStub(env, code).fetch('https://room.internal/init', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({
            code,
            visibility,
            roomName,
            password,
            gameMode,
            maxPlayers,
            maxSpectators,
          }),
        });

        if (!initRes.ok) {
          return jsonResponse({ error: 'Could not initialize room. Please try again.' }, 500);
        }

        return jsonResponse({ code, visibility, roomName, gameMode, maxPlayers, maxSpectators });
      }
    }

    // --- REST API: Verify room access before WebSocket ---
    const verifyMatch = pathname.match(/^\/api\/rooms\/([^/]+)\/verify$/);
    if (verifyMatch && request.method === 'POST') {
      const code = normalizeRoomCode(decodeURIComponent(verifyMatch[1]));
      if (code.length !== 6) {
        return jsonResponse({ error: 'Room code must be 6 characters.' }, 400);
      }
      const body = await readJsonBody(request);
      return getRoomStub(env, code).fetch('https://room.internal/verify', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
      });
    }

    // --- REST API: Inspect room summary ---
    const roomMatch = pathname.match(/^\/api\/rooms\/([^/]+)$/);
    if (roomMatch && request.method === 'GET') {
      const code = normalizeRoomCode(decodeURIComponent(roomMatch[1]));
      if (code.length !== 6) {
        return jsonResponse({ error: 'Room code must be 6 characters.' }, 400);
      }
      return getRoomStub(env, code).fetch('https://room.internal/summary');
    }

    // --- REST API: WebRTC STUN / optional TURN config ---
    if (pathname === '/api/turn-config' && request.method === 'GET') {
      const iceServers: Array<{ urls: string | string[]; username?: string; credential?: string }> = [
        {
          urls: [
            'stun:stun.l.google.com:19302',
            'stun:stun1.l.google.com:19302',
            'stun:stun2.l.google.com:19302',
          ],
        },
      ];
      if (env.TURN_URLS && env.TURN_USERNAME && env.TURN_CREDENTIAL) {
        iceServers.push({
          urls: env.TURN_URLS.split(',')
            .map((s) => s.trim())
            .filter(Boolean),
          username: env.TURN_USERNAME,
          credential: env.TURN_CREDENTIAL,
        });
      }
      return jsonResponse({ iceServers });
    }

    // Unknown API path
    if (pathname.startsWith('/api/')) {
      return jsonResponse({ error: 'Not found' }, 404);
    }

    // Static SPA assets served by Cloudflare Workers Static Assets
    if (env.ASSETS) {
      return env.ASSETS.fetch(request);
    }

    return new Response('Not found', { status: 404 });
  },
};
