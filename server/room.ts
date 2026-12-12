import {
  hashRoomPassword,
  randomHex,
  randomInt,
  randomUUID,
  timingSafeEqualBytes,
} from './crypto.ts';
import {
  AVATAR_COLORS,
  DARK_COLORS,
  DEFAULT_ROOM_SETTINGS,
  LIGHT_COLORS,
  sortUnoHand,
  type ActiveColor,
  type Card,
  type ChallengeCardValue,
  type ClientRoomState,
  type FlipSide,
  type GameLogEntry,
  type GameMode,
  type GamePhase,
  type OpenRoomSummary,
  type PlayerPublic,
  type RoomSettings,
  type RoomVisibility,
  type RoundSummary,
} from '../src/shared/types.ts';
import { RoomChatManager } from './chat.ts';
import { createDeckForMode, flipCardFace, shuffleDeck, sumHandPoints } from './deck.ts';
import {
  canJumpIn,
  canPlayCard,
  getDrawCardMagnitude,
  getNextIndex,
  handHasMatchingColor,
  isValidColorForSide,
} from './rules.ts';

const MAX_PLAYERS = 10;
const MAX_SPECTATORS = 10;
const MERCY_LIMIT = 25;
const RECONNECT_HOLD_MS = 60_000;
const MAX_GAME_LOG = 80;
const ALLOWED_EMOJIS = new Set(['🔥', '😂', '😱', '👏', '💀', '❤️', '😤', '🎉']);

export interface RoomSocket {
  readonly readyState: number;
  send(data: string): void;
  close(code?: number, reason?: string): void;
}

interface InternalPlayer {
  id: string;
  name: string;
  avatarColor: string;
  username: string | null;
  isHost: boolean;
  isSpectator: boolean;
  isBot: boolean;
  connected: boolean;
  hasLeft: boolean;
  eliminated: boolean;
  disconnectDeadline: number | null;
  disconnectTimer: ReturnType<typeof setTimeout> | null;
  hand: Card[];
  score: number;
  calledUno: boolean;
  vulnerableUno: boolean;
  inVoice: boolean;
  voiceMuted: boolean;
  hostMuted: boolean;
  ws: RoomSocket | null;
  lastReactionAt: number;
}

interface InternalChallenge {
  challengerId: string;
  offenderId: string;
  offenderName: string;
  cardValue: ChallengeCardValue;
  chosenColor: ActiveColor;
  previousColor: ActiveColor;
  offenderHadMatchingColor: boolean;
}

export interface RoomInitOptions {
  maxPlayers?: number;
  maxSpectators?: number;
  gameMode?: GameMode;
  visibility?: RoomVisibility;
  roomName?: string;
  password?: string;
}

function sanitizeCardForClient(card: Card): Card {
  return {
    id: card.id,
    color: card.color,
    value: card.value,
  };
}

export class UnoRoom {
  public readonly code: string;
  private phase: GamePhase = 'lobby';
  private flipSide: FlipSide = 'light';
  private settings: RoomSettings = {
    ...DEFAULT_ROOM_SETTINGS,
    houseRules: { ...DEFAULT_ROOM_SETTINGS.houseRules },
  };
  private passwordSalt: string | null = null;
  private passwordHash: Uint8Array | null = null;

  private players: InternalPlayer[] = [];
  private spectators: InternalPlayer[] = [];
  private drawPile: Card[] = [];
  private discardPile: Card[] = [];
  private mercySetAsidePile: Card[] = [];
  private activeColor: ActiveColor | null = null;
  private direction: 1 | -1 = 1;
  private currentTurnIndex = 0;
  private turnDeadline: number | null = null;
  private gameStartAt: number | null = null;
  private actionLockUntil: number | null = null;
  private countdownTimer: ReturnType<typeof setTimeout> | null = null;
  private turnTimer: ReturnType<typeof setTimeout> | null = null;
  private botTimer: ReturnType<typeof setTimeout> | null = null;
  private autoDrawTimer: ReturnType<typeof setTimeout> | null = null;
  private pendingDrawCount = 0;
  private drawnPlayableCardId: string | null = null;
  private pendingStartWildPlayerId: string | null = null;
  private pendingFlipWildPlayerId: string | null = null;
  private pendingRoulettePlayerId: string | null = null;
  private pendingChallenge: InternalChallenge | null = null;
  private pendingSwapPlayerId: string | null = null;
  private roundNumber = 0;
  private roundSummary: RoundSummary | null = null;
  private matchWinner: { playerId: string; name: string; totalScore: number } | null = null;
  private chat = new RoomChatManager();
  private gameLog: GameLogEntry[] = [];
  private onEmptyCallback: (code: string) => void;
  private onSummaryChangeCallback?: (summary: OpenRoomSummary) => void;

  constructor(
    code: string,
    onEmpty: (code: string) => void,
    options: RoomInitOptions = {},
    onSummaryChange?: (summary: OpenRoomSummary) => void
  ) {
    this.code = code;
    this.onEmptyCallback = onEmpty;
    this.onSummaryChangeCallback = onSummaryChange;

    if (typeof options.maxPlayers === 'number' && Number.isFinite(options.maxPlayers)) {
      this.settings.maxPlayers = Math.max(2, Math.min(MAX_PLAYERS, Math.floor(options.maxPlayers)));
    }
    if (typeof options.maxSpectators === 'number' && Number.isFinite(options.maxSpectators)) {
      this.settings.maxSpectators = Math.max(0, Math.min(MAX_SPECTATORS, Math.floor(options.maxSpectators)));
    }
    if (options.gameMode === 'classic' || options.gameMode === 'no_mercy' || options.gameMode === 'flip') {
      this.settings.gameMode = options.gameMode;
    }
    const cleanName = String(options.roomName ?? '').trim().slice(0, 32);
    this.settings.roomName = cleanName;

    if (options.visibility === 'private') {
      const cleanPass = String(options.password ?? '').trim();
      if (cleanPass.length >= 1) {
        this.settings.visibility = 'private';
        this.passwordSalt = randomHex(16);
        this.passwordHash = hashRoomPassword(cleanPass, this.passwordSalt);
      }
    }
  }

  public isEmpty(): boolean {
    const activeHumanPlayers = this.players.filter(
      (p) => !p.isBot && !p.hasLeft && (p.connected || p.disconnectDeadline !== null)
    );
    const activeHumanSpectators = this.spectators.filter((s) => s.connected);
    return activeHumanPlayers.length === 0 && activeHumanSpectators.length === 0;
  }

  public getSummary(): OpenRoomSummary {
    const host = this.players.find((p) => p.isHost && !p.hasLeft) ?? this.players.find((p) => !p.hasLeft);
    const seatedCount = this.players.filter((p) => !p.hasLeft).length;
    return {
      code: this.code,
      roomName: this.settings.roomName || `${host?.name ?? 'UNO'}'s Room`,
      visibility: this.settings.visibility,
      gameMode: this.settings.gameMode,
      phase: this.phase,
      playerCount: seatedCount,
      maxPlayers: this.settings.maxPlayers,
      spectatorCount: this.spectators.length,
      maxSpectators: this.settings.maxSpectators,
      hostName: host?.name ?? 'Host',
      scoreMode: this.settings.scoreMode,
    };
  }

  public verifyPassword(candidate: string): boolean {
    if (this.settings.visibility !== 'private' || !this.passwordHash || !this.passwordSalt) {
      return true;
    }
    const clean = String(candidate ?? '').trim();
    if (!clean) return false;
    const derived = hashRoomPassword(clean, this.passwordSalt);
    if (derived.length !== this.passwordHash.length) return false;
    return timingSafeEqualBytes(derived, this.passwordHash);
  }

  private getActivePlayers(): InternalPlayer[] {
    return this.players.filter((p) => !p.hasLeft && !p.eliminated);
  }

  private isSeatInactive = (idx: number): boolean => {
    const p = this.players[idx];
    return !p || p.hasLeft || p.eliminated;
  };

  private getSideColors(): ActiveColor[] {
    return this.flipSide === 'dark' ? [...DARK_COLORS] : [...LIGHT_COLORS];
  }

  private findMember(playerId: string): InternalPlayer | undefined {
    return this.players.find((p) => p.id === playerId) ?? this.spectators.find((s) => s.id === playerId);
  }

  private addLog(text: string, color?: ActiveColor): void {
    this.gameLog.push({
      id: randomUUID(),
      text,
      timestamp: Date.now(),
      color,
    });
    if (this.gameLog.length > MAX_GAME_LOG) {
      this.gameLog.splice(0, this.gameLog.length - MAX_GAME_LOG);
    }
  }

  private sendTo(ws: RoomSocket | null, event: string, payload: unknown): void {
    if (ws && ws.readyState === 1) {
      ws.send(JSON.stringify({ event, payload }));
    }
  }

  /**
   * Broadcasts an event to room members.
   * When `includeSpectators` is false (e.g. chat, emojis, voice), spectators NEVER receive the packet.
   */
  private broadcastEvent(event: string, payload: unknown, excludeId?: string, includeSpectators = true): void {
    const targets = includeSpectators ? [...this.players, ...this.spectators] : [...this.players];
    const encoded = JSON.stringify({ event, payload });
    for (const member of targets) {
      if (member.id === excludeId || member.hasLeft) continue;
      if (member.ws && member.ws.readyState === 1) {
        member.ws.send(encoded);
      }
    }
  }

  private toPublicPlayer(p: InternalPlayer): PlayerPublic {
    return {
      id: p.id,
      name: p.name,
      avatarColor: p.avatarColor,
      username: p.username,
      isHost: p.isHost,
      isSpectator: p.isSpectator,
      isBot: p.isBot,
      connected: p.connected,
      hasLeft: p.hasLeft,
      eliminated: p.eliminated,
      disconnectDeadline: p.disconnectDeadline,
      cardCount: p.hand.length,
      score: p.score,
      calledUno: p.calledUno,
      vulnerableUno: p.vulnerableUno,
      inVoice: p.inVoice,
      voiceMuted: p.voiceMuted,
      hostMuted: p.hostMuted,
    };
  }

  private buildStateFor(viewerId: string): ClientRoomState {
    const rawTop = this.discardPile.length > 0 ? this.discardPile[this.discardPile.length - 1] : null;
    const topCard = rawTop ? sanitizeCardForClient(rawTop) : null;
    const currentTurnPlayer = this.players[this.currentTurnIndex] ?? null;
    const viewer = this.players.find((p) => p.id === viewerId && !p.hasLeft);
    const isSpectator = !viewer;

    const playableCardIds: string[] = [];
    const jumpInCardIds: string[] = [];

    const isPreGameCountdown = Boolean(this.gameStartAt && Date.now() < this.gameStartAt);
    if (this.phase === 'playing' && !isPreGameCountdown && viewer && !viewer.isSpectator && !viewer.eliminated) {
      const isMyTurn = currentTurnPlayer?.id === viewer.id;
      const blockedByPrompt =
        Boolean(this.pendingChallenge) ||
        Boolean(this.pendingSwapPlayerId) ||
        Boolean(this.pendingStartWildPlayerId) ||
        Boolean(this.pendingFlipWildPlayerId) ||
        Boolean(this.pendingRoulettePlayerId);

      if (isMyTurn && !blockedByPrompt) {
        for (const card of viewer.hand) {
          if (this.drawnPlayableCardId && card.id !== this.drawnPlayableCardId) continue;
          if (
            canPlayCard(
              card,
              rawTop,
              this.activeColor,
              this.pendingDrawCount,
              this.settings.houseRules,
              this.settings.gameMode
            )
          ) {
            playableCardIds.push(card.id);
          }
        }
      } else if (!isMyTurn && this.settings.houseRules.jumpIn && this.settings.gameMode === 'classic') {
        for (const card of viewer.hand) {
          if (
            canJumpIn(
              card,
              rawTop,
              this.pendingDrawCount,
              Boolean(this.pendingChallenge),
              Boolean(this.pendingSwapPlayerId),
              Boolean(this.pendingStartWildPlayerId || this.pendingFlipWildPlayerId || this.pendingRoulettePlayerId),
              this.settings.houseRules
            )
          ) {
            jumpInCardIds.push(card.id);
          }
        }
      } else if (
        this.pendingChallenge &&
        this.pendingChallenge.cardValue === 'wild4' &&
        this.pendingChallenge.challengerId === viewer.id &&
        this.settings.houseRules.stacking
      ) {
        for (const card of viewer.hand) {
          if (card.value === 'wild4') {
            playableCardIds.push(card.id);
          }
        }
      }
    }

    // Spectators get ZERO chat or voice access
    const voicePeers = isSpectator ? [] : this.players.filter((m) => m.inVoice && !m.hasLeft).map((m) => m.id);

    return {
      roomCode: this.code,
      phase: this.phase,
      settings: this.settings,
      flipSide: this.flipSide,
      players: this.players.map((p) => this.toPublicPlayer(p)),
      spectators: this.spectators.map((s) => this.toPublicPlayer(s)),
      myId: viewerId,
      myHand: viewer ? viewer.hand.map(sanitizeCardForClient) : [],
      playableCardIds,
      jumpInCardIds,
      topCard,
      recentDiscardCards: this.discardPile.slice(-4).map(sanitizeCardForClient),
      activeColor: this.activeColor,
      direction: this.direction,
      currentTurnPlayerId: currentTurnPlayer && !currentTurnPlayer.hasLeft && !currentTurnPlayer.eliminated ? currentTurnPlayer.id : null,
      turnDeadline: this.turnDeadline,
      gameStartAt: this.gameStartAt,
      actionLockUntil: this.actionLockUntil,
      drawPileCount: this.drawPile.length,
      discardPileCount: this.discardPile.length,
      pendingDrawCount: this.pendingDrawCount,
      drawnPlayableCardId: currentTurnPlayer?.id === viewerId ? this.drawnPlayableCardId : null,
      pendingStartWildPlayerId: this.pendingStartWildPlayerId,
      pendingFlipWildPlayerId: this.pendingFlipWildPlayerId,
      pendingRoulettePlayerId: this.pendingRoulettePlayerId,
      pendingChallenge: this.pendingChallenge
        ? {
            challengerId: this.pendingChallenge.challengerId,
            offenderId: this.pendingChallenge.offenderId,
            offenderName: this.pendingChallenge.offenderName,
            cardValue: this.pendingChallenge.cardValue,
            chosenColor: this.pendingChallenge.chosenColor,
            previousColor: this.pendingChallenge.previousColor,
          }
        : null,
      pendingSwapPlayerId: this.pendingSwapPlayerId,
      roundNumber: this.roundNumber,
      roundSummary: this.roundSummary,
      matchWinner: this.matchWinner,
      chat: isSpectator ? [] : this.chat.getHistory(),
      gameLog: this.gameLog,
      voicePeers,
    };
  }

  public broadcastState(): void {
    for (const member of [...this.players, ...this.spectators]) {
      if (!member.hasLeft && member.ws && member.ws.readyState === 1) {
        this.sendTo(member.ws, 'room_state', this.buildStateFor(member.id));
      }
    }
    if (!this.isEmpty() && this.onSummaryChangeCallback) {
      this.onSummaryChangeCallback(this.getSummary());
    }
  }

  public handleJoin(
    ws: RoomSocket,
    params: {
      playerId?: string;
      name: string;
      avatarColor: string;
      asSpectator?: boolean;
      visibility?: RoomVisibility;
      password?: string;
      isCreator?: boolean;
    }
  ): { ok: true; playerId: string } | { ok: false; error: string } {
    const safeName = (String(params.name || 'Player').trim() || 'Player').slice(0, 20);
    const safeColor = /^#[0-9A-Fa-f]{6}$/.test(params.avatarColor) ? params.avatarColor : AVATAR_COLORS[0];

    // Check reconnect first if playerId already holds an active seat
    if (params.playerId) {
      const existing = this.findMember(params.playerId);
      if (existing && !existing.isBot && !existing.hasLeft) {
        if (existing.disconnectTimer) {
          clearTimeout(existing.disconnectTimer);
          existing.disconnectTimer = null;
        }
        existing.ws = ws;
        existing.connected = true;
        existing.disconnectDeadline = null;
        existing.name = safeName;
        existing.avatarColor = safeColor;
        this.chat.addSystemMessage(`${existing.name} reconnected.`);
        this.broadcastState();
        return { ok: true, playerId: existing.id };
      }
    }

    // Enforce password verification for Private rooms (Public rooms accept anyone with just the room code)
    const isFirstJoiner = this.players.length === 0 && this.spectators.length === 0;
    if (!isFirstJoiner && !params.isCreator && this.settings.visibility === 'private') {
      if (!this.verifyPassword(String(params.password ?? ''))) {
        return { ok: false, error: 'Incorrect room password. Please check and try again.' };
      }
    }

    const wantSpectator = Boolean(params.asSpectator);
    const seatedCount = this.players.filter((p) => !p.hasLeft).length;

    if (wantSpectator) {
      if (this.settings.maxSpectators <= 0) {
        return { ok: false, error: 'The room owner disabled spectators for this room.' };
      }
      if (this.spectators.length >= this.settings.maxSpectators) {
        return { ok: false, error: `Spectator seats are full (${this.settings.maxSpectators}/${this.settings.maxSpectators}).` };
      }
    } else {
      if (this.phase !== 'lobby') {
        return {
          ok: false,
          error:
            this.settings.maxSpectators > this.spectators.length
              ? 'Match already started. Use the Spectator button to watch this game.'
              : 'Match already started and spectator seats are full.',
        };
      }
      if (seatedCount >= this.settings.maxPlayers) {
        return {
          ok: false,
          error:
            this.settings.maxSpectators > this.spectators.length
              ? `Room is full (${this.settings.maxPlayers}/${this.settings.maxPlayers} players). Join as Spectator to watch.`
              : `Room is full (${this.settings.maxPlayers}/${this.settings.maxPlayers} players).`,
        };
      }
    }

    // If a player who previously left rejoins in lobby, clean up their old record
    const id = params.playerId || randomUUID();
    this.players = this.players.filter((p) => !(p.id === id && p.hasLeft));

    const newMember: InternalPlayer = {
      id,
      name: safeName,
      avatarColor: safeColor,
      username: null,
      isHost: !wantSpectator && this.players.filter((p) => !p.isBot && !p.hasLeft).length === 0,
      isSpectator: wantSpectator,
      isBot: false,
      connected: true,
      hasLeft: false,
      eliminated: false,
      disconnectDeadline: null,
      disconnectTimer: null,
      hand: [],
      score: 0,
      calledUno: false,
      vulnerableUno: false,
      inVoice: false,
      voiceMuted: false,
      hostMuted: false,
      ws,
      lastReactionAt: 0,
    };

    if (wantSpectator) {
      this.spectators.push(newMember);
      this.addLog(`${safeName} started spectating.`);
    } else {
      this.players.push(newMember);
      this.ensureHost();
      if (!this.settings.roomName) {
        this.settings.roomName = `${safeName}'s Room`;
      }
      this.chat.addSystemMessage(`${safeName} joined the table.`);
    }

    this.broadcastState();
    return { ok: true, playerId: id };
  }

  public handleDisconnect(playerId: string): void {
    const member = this.findMember(playerId);
    if (!member || member.hasLeft) return;

    member.ws = null;
    member.connected = false;

    if (member.inVoice) {
      member.inVoice = false;
      this.broadcastEvent('voice_peer_left', { playerId }, undefined, false);
    }

    if (member.isSpectator) {
      this.spectators = this.spectators.filter((s) => s.id !== playerId);
      this.broadcastState();
      this.checkEmptyCleanup();
      return;
    }

    member.disconnectDeadline = Date.now() + RECONNECT_HOLD_MS;
    this.chat.addSystemMessage(`${member.name} disconnected. Holding seat for 60s.`);
    this.broadcastState();

    member.disconnectTimer = setTimeout(() => {
      this.finalizeRemoval(playerId, 'disconnected and left the room');
    }, RECONNECT_HOLD_MS);
  }

  public handleLeave(playerId: string): void {
    this.finalizeRemoval(playerId, 'left the room');
  }

  private finalizeRemoval(playerId: string, reason: string): void {
    const specIdx = this.spectators.findIndex((s) => s.id === playerId);
    if (specIdx !== -1) {
      this.spectators.splice(specIdx, 1);
      this.broadcastState();
      this.checkEmptyCleanup();
      return;
    }

    const idx = this.players.findIndex((p) => p.id === playerId);
    if (idx === -1) return;

    const removed = this.players[idx];
    if (removed.hasLeft) return;

    if (removed.disconnectTimer) {
      clearTimeout(removed.disconnectTimer);
      removed.disconnectTimer = null;
    }
    if (removed.inVoice) {
      removed.inVoice = false;
      this.broadcastEvent('voice_peer_left', { playerId }, undefined, false);
    }

    const returnedCards = removed.hand.length;
    if (this.phase === 'playing' && returnedCards > 0) {
      this.drawPile = shuffleDeck([...this.drawPile, ...removed.hand]);
      removed.hand = [];
    }

    const wasCurrentTurn = this.phase === 'playing' && idx === this.currentTurnIndex;

    if (this.phase === 'playing') {
      // Keep profile card visible in grayed-out Left state during active game
      removed.hasLeft = true;
      removed.connected = false;
      removed.ws = null;
      removed.isHost = false;
      removed.calledUno = false;
      removed.vulnerableUno = false;
      removed.disconnectDeadline = null;
    } else {
      this.players.splice(idx, 1);
    }

    const msg =
      returnedCards > 0
        ? `${removed.name} ${reason}. ${returnedCards} ${returnedCards === 1 ? 'card was' : 'cards were'} returned to the pile.`
        : `${removed.name} ${reason}.`;
    this.chat.addSystemMessage(msg);
    this.addLog(msg);

    // Notify everyone in the room immediately
    this.broadcastEvent('player_left', {
      playerId: removed.id,
      name: removed.name,
      returnedCards,
      reason,
    });

    // Clear pending prompts tied to removed player
    if (this.pendingChallenge?.challengerId === playerId || this.pendingChallenge?.offenderId === playerId) {
      this.pendingChallenge = null;
      this.pendingDrawCount = 0;
    }
    if (this.pendingSwapPlayerId === playerId) {
      this.pendingSwapPlayerId = null;
    }
    if (this.pendingStartWildPlayerId === playerId) {
      this.pendingStartWildPlayerId = null;
      this.activeColor = this.activeColor ?? this.getSideColors()[0];
    }
    if (this.pendingFlipWildPlayerId === playerId) {
      this.pendingFlipWildPlayerId = null;
      this.activeColor = this.activeColor ?? this.getSideColors()[0];
    }
    if (this.pendingRoulettePlayerId === playerId) {
      this.pendingRoulettePlayerId = null;
      this.activeColor = this.activeColor ?? this.getSideColors()[0];
    }

    this.ensureHost();

    if (this.phase === 'playing') {
      const remainingActive = this.getActivePlayers();
      if (remainingActive.length === 1) {
        this.endRound(remainingActive[0], 'All other players left the table.');
        this.checkEmptyCleanup();
        return;
      }
      if (remainingActive.length === 0) {
        this.clearTimers();
        this.phase = 'lobby';
      } else if (wasCurrentTurn) {
        this.drawnPlayableCardId = null;
        this.currentTurnIndex = getNextIndex(idx, this.direction, this.players.length, 1, this.isSeatInactive);
        this.startTurnTimer();
      }
    }

    this.broadcastState();
    this.checkEmptyCleanup();
  }

  private ensureHost(): void {
    const hasHumanHost = this.players.some((p) => p.isHost && !p.isBot && !p.hasLeft);
    if (!hasHumanHost) {
      for (const p of this.players) p.isHost = false;
      const firstHuman = this.players.find((p) => !p.isBot && !p.hasLeft);
      if (firstHuman) {
        firstHuman.isHost = true;
      }
    }
  }

  private checkEmptyCleanup(): void {
    if (this.isEmpty()) {
      this.clearTimers();
      this.onEmptyCallback(this.code);
    }
  }

  private clearTimers(): void {
    if (this.turnTimer) {
      clearTimeout(this.turnTimer);
      this.turnTimer = null;
    }
    if (this.countdownTimer) {
      clearTimeout(this.countdownTimer);
      this.countdownTimer = null;
    }
    if (this.botTimer) {
      clearTimeout(this.botTimer);
      this.botTimer = null;
    }
    if (this.autoDrawTimer) {
      clearTimeout(this.autoDrawTimer);
      this.autoDrawTimer = null;
    }
    this.turnDeadline = null;
    this.gameStartAt = null;
    this.actionLockUntil = null;
  }

  private isActionLocked(): boolean {
    return Boolean(this.actionLockUntil && Date.now() < this.actionLockUntil);
  }

  private calcDrawAnimMs(count: number): number {
    return Math.min(2200, 650 + Math.min(Math.max(1, count), 10) * 145);
  }

  private emitCardsDrawn(
    player: InternalPlayer,
    count: number,
    prevCount: number,
    reason: 'draw' | 'auto' | 'stack' | 'penalty' | 'roulette' | 'catch' | 'timeout' | 'pass'
  ): number {
    if (count <= 0) return 0;
    const animMs = this.calcDrawAnimMs(count);
    this.broadcastEvent('cards_drawn', {
      id: randomUUID(),
      playerId: player.id,
      name: player.name,
      count,
      prevCount,
      newCount: prevCount + count,
      reason,
      animMs,
    });
    return animMs;
  }

  private emitActionEffect(
    player: InternalPlayer,
    cardValue: Card['value'],
    activeColor: ActiveColor,
    label: string,
    subtitle?: string,
    animMs = 980
  ): number {
    this.broadcastEvent('action_effect', {
      id: randomUUID(),
      playerId: player.id,
      playerName: player.name,
      cardValue,
      activeColor,
      label,
      subtitle,
      animMs,
    });
    return animMs;
  }

  public handleMessage(playerId: string, event: string, payload: Record<string, unknown>): void {
    const member = this.findMember(playerId);
    if (!member || member.hasLeft) return;

    // Strict server-side spectator isolation: spectators cannot act, chat, send emojis, or use voice
    if (member.isSpectator) {
      return;
    }

    switch (event) {
      case 'update_settings':
        this.onUpdateSettings(member, payload);
        break;
      case 'add_bot':
        this.onAddBot(member);
        break;
      case 'remove_bot':
        this.onRemoveBot(member, String(payload.targetId ?? ''));
        break;
      case 'kick_player':
        this.onKickPlayer(member, String(payload.targetId ?? ''));
        break;
      case 'start_game':
        this.onStartGame(member, false);
        break;
      case 'next_round':
        this.onStartGame(member, true);
        break;
      case 'play_again':
        this.onPlayAgain(member);
        break;
      case 'play_card':
        this.onPlayCard(member, String(payload.cardId ?? ''), payload.chosenColor as ActiveColor | undefined);
        break;
      case 'draw_card':
        this.onDrawCard(member);
        break;
      case 'pass_turn':
        this.onPassTurn(member);
        break;
      case 'choose_start_color':
        this.onChooseStartColor(member, payload.chosenColor as ActiveColor);
        break;
      case 'choose_flip_color':
        this.onChooseFlipColor(member, payload.chosenColor as ActiveColor);
        break;
      case 'choose_roulette_color':
        this.onChooseRouletteColor(member, payload.chosenColor as ActiveColor);
        break;
      case 'challenge_wild4':
        this.onChallengeWild4(member, payload.action === 'challenge' ? 'challenge' : 'accept');
        break;
      case 'swap_hand':
        this.onSwapHand(member, String(payload.targetPlayerId ?? ''));
        break;
      case 'call_uno':
        this.onCallUno(member);
        break;
      case 'catch_uno':
        this.onCatchUno(member, String(payload.targetPlayerId ?? ''));
        break;
      case 'send_chat':
        this.onSendChat(member, String(payload.text ?? ''));
        break;
      case 'send_reaction':
        this.onSendReaction(member, String(payload.emoji ?? ''));
        break;
      case 'voice_join':
        this.onVoiceJoin(member);
        break;
      case 'voice_leave':
        this.onVoiceLeave(member);
        break;
      case 'voice_mute_state':
        this.onVoiceMuteState(member, Boolean(payload.muted));
        break;
      case 'voice_signal':
        this.onVoiceSignal(member, payload);
        break;
      case 'voice_host_mute':
        this.onVoiceHostMute(member, String(payload.targetId ?? ''), Boolean(payload.muted));
        break;
      default:
        break;
    }
  }

  private onUpdateSettings(member: InternalPlayer, payload: Record<string, unknown>): void {
    if (!member.isHost || this.phase !== 'lobby') return;

    if (payload.gameMode === 'classic' || payload.gameMode === 'no_mercy' || payload.gameMode === 'flip') {
      this.settings.gameMode = payload.gameMode;
    }
    if (payload.scoreMode === 'single' || payload.scoreMode === '500') {
      this.settings.scoreMode = payload.scoreMode;
    }
    if (typeof payload.maxPlayers === 'number' && Number.isFinite(payload.maxPlayers)) {
      const seatedCount = this.players.filter((p) => !p.hasLeft).length;
      const minAllowed = Math.max(2, seatedCount);
      this.settings.maxPlayers = Math.max(minAllowed, Math.min(MAX_PLAYERS, Math.floor(payload.maxPlayers)));
    }
    if (typeof payload.maxSpectators === 'number' && Number.isFinite(payload.maxSpectators)) {
      const minSpecs = this.spectators.length;
      this.settings.maxSpectators = Math.max(minSpecs, Math.min(MAX_SPECTATORS, Math.floor(payload.maxSpectators)));
    }
    if (typeof payload.houseRules === 'object' && payload.houseRules !== null) {
      const hr = payload.houseRules as Record<string, unknown>;
      this.settings.houseRules = {
        stacking: Boolean(hr.stacking ?? this.settings.houseRules.stacking),
        jumpIn: Boolean(hr.jumpIn ?? this.settings.houseRules.jumpIn),
        sevenZeroSwap: Boolean(hr.sevenZeroSwap ?? this.settings.houseRules.sevenZeroSwap),
        drawUntilPlayable: Boolean(hr.drawUntilPlayable ?? this.settings.houseRules.drawUntilPlayable),
        forcedPlay: Boolean(hr.forcedPlay ?? this.settings.houseRules.forcedPlay),
      };
    }
    this.broadcastState();
  }

  private onAddBot(member: InternalPlayer): void {
    if (!member.isHost || this.phase !== 'lobby') return;
    const seatedCount = this.players.filter((p) => !p.hasLeft).length;
    if (seatedCount >= this.settings.maxPlayers) {
      this.sendTo(member.ws, 'error_toast', {
        message: `Room is full (${this.settings.maxPlayers} player limit). Increase player limit to add more.`,
      });
      return;
    }
    const botNames = ['Nova Bot', 'Atlas Bot', 'Vega Bot', 'Orion Bot', 'Echo Bot', 'Pulse Bot', 'Milo Bot', 'Cleo Bot', 'Koda Bot'];
    const usedNames = new Set(this.players.map((p) => p.name));
    const name = botNames.find((n) => !usedNames.has(n)) ?? `Bot ${this.players.length + 1}`;
    const bot: InternalPlayer = {
      id: `bot_${randomHex(4)}`,
      name,
      avatarColor: AVATAR_COLORS[this.players.length % AVATAR_COLORS.length],
      username: null,
      isHost: false,
      isSpectator: false,
      isBot: true,
      connected: true,
      hasLeft: false,
      eliminated: false,
      disconnectDeadline: null,
      disconnectTimer: null,
      hand: [],
      score: 0,
      calledUno: false,
      vulnerableUno: false,
      inVoice: false,
      voiceMuted: true,
      hostMuted: false,
      ws: null,
      lastReactionAt: 0,
    };
    this.players.push(bot);
    this.chat.addSystemMessage(`${bot.name} took a seat.`);
    this.broadcastState();
  }

  private onRemoveBot(member: InternalPlayer, targetId: string): void {
    if (!member.isHost || this.phase !== 'lobby') return;
    const target = this.players.find((p) => p.id === targetId && p.isBot);
    if (!target) return;
    this.players = this.players.filter((p) => p.id !== targetId);
    this.broadcastState();
  }

  private onKickPlayer(member: InternalPlayer, targetId: string): void {
    if (!member.isHost || targetId === member.id) return;
    const target = this.findMember(targetId);
    if (!target) return;
    if (target.ws) {
      this.sendTo(target.ws, 'kicked', { message: 'You were removed from the room by the host.' });
      target.ws.close(4001, 'Kicked by host');
    }
    this.finalizeRemoval(targetId, 'was kicked by host');
  }

  private onPlayAgain(member: InternalPlayer): void {
    if (!member.isHost) return;
    this.players = this.players.filter((p) => !p.hasLeft);
    for (const p of this.players) {
      p.score = 0;
      p.eliminated = false;
    }
    this.roundNumber = 0;
    this.matchWinner = null;
    this.roundSummary = null;
    this.onStartGame(member, false);
  }

  private onStartGame(member: InternalPlayer, isNextRound: boolean): void {
    if (!member.isHost) return;

    // Strip any players who left in the previous game
    this.players = this.players.filter((p) => !p.hasLeft);
    if (this.players.length < 2) {
      this.sendTo(member.ws, 'error_toast', { message: 'Need at least 2 players to start.' });
      this.phase = 'lobby';
      this.broadcastState();
      return;
    }

    this.clearTimers();
    this.phase = 'playing';
    this.flipSide = 'light';
    this.roundNumber = isNextRound ? this.roundNumber + 1 : 1;
    if (!isNextRound) {
      for (const p of this.players) p.score = 0;
      this.matchWinner = null;
    }
    this.roundSummary = null;
    this.drawPile = shuffleDeck(createDeckForMode(this.settings.gameMode));
    this.discardPile = [];
    this.mercySetAsidePile = [];
    this.direction = 1;
    // Randomly select who starts first each game/round
    const starterIndex = randomInt(0, this.players.length);
    this.currentTurnIndex = starterIndex;
    this.pendingDrawCount = 0;
    this.drawnPlayableCardId = null;
    this.pendingStartWildPlayerId = null;
    this.pendingFlipWildPlayerId = null;
    this.pendingRoulettePlayerId = null;
    this.pendingChallenge = null;
    this.pendingSwapPlayerId = null;

    // Deal 7 freshly randomized cards to each player — ensure no two players receive the same card during opening deal
    const dealtSignatures = new Set<string>();
    const deferredDuplicates: Card[] = [];
    const drawUniqueOpeningCard = (): Card | null => {
      while (this.drawPile.length > 0) {
        const candidate = this.drawPile.pop()!;
        const sig = `${candidate.color}:${candidate.value}`;
        if (!dealtSignatures.has(sig)) {
          dealtSignatures.add(sig);
          return candidate;
        }
        deferredDuplicates.push(candidate);
      }
      if (deferredDuplicates.length > 0) {
        // Only needed in 8-10 player rooms when total dealt cards exceed unique deck faces
        const idx = randomInt(0, deferredDuplicates.length);
        return deferredDuplicates.splice(idx, 1)[0] ?? null;
      }
      return null;
    };

    // Randomize deal order across seats so no seat gets deck-order bias
    const dealOrder = this.players.map((_p, idx) => idx);
    for (let i = dealOrder.length - 1; i > 0; i--) {
      const j = randomInt(0, i + 1);
      [dealOrder[i], dealOrder[j]] = [dealOrder[j], dealOrder[i]];
    }

    for (const p of this.players) {
      p.hand = [];
      p.eliminated = false;
      p.calledUno = false;
      p.vulnerableUno = false;
    }
    for (let roundDeal = 0; roundDeal < 7; roundDeal++) {
      for (const seatIdx of dealOrder) {
        const card = drawUniqueOpeningCard();
        if (card) this.players[seatIdx].hand.push(card);
      }
    }
    for (const p of this.players) {
      p.hand = sortUnoHand(p.hand);
    }

    // Return deferred duplicate cards back into the draw pile and reshuffle cleanly
    if (deferredDuplicates.length > 0) {
      this.drawPile = shuffleDeck([...this.drawPile, ...deferredDuplicates]);
    }

    // Official very-first-card rules per Mattel sheets:
    // - No Mercy (2.3 #4): If it is ANY action/wild card, ignore it and flip the next card until a number card (0-9) appears.
    // - Classic (1.7): Wild Draw Four is returned to deck and another card turned up.
    // - Flip (3.7): Wild Draw Two (and Flip) are returned to deck and another card turned up.
    const isNumberCard = (c: Card) => c.color !== 'wild' && /^[0-9]$/.test(c.value);
    const bannedStartValues = new Set([
      'wild4',
      'wild_rev4',
      'wild6',
      'wild10',
      'wild_roulette',
      'wild_draw2',
      'wild_draw_color',
      'flip',
    ]);
    let firstCard = this.drawOneCard()!;
    let safety = 0;
    while (
      safety < 60 &&
      (this.settings.gameMode === 'no_mercy' ? !isNumberCard(firstCard) : bannedStartValues.has(firstCard.value))
    ) {
      this.drawPile.unshift(firstCard);
      this.drawPile = shuffleDeck(this.drawPile);
      firstCard = this.drawOneCard()!;
      safety++;
    }

    this.discardPile.push(firstCard);
    const modeLabel =
      this.settings.gameMode === 'no_mercy'
        ? "UNO No Mercy"
        : this.settings.gameMode === 'flip'
        ? 'UNO Flip!'
        : 'Classic UNO';
    const starterPlayer = this.players[starterIndex];
    this.addLog(`${modeLabel} · Round ${this.roundNumber} started. First card: ${this.formatCardName(firstCard)}.`);

    if (firstCard.color === 'wild') {
      this.activeColor = null;
      this.pendingStartWildPlayerId = starterPlayer.id;
      this.addLog(`Random start: ${starterPlayer.name} goes first and chooses the starting color.`);
    } else {
      this.activeColor = firstCard.color;
      if (firstCard.value === 'skip') {
        this.addLog(`Random start: ${starterPlayer.name} was picked, but start card is Skip!`, firstCard.color);
        this.currentTurnIndex = getNextIndex(starterIndex, this.direction, this.players.length, 1, this.isSeatInactive);
      } else if (firstCard.value === 'reverse') {
        this.direction = -1;
        this.currentTurnIndex = getNextIndex(starterIndex, this.direction, this.players.length, 1, this.isSeatInactive);
        if (this.players.length === 2) {
          this.addLog(`Random start: Reverse acts as Skip in 2-player — ${this.players[this.currentTurnIndex].name} goes first!`, firstCard.color);
        } else {
          this.addLog(`Random start: Reverse flipped direction — ${this.players[this.currentTurnIndex].name} goes first!`, firstCard.color);
        }
      } else if (firstCard.value === 'draw1' || firstCard.value === 'draw2' || firstCard.value === 'draw4') {
        const amt = getDrawCardMagnitude(firstCard.value);
        this.giveCards(starterPlayer, amt);
        this.addLog(`Random start: +${amt} hits ${starterPlayer.name}!`, firstCard.color);
        this.currentTurnIndex = getNextIndex(starterIndex, this.direction, this.players.length, 1, this.isSeatInactive);
      } else {
        this.addLog(`Random start: ${starterPlayer.name} goes first!`, this.activeColor ?? undefined);
      }
    }

    // 5-second pre-game countdown before Turn 1 starts so players can enter Landscape Fullscreen
    this.gameStartAt = Date.now() + 5000;
    this.turnDeadline = null;
    this.broadcastState();
    this.countdownTimer = setTimeout(() => {
      this.countdownTimer = null;
      this.gameStartAt = null;
      if (this.phase === 'playing') {
        this.startTurnTimer();
        this.broadcastState();
      }
    }, 5000);
  }

  private drawOneCard(): Card | null {
    if (this.drawPile.length === 0) {
      this.reshuffleDiscardIntoDraw();
    }
    return this.drawPile.pop() ?? null;
  }

  private reshuffleDiscardIntoDraw(): void {
    const hasDiscardToReuse = this.discardPile.length > 1;
    const hasMercyCards = this.mercySetAsidePile.length > 0;
    if (!hasDiscardToReuse && !hasMercyCards) return;

    const top = this.discardPile.length > 0 ? this.discardPile.pop()! : null;
    const pool = [...this.discardPile, ...this.mercySetAsidePile];
    this.mercySetAsidePile = [];
    this.drawPile = shuffleDeck(pool);
    this.discardPile = top ? [top] : [];
    this.addLog(
      hasMercyCards
        ? 'Draw pile empty — discard pile and knocked-out Mercy cards reshuffled.'
        : 'Draw pile empty — discard pile reshuffled.'
    );
  }

  private giveCards(player: InternalPlayer, count: number): Card[] {
    const drawn: Card[] = [];
    for (let i = 0; i < count; i++) {
      const card = this.drawOneCard();
      if (!card) break;
      player.hand.push(card);
      drawn.push(card);
    }
    player.hand = sortUnoHand(player.hand);
    if (player.hand.length > 1) {
      player.calledUno = false;
      player.vulnerableUno = false;
    }
    return drawn;
  }

  /**
   * Draws cards one at a time until a card of `targetColor` appears (Wild cards do NOT count).
   * Used by No Mercy Wild Color Roulette (2.6) and Flip Dark Side Wild Draw Color (3.6).
   */
  private drawUntilColor(player: InternalPlayer, targetColor: ActiveColor, maxCap = 30): Card[] {
    const drawn: Card[] = [];
    while (drawn.length < maxCap) {
      const card = this.drawOneCard();
      if (!card) break;
      player.hand.push(card);
      drawn.push(card);
      if (this.settings.gameMode === 'no_mercy' && player.hand.length >= MERCY_LIMIT) {
        break;
      }
      if (card.color === targetColor) {
        break;
      }
    }
    player.hand = sortUnoHand(player.hand);
    if (player.hand.length > 1) {
      player.calledUno = false;
      player.vulnerableUno = false;
    }
    return drawn;
  }

  /**
   * UNO No Mercy rule (2.4 #2): if a player reaches 25+ cards, they are eliminated (Mercy KO!).
   * Their hand is set aside until the Draw pile runs out and has to be reshuffled.
   */
  private checkMercyElimination(player: InternalPlayer): 'round_over' | 'eliminated' | 'none' {
    if (this.settings.gameMode !== 'no_mercy' || player.eliminated || player.hasLeft) return 'none';
    if (player.hand.length < MERCY_LIMIT) return 'none';

    const koCards = player.hand.length;
    this.mercySetAsidePile.push(...player.hand);
    player.hand = [];
    player.eliminated = true;
    player.calledUno = false;
    player.vulnerableUno = false;

    const msg = `MERCY KO! ${player.name} hit ${koCards} cards (25+ limit) and is knocked out!`;
    this.addLog(msg);
    this.chat.addSystemMessage(msg);
    this.broadcastEvent('mercy_ko', {
      id: randomUUID(),
      playerId: player.id,
      name: player.name,
      cardsCount: koCards,
      animMs: 1850,
    });

    const remaining = this.getActivePlayers();
    if (remaining.length === 1) {
      this.endRound(remaining[0], 'Last player standing (No Mercy KO)!');
      return 'round_over';
    }
    return 'eliminated';
  }

  /**
   * Official UNO Flip! (3.6):
   * 1) Flip over the Discard pile (the Flip card just played goes to the bottom)
   * 2) Flip over the Draw pile
   * 3) Flip every active player's hand
   * If the new top card is an action card, nobody carries out its action.
   * If the new top card is a Wild card, returns true so the player who played Flip chooses the color.
   */
  private executeFlipTable(actorName: string): boolean {
    this.flipSide = this.flipSide === 'light' ? 'dark' : 'light';
    for (const p of this.players) {
      if (!p.hasLeft && !p.eliminated) {
        p.hand = sortUnoHand(p.hand.map(flipCardFace));
      }
    }
    this.drawPile = this.drawPile.map(flipCardFace).reverse();
    this.discardPile = this.discardPile.map(flipCardFace).reverse();

    const newTop = this.discardPile[this.discardPile.length - 1];
    let needsWildColor = false;
    if (newTop && newTop.color !== 'wild') {
      this.activeColor = newTop.color;
    } else {
      this.activeColor = null;
      needsWildColor = true;
    }

    const sideLabel = this.flipSide === 'dark' ? 'DARK SIDE' : 'LIGHT SIDE';
    this.addLog(
      needsWildColor
        ? `${actorName} flipped the entire deck to the ${sideLabel} — new top card is Wild!`
        : `${actorName} flipped the entire deck to the ${sideLabel}!`,
      this.activeColor ?? undefined
    );
    this.broadcastEvent('flip_triggered', { side: this.flipSide, byName: actorName });
    return needsWildColor;
  }

  private clearStaleUnoVulnerabilities(actingPlayerId: string): void {
    for (const p of this.players) {
      if (p.id !== actingPlayerId && p.vulnerableUno) {
        p.vulnerableUno = false;
      }
    }
  }

  private onChooseStartColor(member: InternalPlayer, chosenColor: ActiveColor): void {
    if (this.phase !== 'playing' || (this.gameStartAt && Date.now() < this.gameStartAt)) return;
    if (this.pendingStartWildPlayerId !== member.id) return;
    if (!isValidColorForSide(chosenColor, this.flipSide)) return;

    this.activeColor = chosenColor;
    this.pendingStartWildPlayerId = null;
    this.addLog(`${member.name} chose ${chosenColor.toUpperCase()} as the starting color.`, chosenColor);
    const animMs = this.emitActionEffect(member, 'wild', chosenColor, 'WILD COLOR', `${member.name} picked ${chosenColor.toUpperCase()}`, 850);
    this.startTurnTimer(animMs);
    this.broadcastState();
  }

  private onChooseFlipColor(member: InternalPlayer, chosenColor: ActiveColor): void {
    if (this.phase !== 'playing' || (this.gameStartAt && Date.now() < this.gameStartAt)) return;
    if (this.pendingFlipWildPlayerId !== member.id) return;
    if (!isValidColorForSide(chosenColor, this.flipSide)) return;

    this.activeColor = chosenColor;
    this.pendingFlipWildPlayerId = null;
    const playerIdx = this.players.findIndex((p) => p.id === member.id);
    this.addLog(`${member.name} chose ${chosenColor.toUpperCase()} for the flipped Wild card.`, chosenColor);
    const animMs = this.emitActionEffect(
      member,
      'wild',
      chosenColor,
      'FLIP WILD!',
      `${member.name} picked ${chosenColor.toUpperCase()}`,
      880
    );
    this.currentTurnIndex = getNextIndex(
      playerIdx >= 0 ? playerIdx : this.currentTurnIndex,
      this.direction,
      this.players.length,
      1,
      this.isSeatInactive
    );
    this.startTurnTimer(animMs);
    this.broadcastState();
  }

  /**
   * Official UNO No Mercy (2.6): On Wild Color Roulette, the targeted NEXT player chooses a color,
   * then reveals cards one at a time until a card of that color appears (Wilds do not count),
   * adds all revealed cards to their hand, and loses their turn.
   */
  private onChooseRouletteColor(member: InternalPlayer, chosenColor: ActiveColor): void {
    if (this.phase !== 'playing' || (this.gameStartAt && Date.now() < this.gameStartAt)) return;
    if (this.pendingRoulettePlayerId !== member.id) return;
    if (!isValidColorForSide(chosenColor, this.flipSide)) return;

    this.pendingRoulettePlayerId = null;
    this.activeColor = chosenColor;
    const victimIdx = this.players.findIndex((p) => p.id === member.id);
    const prevCount = member.hand.length;
    const drawn = this.drawUntilColor(member, chosenColor, 30);
    const drawnCount = drawn.length;

    this.addLog(
      `Wild Color Roulette: ${member.name} chose ${chosenColor.toUpperCase()}, drew ${drawnCount} card${drawnCount === 1 ? '' : 's'} and lost their turn!`,
      chosenColor
    );
    const actMs = this.emitActionEffect(
      member,
      'wild_roulette',
      chosenColor,
      'COLOR ROULETTE!',
      `${member.name} picked ${chosenColor.toUpperCase()} (+${drawnCount})`,
      1050
    );
    const drawMs = this.emitCardsDrawn(member, drawnCount, prevCount, 'roulette');
    let nextTurnAnimMs = Math.max(actMs, drawMs);

    const koStatus = this.checkMercyElimination(member);
    if (koStatus === 'round_over') return;
    if (koStatus === 'eliminated') nextTurnAnimMs = Math.max(nextTurnAnimMs, 1850);

    this.currentTurnIndex = getNextIndex(
      victimIdx >= 0 ? victimIdx : this.currentTurnIndex,
      this.direction,
      this.players.length,
      1,
      this.isSeatInactive
    );
    this.startTurnTimer(nextTurnAnimMs);
    this.broadcastState();
  }

  private onPlayCard(member: InternalPlayer, cardId: string, chosenColor?: ActiveColor): void {
    if (this.phase !== 'playing' || (this.gameStartAt && Date.now() < this.gameStartAt) || this.isActionLocked() || member.isSpectator || member.eliminated || member.hasLeft) return;

    const playerIndex = this.players.findIndex((p) => p.id === member.id);
    if (playerIndex === -1) return;

    const cardIndex = member.hand.findIndex((c) => c.id === cardId);
    if (cardIndex === -1) return;
    const card = member.hand[cardIndex];
    const topCard = this.discardPile[this.discardPile.length - 1] ?? null;

    // Special case: stacking Wild Draw Four during pending Wild4 challenge (Classic with stacking)
    if (this.pendingChallenge) {
      if (
        this.settings.houseRules.stacking &&
        this.pendingChallenge.challengerId === member.id &&
        card.value === 'wild4'
      ) {
        if (!isValidColorForSide(chosenColor, this.flipSide)) {
          this.sendTo(member.ws, 'error_toast', { message: 'Choose a color for your Wild Draw Four.' });
          return;
        }
        const prevColor = this.activeColor ?? this.getSideColors()[0];
        const hadMatch = handHasMatchingColor(member.hand, prevColor, card.id);
        member.hand.splice(cardIndex, 1);
        this.discardPile.push(card);
        this.activeColor = chosenColor;
        this.pendingDrawCount = (this.pendingDrawCount || 4) + 4;
        this.pendingChallenge = null;
        this.handleUnoAfterPlay(member);
        this.addLog(
          `${member.name} stacked Wild Draw Four (+${this.pendingDrawCount}) → ${chosenColor.toUpperCase()}!`,
          chosenColor
        );

        if (member.hand.length === 0) {
          this.endRound(member);
          return;
        }

        const nextIdx = getNextIndex(playerIndex, this.direction, this.players.length, 1, this.isSeatInactive);
        this.currentTurnIndex = nextIdx;
        const nextPlayer = this.players[nextIdx];
        this.pendingChallenge = {
          challengerId: nextPlayer.id,
          offenderId: member.id,
          offenderName: member.name,
          cardValue: 'wild4',
          chosenColor,
          previousColor: prevColor,
          offenderHadMatchingColor: hadMatch,
        };
        const stackAnimMs = this.emitActionEffect(
          member,
          'wild4',
          chosenColor,
          `WILD +${this.pendingDrawCount}!`,
          `${member.name} stacked +4 → ${nextPlayer.name}`,
          1050
        );
        this.startTurnTimer(stackAnimMs);
        this.broadcastState();
        return;
      }
      return;
    }

    if (
      this.pendingStartWildPlayerId ||
      this.pendingFlipWildPlayerId ||
      this.pendingRoulettePlayerId ||
      this.pendingSwapPlayerId
    ) {
      return;
    }

    const isTurn = playerIndex === this.currentTurnIndex;
    let isJumpInPlay = false;

    if (!isTurn) {
      if (
        this.settings.gameMode === 'classic' &&
        canJumpIn(card, topCard, this.pendingDrawCount, false, false, false, this.settings.houseRules)
      ) {
        isJumpInPlay = true;
        this.currentTurnIndex = playerIndex;
        this.drawnPlayableCardId = null;
      } else {
        this.sendTo(member.ws, 'error_toast', { message: "It's not your turn." });
        return;
      }
    } else {
      if (this.drawnPlayableCardId && card.id !== this.drawnPlayableCardId) {
        this.sendTo(member.ws, 'error_toast', { message: 'You can only play the card you just drew or pass.' });
        return;
      }
      if (
        !canPlayCard(
          card,
          topCard,
          this.activeColor,
          this.pendingDrawCount,
          this.settings.houseRules,
          this.settings.gameMode
        )
      ) {
        this.sendTo(member.ws, 'error_toast', { message: 'That card cannot be played right now.' });
        return;
      }
    }

    // In UNO No Mercy (2.6), on Wild Color Roulette the NEXT player (victim) chooses the color, not the caster!
    const casterChoosesWildColor = card.color === 'wild' && card.value !== 'wild_roulette';
    if (casterChoosesWildColor && !isValidColorForSide(chosenColor, this.flipSide)) {
      this.sendTo(member.ws, 'error_toast', { message: 'Pick a color for your Wild card.' });
      return;
    }

    this.clearStaleUnoVulnerabilities(member.id);

    const previousColor = this.activeColor ?? this.getSideColors()[0];
    const isChallengeableWild =
      card.value === 'wild4' || card.value === 'wild_draw2' || card.value === 'wild_draw_color';
    const offenderHadMatchingColor = isChallengeableWild
      ? handHasMatchingColor(member.hand, previousColor, card.id)
      : false;

    // Remove played card and place on discard pile
    member.hand.splice(cardIndex, 1);
    this.discardPile.push(card);
    this.drawnPlayableCardId = null;

    const newColor: ActiveColor = casterChoosesWildColor
      ? chosenColor!
      : card.color === 'wild'
      ? previousColor
      : card.color;
    this.activeColor = card.value === 'wild_roulette' ? null : newColor;

    // No Mercy: Discard All removes EVERY other card of the same color from the player's hand at once!
    let extraDiscarded = 0;
    if (card.value === 'discard_all' && card.color !== 'wild') {
      const sameColorCards = member.hand.filter((c) => c.color === card.color);
      if (sameColorCards.length > 0) {
        extraDiscarded = sameColorCards.length;
        member.hand = member.hand.filter((c) => c.color !== card.color);
        // Place discarded same-color cards underneath the Discard All card on the discard pile
        const topDiscard = this.discardPile.pop()!;
        this.discardPile.push(...sameColorCards, topDiscard);
      }
    }

    this.handleUnoAfterPlay(member);

    const prefix = isJumpInPlay ? `${member.name} JUMPED IN with` : `${member.name} played`;
    const discardNote = extraDiscarded > 0 ? ` (dumped ${extraDiscarded + 1} ${newColor} cards!)` : '';
    const colorNote = casterChoosesWildColor ? ` (${newColor.toUpperCase()})` : '';
    this.addLog(`${prefix} ${this.formatCardName(card)}${colorNote}${discardNote}.`, newColor);

    this.broadcastEvent('card_played', {
      playerId: member.id,
      card: sanitizeCardForClient(card),
      activeColor: newColor,
      jumpIn: isJumpInPlay,
    });

    // Check for round win (0 cards left)
    if (member.hand.length === 0) {
      // Official Rules (1.9, 3.8, 4.2):
      // - Classic & Flip: if final card is a Draw card (or Wild Draw Color), next player still draws & cards count in score.
      // - No Mercy (2.8, 4.2): player who plays their final card wins immediately.
      if (this.settings.gameMode !== 'no_mercy') {
        const victimIdx = getNextIndex(playerIndex, this.direction, this.players.length, 1, this.isSeatInactive);
        const victim = this.players[victimIdx];
        if (victim && victim.id !== member.id) {
          const prevC = victim.hand.length;
          if (card.value === 'wild_draw_color') {
            const drawn = this.drawUntilColor(victim, newColor, 30);
            this.emitCardsDrawn(victim, drawn.length, prevC, 'penalty');
          } else {
            const mag = getDrawCardMagnitude(card.value);
            if (mag > 0) {
              const totalMag = this.pendingDrawCount > 0 ? this.pendingDrawCount + mag : mag;
              const drawn = this.giveCards(victim, totalMag);
              this.emitCardsDrawn(victim, drawn.length, prevC, 'penalty');
            }
          }
        }
      }
      this.endRound(member);
      return;
    }

    let nextTurnAnimMs = 420;

    if (card.value === 'discard_all') {
      nextTurnAnimMs = Math.max(
        nextTurnAnimMs,
        this.emitActionEffect(
          member,
          'discard_all',
          newColor,
          'DISCARD ALL!',
          `${member.name} dropped ${extraDiscarded + 1} ${newColor.toUpperCase()} cards`,
          1020
        )
      );
    }

    const activePlayers = this.getActivePlayers();
    const activeCount = activePlayers.length;
    const sevenZeroActive = this.settings.gameMode === 'no_mercy' || this.settings.houseRules.sevenZeroSwap;

    // 7-0 Swap (No Mercy always ON; Classic optional house rule)
    if (sevenZeroActive && card.value === '0' && activeCount >= 2) {
      this.rotateAllHands();
      this.addLog(`0 played — all hands rotated ${this.direction === 1 ? 'clockwise' : 'counter-clockwise'}!`, newColor);
      nextTurnAnimMs = Math.max(
        nextTurnAnimMs,
        this.emitActionEffect(
          member,
          '0',
          newColor,
          'ROTATE HANDS!',
          `All hands passed ${this.direction === 1 ? 'clockwise' : 'reverse'}`,
          1050
        )
      );
    }

    if (sevenZeroActive && card.value === '7' && activeCount >= 2) {
      if (activeCount === 2) {
        const other = activePlayers.find((p) => p.id !== member.id)!;
        this.swapTwoHands(member, other);
        this.addLog(`7 played — ${member.name} swapped hands with ${other.name}!`, newColor);
        nextTurnAnimMs = Math.max(
          nextTurnAnimMs,
          this.emitActionEffect(member, '7', newColor, 'HAND SWAP!', `${member.name} ⇄ ${other.name}`, 1050)
        );
      } else {
        this.pendingSwapPlayerId = member.id;
        this.startTurnTimer(450);
        this.broadcastState();
        return;
      }
    }

    // Resolve card effects & turn progression across Classic, No Mercy, and Flip
    if (card.value === 'skip') {
      const skippedIdx = getNextIndex(playerIndex, this.direction, this.players.length, 1, this.isSeatInactive);
      const skipped = this.players[skippedIdx];
      this.addLog(`${skipped.name} was skipped!`, newColor);
      nextTurnAnimMs = Math.max(
        nextTurnAnimMs,
        this.emitActionEffect(member, 'skip', newColor, 'SKIPPED!', `${skipped.name} loses a turn`, 960)
      );
      this.currentTurnIndex = getNextIndex(playerIndex, this.direction, this.players.length, 2, this.isSeatInactive);
    } else if (card.value === 'skip_all') {
      this.addLog(`Skip Everyone! ${member.name} plays again immediately!`, newColor);
      nextTurnAnimMs = Math.max(
        nextTurnAnimMs,
        this.emitActionEffect(member, 'skip_all', newColor, 'SKIP EVERYONE!', `${member.name} goes again!`, 1050)
      );
      this.currentTurnIndex = playerIndex;
    } else if (card.value === 'reverse') {
      this.direction = this.direction === 1 ? -1 : 1;
      if (activeCount === 2) {
        this.addLog(`Reverse acts as Skip — ${member.name} plays again!`, newColor);
        nextTurnAnimMs = Math.max(
          nextTurnAnimMs,
          this.emitActionEffect(member, 'reverse', newColor, 'REVERSE!', `${member.name} plays again!`, 960)
        );
        this.currentTurnIndex = playerIndex;
      } else {
        this.addLog(`Direction reversed!`, newColor);
        nextTurnAnimMs = Math.max(
          nextTurnAnimMs,
          this.emitActionEffect(
            member,
            'reverse',
            newColor,
            'REVERSE!',
            this.direction === 1 ? 'Now Clockwise' : 'Now Counter-Clockwise',
            960
          )
        );
        this.currentTurnIndex = getNextIndex(playerIndex, this.direction, this.players.length, 1, this.isSeatInactive);
      }
    } else if (card.value === 'flip' && this.settings.gameMode === 'flip') {
      const needsFlipWildColor = this.executeFlipTable(member.name);
      const flippedColor = this.activeColor ?? this.getSideColors()[0];
      nextTurnAnimMs = Math.max(
        nextTurnAnimMs,
        this.emitActionEffect(
          member,
          'flip',
          flippedColor,
          this.flipSide === 'dark' ? 'DARK SIDE!' : 'LIGHT SIDE!',
          needsFlipWildColor ? `${member.name} picks Wild color` : `${member.name} flipped the entire table`,
          1150
        )
      );
      if (needsFlipWildColor) {
        this.pendingFlipWildPlayerId = member.id;
        this.currentTurnIndex = playerIndex;
      } else {
        this.currentTurnIndex = getNextIndex(playerIndex, this.direction, this.players.length, 1, this.isSeatInactive);
      }
    } else if (card.value === 'wild_roulette') {
      // Official UNO No Mercy (2.6): Next player chooses a color, then reveals until that color appears
      const victimIdx = getNextIndex(playerIndex, this.direction, this.players.length, 1, this.isSeatInactive);
      const victim = this.players[victimIdx];
      this.currentTurnIndex = victimIdx;
      this.pendingRoulettePlayerId = victim.id;
      this.addLog(`Wild Color Roulette! ${victim.name} must pick a color and draw until it appears.`);
      nextTurnAnimMs = Math.max(
        nextTurnAnimMs,
        this.emitActionEffect(
          member,
          'wild_roulette',
          previousColor,
          'COLOR ROULETTE!',
          `${victim.name} picks a color!`,
          1020
        )
      );
    } else if (card.value === 'wild_draw_color') {
      // Official UNO Flip! Dark Side (3.6): Next player may Accept (draw until chosen color) or Challenge!
      const nextIdx = getNextIndex(playerIndex, this.direction, this.players.length, 1, this.isSeatInactive);
      const nextPlayer = this.players[nextIdx];
      this.pendingDrawCount = 0;
      this.currentTurnIndex = nextIdx;
      this.pendingChallenge = {
        challengerId: nextPlayer.id,
        offenderId: member.id,
        offenderName: member.name,
        cardValue: 'wild_draw_color',
        chosenColor: newColor,
        previousColor,
        offenderHadMatchingColor,
      };
      this.addLog(
        `${nextPlayer.name} may Accept (draw until ${newColor.toUpperCase()}) or Challenge ${member.name}!`,
        newColor
      );
      nextTurnAnimMs = Math.max(
        nextTurnAnimMs,
        this.emitActionEffect(
          member,
          'wild_draw_color',
          newColor,
          'DRAW COLOR!',
          `${nextPlayer.name} decides`,
          1020
        )
      );
    } else if (card.value === 'wild_draw2') {
      // Official UNO Flip! Light Side (3.5): Next player may Accept (+2) or Challenge!
      const nextIdx = getNextIndex(playerIndex, this.direction, this.players.length, 1, this.isSeatInactive);
      const nextPlayer = this.players[nextIdx];
      this.pendingDrawCount = 2;
      this.currentTurnIndex = nextIdx;
      this.pendingChallenge = {
        challengerId: nextPlayer.id,
        offenderId: member.id,
        offenderName: member.name,
        cardValue: 'wild_draw2',
        chosenColor: newColor,
        previousColor,
        offenderHadMatchingColor,
      };
      this.addLog(`${nextPlayer.name} may Accept (+2) or Challenge ${member.name}!`, newColor);
      nextTurnAnimMs = Math.max(
        nextTurnAnimMs,
        this.emitActionEffect(member, 'wild_draw2', newColor, 'WILD +2!', `${nextPlayer.name} decides`, 1020)
      );
    } else if (
      card.value === 'draw1' ||
      card.value === 'draw2' ||
      card.value === 'draw4' ||
      card.value === 'draw5' ||
      card.value === 'wild_rev4' ||
      card.value === 'wild6' ||
      card.value === 'wild10'
    ) {
      const mag = getDrawCardMagnitude(card.value);
      let targetIdx = getNextIndex(playerIndex, this.direction, this.players.length, 1, this.isSeatInactive);
      if (card.value === 'wild_rev4') {
        this.direction = this.direction === 1 ? -1 : 1;
        if (activeCount === 2) {
          // Official UNO No Mercy (2.6 & 2.9): In 2 players, Wild Reverse Draw 4 skips the other player
          // and makes YOU draw 4 — unless you stack an equal-or-higher draw card to send it back!
          targetIdx = playerIndex;
          this.addLog(`Wild Reverse +4 in 2-player loops back to ${member.name}! (Stack to send it back!)`, newColor);
        } else {
          targetIdx = getNextIndex(playerIndex, this.direction, this.players.length, 1, this.isSeatInactive);
          this.addLog(`Wild Reverse +4 flipped direction!`, newColor);
        }
      }
      const nextPlayer = this.players[targetIdx];
      const stackingActive = this.settings.gameMode === 'no_mercy' || this.settings.houseRules.stacking;

      if (stackingActive) {
        this.pendingDrawCount += mag;
        this.currentTurnIndex = targetIdx;
        this.addLog(`Draw stack is now +${this.pendingDrawCount} for ${nextPlayer.name}!`, newColor);
        nextTurnAnimMs = Math.max(
          nextTurnAnimMs,
          this.emitActionEffect(
            member,
            card.value,
            newColor,
            card.value === 'wild_rev4' ? `REVERSE +${this.pendingDrawCount}!` : `STACK +${this.pendingDrawCount}!`,
            targetIdx === playerIndex ? `Bounced back to ${nextPlayer.name}!` : `Aimed at ${nextPlayer.name}`,
            1020
          )
        );
      } else {
        const prevCount = nextPlayer.hand.length;
        const drawn = this.giveCards(nextPlayer, mag);
        this.addLog(`${nextPlayer.name} drew ${mag} card${mag === 1 ? '' : 's'} and lost their turn.`, newColor);
        const actMs = this.emitActionEffect(
          member,
          card.value,
          newColor,
          `DRAW +${mag}!`,
          `${nextPlayer.name} takes +${mag} cards`,
          980
        );
        const drawMs = this.emitCardsDrawn(nextPlayer, drawn.length, prevCount, 'penalty');
        nextTurnAnimMs = Math.max(nextTurnAnimMs, actMs, drawMs);
        const koStatus = this.checkMercyElimination(nextPlayer);
        if (koStatus === 'round_over') return;
        if (koStatus === 'eliminated') nextTurnAnimMs = Math.max(nextTurnAnimMs, 1850);
        this.currentTurnIndex = getNextIndex(targetIdx, this.direction, this.players.length, 1, this.isSeatInactive);
      }
    } else if (card.value === 'wild4') {
      // Classic Wild Draw Four with official Challenge (1.6)
      const nextIdx = getNextIndex(playerIndex, this.direction, this.players.length, 1, this.isSeatInactive);
      const nextPlayer = this.players[nextIdx];
      this.pendingDrawCount = this.settings.houseRules.stacking ? this.pendingDrawCount + 4 : 4;
      this.currentTurnIndex = nextIdx;
      this.pendingChallenge = {
        challengerId: nextPlayer.id,
        offenderId: member.id,
        offenderName: member.name,
        cardValue: 'wild4',
        chosenColor: newColor,
        previousColor,
        offenderHadMatchingColor,
      };
      this.addLog(`${nextPlayer.name} may Accept (+${this.pendingDrawCount}) or Challenge ${member.name}!`, newColor);
      nextTurnAnimMs = Math.max(
        nextTurnAnimMs,
        this.emitActionEffect(member, 'wild4', newColor, `WILD +${this.pendingDrawCount}!`, `${nextPlayer.name} decides`, 1020)
      );
    } else if (card.value === 'wild') {
      nextTurnAnimMs = Math.max(
        nextTurnAnimMs,
        this.emitActionEffect(member, 'wild', newColor, 'WILD!', `Color changed to ${newColor.toUpperCase()}`, 880)
      );
      this.currentTurnIndex = getNextIndex(playerIndex, this.direction, this.players.length, 1, this.isSeatInactive);
    } else {
      this.currentTurnIndex = getNextIndex(playerIndex, this.direction, this.players.length, 1, this.isSeatInactive);
    }

    this.startTurnTimer(nextTurnAnimMs);
    this.broadcastState();
  }

  private handleUnoAfterPlay(player: InternalPlayer): void {
    if (player.hand.length === 1) {
      if (player.calledUno) {
        player.vulnerableUno = false;
        this.broadcastEvent('uno_called', { playerId: player.id, name: player.name });
      } else {
        player.vulnerableUno = true;
      }
    } else {
      player.calledUno = false;
      player.vulnerableUno = false;
    }
  }

  private onSwapHand(member: InternalPlayer, targetPlayerId: string): void {
    if (this.phase !== 'playing' || this.pendingSwapPlayerId !== member.id || this.isActionLocked()) return;
    const target = this.players.find((p) => p.id === targetPlayerId && p.id !== member.id && !p.hasLeft && !p.eliminated);
    if (!target) return;

    this.swapTwoHands(member, target);
    this.pendingSwapPlayerId = null;
    this.addLog(`7-0 Swap: ${member.name} swapped hands with ${target.name}!`, this.activeColor ?? undefined);
    const swapAnimMs = this.emitActionEffect(
      member,
      '7',
      this.activeColor ?? this.getSideColors()[0],
      'HAND SWAP!',
      `${member.name} ⇄ ${target.name}`,
      1050
    );
    this.currentTurnIndex = getNextIndex(this.currentTurnIndex, this.direction, this.players.length, 1, this.isSeatInactive);
    this.startTurnTimer(swapAnimMs);
    this.broadcastState();
  }

  private swapTwoHands(a: InternalPlayer, b: InternalPlayer): void {
    const tmp = a.hand;
    a.hand = sortUnoHand(b.hand);
    b.hand = sortUnoHand(tmp);
    a.calledUno = a.hand.length === 1;
    a.vulnerableUno = false;
    b.calledUno = b.hand.length === 1;
    b.vulnerableUno = false;
  }

  private rotateAllHands(): void {
    const active = this.getActivePlayers();
    if (active.length < 2) return;
    const hands = active.map((p) => p.hand);
    const n = active.length;
    for (let i = 0; i < n; i++) {
      const fromIdx = (((i - this.direction) % n) + n) % n;
      active[i].hand = sortUnoHand(hands[fromIdx]);
      active[i].calledUno = active[i].hand.length === 1;
      active[i].vulnerableUno = false;
    }
  }

  private onChallengeWild4(member: InternalPlayer, action: 'accept' | 'challenge'): void {
    if (this.phase !== 'playing' || !this.pendingChallenge) return;
    if (this.pendingChallenge.challengerId !== member.id) return;

    const challenge = this.pendingChallenge;
    const offender = this.players.find((p) => p.id === challenge.offenderId);
    const challengerIdx = this.players.findIndex((p) => p.id === member.id);
    const isDrawColor = challenge.cardValue === 'wild_draw_color';
    const baseDrawAmount =
      challenge.cardValue === 'wild_draw2' ? 2 : this.pendingDrawCount || 4;

    this.pendingChallenge = null;
    this.pendingDrawCount = 0;
    let animMs = 900;

    if (action === 'accept') {
      const prevCount = member.hand.length;
      const drawn = isDrawColor
        ? this.drawUntilColor(member, challenge.chosenColor, 30)
        : this.giveCards(member, baseDrawAmount);
      const count = drawn.length;
      animMs = this.emitCardsDrawn(member, count, prevCount, isDrawColor ? 'roulette' : 'penalty');
      this.addLog(
        isDrawColor
          ? `${member.name} accepted Wild Draw Color (${challenge.chosenColor.toUpperCase()}) and drew ${count} card${count === 1 ? '' : 's'}.`
          : `${member.name} accepted and drew ${count} card${count === 1 ? '' : 's'}.`
      );
      this.broadcastEvent('challenge_result', {
        type: 'accepted',
        cardValue: challenge.cardValue,
        challengerName: member.name,
        offenderName: challenge.offenderName,
        drawCount: count,
      });
      this.currentTurnIndex = getNextIndex(challengerIdx, this.direction, this.players.length, 1, this.isSeatInactive);
    } else {
      if (challenge.offenderHadMatchingColor && offender && !offender.hasLeft) {
        const prevCount = offender.hand.length;
        const drawn = isDrawColor
          ? this.drawUntilColor(offender, challenge.chosenColor, 30)
          : this.giveCards(offender, challenge.cardValue === 'wild_draw2' ? 2 : 4);
        const count = drawn.length;
        animMs = this.emitCardsDrawn(offender, count, prevCount, 'penalty');
        this.addLog(
          `Challenge WON! ${offender.name} held ${challenge.previousColor.toUpperCase()} and drew ${count} card${count === 1 ? '' : 's'}.`
        );
        this.broadcastEvent('challenge_result', {
          type: 'won',
          cardValue: challenge.cardValue,
          challengerName: member.name,
          offenderName: offender.name,
          previousColor: challenge.previousColor,
          drawCount: count,
        });
        this.currentTurnIndex = challengerIdx;
      } else {
        const prevCount = member.hand.length;
        let count = 0;
        if (isDrawColor) {
          // Official UNO Flip (3.6): Challenge fails -> draw until chosen color PLUS 2 extra cards
          const colorCards = this.drawUntilColor(member, challenge.chosenColor, 30);
          const extraTwo = this.giveCards(member, 2);
          count = colorCards.length + extraTwo.length;
        } else {
          // Official Classic (1.6: 4+2=6) & Flip Light (3.5: 2+2=4)
          const penalty = baseDrawAmount + 2;
          count = this.giveCards(member, penalty).length;
        }
        animMs = this.emitCardsDrawn(member, count, prevCount, 'penalty');
        this.addLog(
          `Challenge FAILED! ${challenge.offenderName} played legally — ${member.name} drew ${count} cards.`
        );
        this.broadcastEvent('challenge_result', {
          type: 'lost',
          cardValue: challenge.cardValue,
          challengerName: member.name,
          offenderName: challenge.offenderName,
          drawCount: count,
        });
        this.currentTurnIndex = getNextIndex(challengerIdx, this.direction, this.players.length, 1, this.isSeatInactive);
      }
    }

    this.startTurnTimer(animMs);
    this.broadcastState();
  }

  private onDrawCard(member: InternalPlayer, isAuto = false): void {
    if (this.phase !== 'playing' || (this.gameStartAt && Date.now() < this.gameStartAt) || this.isActionLocked() || member.isSpectator || member.eliminated || member.hasLeft) return;
    if (this.pendingChallenge) {
      if (this.pendingChallenge.challengerId === member.id) {
        this.onChallengeWild4(member, 'accept');
      }
      return;
    }
    if (
      this.pendingSwapPlayerId ||
      this.pendingStartWildPlayerId ||
      this.pendingFlipWildPlayerId ||
      this.pendingRoulettePlayerId
    ) {
      return;
    }

    const currentPlayer = this.players[this.currentTurnIndex];
    if (!currentPlayer || currentPlayer.id !== member.id) return;
    if (this.drawnPlayableCardId) return;

    const topCard = this.discardPile[this.discardPile.length - 1] ?? null;

    // Accepting a stacked draw penalty
    if (this.pendingDrawCount > 0) {
      const count = this.pendingDrawCount;
      const prevCount = member.hand.length;
      this.pendingDrawCount = 0;
      const drawn = this.giveCards(member, count);
      let animMs = this.emitCardsDrawn(member, drawn.length, prevCount, isAuto ? 'auto' : 'stack');
      this.addLog(
        isAuto
          ? `${member.name} had no counter card — auto-drew ${count} cards.`
          : `${member.name} drew ${count} stacked cards and lost their turn.`
      );
      if (isAuto) {
        this.broadcastEvent('auto_drew', {
          playerId: member.id,
          name: member.name,
          count: drawn.length,
          playableDrawn: false,
          reason: 'stack',
        });
      }
      const koStatus = this.checkMercyElimination(member);
      if (koStatus === 'round_over') return;
      if (koStatus === 'eliminated') animMs = Math.max(animMs, 1850);
      this.currentTurnIndex = getNextIndex(this.currentTurnIndex, this.direction, this.players.length, 1, this.isSeatInactive);
      this.startTurnTimer(animMs);
      this.broadcastState();
      return;
    }

    // Forced Play rule
    if (this.settings.houseRules.forcedPlay) {
      const hasPlayable = member.hand.some((c) =>
        canPlayCard(c, topCard, this.activeColor, 0, this.settings.houseRules, this.settings.gameMode)
      );
      if (hasPlayable) {
        this.sendTo(member.ws, 'error_toast', { message: 'Forced Play is ON — you must play a playable card!' });
        return;
      }
    }

    this.clearStaleUnoVulnerabilities(member.id);

    const drawUntilPlayable =
      this.settings.gameMode === 'no_mercy' || this.settings.houseRules.drawUntilPlayable;

    if (drawUntilPlayable) {
      const prevCount = member.hand.length;
      let drawnCount = 0;
      let playableDrawn: Card | null = null;
      const maxDraws = this.settings.gameMode === 'no_mercy' ? 30 : 25;
      while (drawnCount < maxDraws) {
        const drawn = this.giveCards(member, 1)[0];
        if (!drawn) break;
        drawnCount++;
        if (this.settings.gameMode === 'no_mercy' && member.hand.length >= MERCY_LIMIT) {
          break;
        }
        if (canPlayCard(drawn, topCard, this.activeColor, 0, this.settings.houseRules, this.settings.gameMode)) {
          playableDrawn = drawn;
          break;
        }
      }
      let animMs = this.emitCardsDrawn(member, drawnCount, prevCount, isAuto ? 'auto' : 'draw');
      this.addLog(
        isAuto
          ? `${member.name} had no playable card — auto-drew ${drawnCount} card${drawnCount === 1 ? '' : 's'}.`
          : `${member.name} drew ${drawnCount} card${drawnCount === 1 ? '' : 's'}.`
      );
      if (isAuto) {
        this.broadcastEvent('auto_drew', {
          playerId: member.id,
          name: member.name,
          count: drawnCount,
          playableDrawn: Boolean(playableDrawn),
          reason: 'no_playable',
        });
      }
      const koStatus = this.checkMercyElimination(member);
      if (koStatus === 'round_over') return;
      if (koStatus === 'eliminated') {
        this.currentTurnIndex = getNextIndex(this.currentTurnIndex, this.direction, this.players.length, 1, this.isSeatInactive);
        this.startTurnTimer(Math.max(animMs, 1850));
        this.broadcastState();
        return;
      }
      if (playableDrawn) {
        this.drawnPlayableCardId = playableDrawn.id;
        this.startTurnTimer(animMs);
        this.broadcastState();
        return;
      }
      this.currentTurnIndex = getNextIndex(this.currentTurnIndex, this.direction, this.players.length, 1, this.isSeatInactive);
      this.startTurnTimer(animMs);
      this.broadcastState();
      return;
    }

    // Standard rule: draw 1 card; if playable, player may play it or keep & pass
    const prevCount = member.hand.length;
    const drawn = this.giveCards(member, 1)[0];
    if (!drawn) {
      this.currentTurnIndex = getNextIndex(this.currentTurnIndex, this.direction, this.players.length, 1, this.isSeatInactive);
      this.startTurnTimer(400);
      this.broadcastState();
      return;
    }

    const animMs = this.emitCardsDrawn(member, 1, prevCount, isAuto ? 'auto' : 'draw');
    const canPlayDrawn = canPlayCard(drawn, topCard, this.activeColor, 0, this.settings.houseRules, this.settings.gameMode);
    this.addLog(isAuto ? `${member.name} had no playable card — auto-drew 1 card.` : `${member.name} drew 1 card.`);
    if (isAuto) {
      this.broadcastEvent('auto_drew', {
        playerId: member.id,
        name: member.name,
        count: 1,
        playableDrawn: canPlayDrawn,
        reason: 'no_playable',
      });
    }
    if (canPlayDrawn) {
      this.drawnPlayableCardId = drawn.id;
      this.startTurnTimer(animMs);
      this.broadcastState();
      return;
    }

    this.currentTurnIndex = getNextIndex(this.currentTurnIndex, this.direction, this.players.length, 1, this.isSeatInactive);
    this.startTurnTimer(animMs);
    this.broadcastState();
  }

  private onPassTurn(member: InternalPlayer): void {
    if (this.phase !== 'playing' || (this.gameStartAt && Date.now() < this.gameStartAt) || this.isActionLocked()) return;
    const currentPlayer = this.players[this.currentTurnIndex];
    if (!currentPlayer || currentPlayer.id !== member.id) {
      this.sendTo(member.ws, 'error_toast', { message: 'Wait for your turn to pass.' });
      return;
    }
    if (
      this.pendingChallenge ||
      this.pendingStartWildPlayerId ||
      this.pendingFlipWildPlayerId ||
      this.pendingRoulettePlayerId ||
      this.pendingSwapPlayerId
    ) {
      this.sendTo(member.ws, 'error_toast', { message: 'Complete the active prompt first.' });
      return;
    }

    // Case 1: Already drew a playable card — keep it and pass turn (unless Forced Play OR official No Mercy rule 2.5)
    if (this.drawnPlayableCardId) {
      if (this.settings.gameMode === 'no_mercy') {
        this.sendTo(member.ws, 'error_toast', {
          message: 'No Mercy rule: you must play the playable card you drew!',
        });
        return;
      }
      if (this.settings.houseRules.forcedPlay) {
        this.sendTo(member.ws, 'error_toast', { message: 'Forced Play is ON — you must play the drawn card!' });
        return;
      }
      this.drawnPlayableCardId = null;
      this.addLog(`${member.name} kept the drawn card and passed.`);
      this.currentTurnIndex = getNextIndex(this.currentTurnIndex, this.direction, this.players.length, 1, this.isSeatInactive);
      this.startTurnTimer(350);
      this.broadcastState();
      return;
    }

    // Case 2: Player tapped Pass directly on their turn without drawing first
    const topCard = this.discardPile[this.discardPile.length - 1];
    if (this.pendingDrawCount > 0) {
      const count = this.pendingDrawCount;
      const prevCount = member.hand.length;
      this.pendingDrawCount = 0;
      const drawn = this.giveCards(member, count);
      let animMs = this.emitCardsDrawn(member, drawn.length, prevCount, 'pass');
      this.addLog(`${member.name} drew ${count} stacked cards and passed.`);
      const koStatus = this.checkMercyElimination(member);
      if (koStatus === 'round_over') return;
      if (koStatus === 'eliminated') animMs = Math.max(animMs, 1850);
      this.currentTurnIndex = getNextIndex(this.currentTurnIndex, this.direction, this.players.length, 1, this.isSeatInactive);
      this.startTurnTimer(animMs);
      this.broadcastState();
      return;
    }

    if (this.settings.houseRules.forcedPlay && topCard) {
      const hasPlayable = member.hand.some((c) =>
        canPlayCard(c, topCard, this.activeColor, 0, this.settings.houseRules, this.settings.gameMode)
      );
      if (hasPlayable) {
        this.sendTo(member.ws, 'error_toast', { message: 'Forced Play is ON — you must play a playable card!' });
        return;
      }
    }

    this.clearStaleUnoVulnerabilities(member.id);
    const prevCount = member.hand.length;
    const drawn = this.giveCards(member, 1);
    let animMs = this.emitCardsDrawn(member, drawn.length, prevCount, 'pass');
    this.addLog(`${member.name} drew 1 card and passed.`);
    const koStatus = this.checkMercyElimination(member);
    if (koStatus === 'round_over') return;
    if (koStatus === 'eliminated') animMs = Math.max(animMs, 1850);
    this.currentTurnIndex = getNextIndex(this.currentTurnIndex, this.direction, this.players.length, 1, this.isSeatInactive);
    this.startTurnTimer(animMs);
    this.broadcastState();
  }

  private onCallUno(member: InternalPlayer): void {
    if (this.phase !== 'playing' || member.isSpectator || member.eliminated || member.hasLeft) return;
    // Strictly allow UNO! ONLY when holding 1 or 2 cards
    if (member.hand.length > 2 || member.hand.length < 1) {
      this.sendTo(member.ws, 'error_toast', { message: 'Press UNO! only when you have 1 or 2 cards left.' });
      return;
    }
    if (member.calledUno) {
      return;
    }
    member.calledUno = true;
    member.vulnerableUno = false;
    this.addLog(`${member.name} shouted UNO!`);
    this.broadcastEvent('uno_called', { playerId: member.id, name: member.name });
    this.broadcastState();
  }

  private onCatchUno(member: InternalPlayer, targetPlayerId: string): void {
    if (this.phase !== 'playing' || member.isSpectator || member.eliminated || member.hasLeft) return;
    if (member.id === targetPlayerId) return;
    const target = this.players.find((p) => p.id === targetPlayerId && !p.hasLeft && !p.eliminated);
    if (!target || !target.vulnerableUno || target.hand.length !== 1) return;

    target.vulnerableUno = false;
    target.calledUno = false;
    const prevCount = target.hand.length;
    const drawn = this.giveCards(target, 2);
    this.emitCardsDrawn(target, drawn.length, prevCount, 'catch');
    this.addLog(`${member.name} caught ${target.name} not saying UNO! (+2 penalty cards)`);
    this.broadcastEvent('uno_caught', {
      catcherName: member.name,
      targetId: target.id,
      targetName: target.name,
    });
    this.broadcastState();
  }

  private getTargetScore(): number {
    return this.settings.gameMode === 'no_mercy' ? 1000 : 500;
  }

  private endRound(winner: InternalPlayer, reason?: string): void {
    this.clearTimers();

    // Calculate each player's official remaining hand card-value points using mode-specific Mattel values
    const handPointsByPlayer = new Map<string, number>();
    let opponentHandPoints = 0;
    let mercyKoCount = 0;
    for (const p of this.players) {
      if (p.id !== winner.id && !p.hasLeft && p.eliminated) {
        mercyKoCount++;
      }
      const hp =
        p.id === winner.id || p.hasLeft || p.eliminated
          ? 0
          : sumHandPoints(p.hand, this.settings.gameMode);
      handPointsByPlayer.set(p.id, hp);
      if (p.id !== winner.id && !p.hasLeft && !p.eliminated) {
        opponentHandPoints += hp;
      }
    }
    // Official UNO No Mercy (2.8): +250 bonus for each player knocked out by Mercy (ignoring their KO'd hand)
    const mercyBonusPoints = this.settings.gameMode === 'no_mercy' ? mercyKoCount * 250 : 0;
    const pointsEarned = opponentHandPoints + mercyBonusPoints;
    winner.score += pointsEarned;

    const targetScore = this.getTargetScore();

    const scores = this.players
      .map((p) => {
        const isWinner = p.id === winner.id;
        const handPoints = handPointsByPlayer.get(p.id) ?? 0;
        return {
          playerId: p.id,
          name: p.name,
          avatarColor: p.avatarColor,
          isWinner,
          handPoints,
          roundPoints: isWinner ? pointsEarned : handPoints,
          totalScore: p.score,
          cardsLeft: p.hand.length,
          hasLeft: p.hasLeft,
          eliminated: p.eliminated,
        };
      })
      .sort((a, b) => {
        if (a.isWinner !== b.isWinner) return a.isWinner ? -1 : 1;
        if (a.hasLeft !== b.hasLeft) return a.hasLeft ? 1 : -1;
        if (a.handPoints !== b.handPoints) return a.handPoints - b.handPoints;
        return b.totalScore - a.totalScore;
      });

    this.roundSummary = {
      winnerId: winner.id,
      winnerName: winner.name,
      pointsEarned,
      mercyBonusPoints: mercyBonusPoints > 0 ? mercyBonusPoints : undefined,
      targetScore,
      reason,
      scores,
    };

    const activeHumansOrBots = this.players.filter((p) => !p.hasLeft).length;
    const isMatchOver = this.settings.scoreMode === 'single' || winner.score >= targetScore || activeHumansOrBots < 2;
    if (isMatchOver) {
      this.phase = 'match_over';
      this.matchWinner = {
        playerId: winner.id,
        name: winner.name,
        totalScore: winner.score,
      };
      this.addLog(`${winner.name} won the match with ${winner.score} points!`);
    } else {
      this.phase = 'round_over';
      this.addLog(
        `${winner.name} won Round ${this.roundNumber} (+${pointsEarned} pts, total ${winner.score}/${targetScore}).`
      );
    }

    this.broadcastState();
  }

  private startTurnTimer(delayBeforeActionMs = 0): void {
    this.clearTimers();
    if (this.phase !== 'playing') return;

    const actingPlayer = this.getActingPlayer();
    if (!actingPlayer) return;

    const safeDelay = Math.max(0, Math.min(2600, Math.round(delayBeforeActionMs)));
    this.actionLockUntil = safeDelay > 0 ? Date.now() + safeDelay : null;

    const timeoutMs = this.settings.turnTimeSec * 1000 + safeDelay;
    this.turnDeadline = Date.now() + timeoutMs;

    const hasBlockingPrompt =
      Boolean(this.pendingStartWildPlayerId) ||
      Boolean(this.pendingFlipWildPlayerId) ||
      Boolean(this.pendingRoulettePlayerId) ||
      Boolean(this.pendingChallenge) ||
      Boolean(this.pendingSwapPlayerId) ||
      Boolean(this.drawnPlayableCardId);

    if (actingPlayer.isBot) {
      const botDelay = Math.max(950, safeDelay + 420);
      this.botTimer = setTimeout(() => this.runBotMove(actingPlayer), botDelay);
    } else if (!hasBlockingPrompt) {
      // Automatic draw when a human player has zero playable cards (waits until previous animation completes)
      const topCard = this.discardPile[this.discardPile.length - 1] ?? null;
      const hasAnyPlayable = actingPlayer.hand.some((c) =>
        canPlayCard(c, topCard, this.activeColor, this.pendingDrawCount, this.settings.houseRules, this.settings.gameMode)
      );
      if (!hasAnyPlayable) {
        const anyOpponentVulnerable = this.players.some(
          (p) => p.id !== actingPlayer.id && !p.hasLeft && !p.eliminated && p.vulnerableUno && p.hand.length === 1
        );
        const delayMs = Math.max(anyOpponentVulnerable ? 1800 : 750, safeDelay + 350);
        const expectedTurnPlayerId = actingPlayer.id;
        this.autoDrawTimer = setTimeout(() => {
          this.autoDrawTimer = null;
          if (this.phase !== 'playing') return;
          if (
            this.pendingStartWildPlayerId ||
            this.pendingFlipWildPlayerId ||
            this.pendingRoulettePlayerId ||
            this.pendingChallenge ||
            this.pendingSwapPlayerId ||
            this.drawnPlayableCardId
          ) {
            return;
          }
          const current = this.players[this.currentTurnIndex];
          if (!current || current.id !== expectedTurnPlayerId) return;
          const liveTop = this.discardPile[this.discardPile.length - 1] ?? null;
          const stillUnplayable = !current.hand.some((c) =>
            canPlayCard(c, liveTop, this.activeColor, this.pendingDrawCount, this.settings.houseRules, this.settings.gameMode)
          );
          if (stillUnplayable) {
            this.onDrawCard(current, true);
          }
        }, delayMs);
      }
    }

    this.turnTimer = setTimeout(() => {
      this.handleTurnTimeout();
    }, timeoutMs);
  }

  private getActingPlayer(): InternalPlayer | null {
    if (this.pendingStartWildPlayerId) {
      return this.players.find((p) => p.id === this.pendingStartWildPlayerId && !p.hasLeft && !p.eliminated) ?? null;
    }
    if (this.pendingFlipWildPlayerId) {
      return this.players.find((p) => p.id === this.pendingFlipWildPlayerId && !p.hasLeft && !p.eliminated) ?? null;
    }
    if (this.pendingRoulettePlayerId) {
      return this.players.find((p) => p.id === this.pendingRoulettePlayerId && !p.hasLeft && !p.eliminated) ?? null;
    }
    if (this.pendingChallenge) {
      return this.players.find((p) => p.id === this.pendingChallenge!.challengerId && !p.hasLeft && !p.eliminated) ?? null;
    }
    if (this.pendingSwapPlayerId) {
      return this.players.find((p) => p.id === this.pendingSwapPlayerId && !p.hasLeft && !p.eliminated) ?? null;
    }
    const cur = this.players[this.currentTurnIndex];
    if (cur && !cur.hasLeft && !cur.eliminated) return cur;
    return this.getActivePlayers()[0] ?? null;
  }

  private handleTurnTimeout(): void {
    if (this.phase !== 'playing') return;
    this.actionLockUntil = null;
    const acting = this.getActingPlayer();
    if (!acting) return;

    const sideColors = this.getSideColors();

    if (this.pendingStartWildPlayerId === acting.id) {
      this.onChooseStartColor(acting, sideColors[randomInt(0, sideColors.length)]);
      return;
    }

    if (this.pendingFlipWildPlayerId === acting.id) {
      this.onChooseFlipColor(acting, sideColors[randomInt(0, sideColors.length)]);
      return;
    }

    if (this.pendingRoulettePlayerId === acting.id) {
      this.onChooseRouletteColor(acting, sideColors[randomInt(0, sideColors.length)]);
      return;
    }

    if (this.pendingChallenge?.challengerId === acting.id) {
      this.onChallengeWild4(acting, 'accept');
      return;
    }

    if (this.pendingSwapPlayerId === acting.id) {
      const other = this.getActivePlayers().find((p) => p.id !== acting.id);
      if (other) this.onSwapHand(acting, other.id);
      return;
    }

    if (this.drawnPlayableCardId) {
      if (this.settings.houseRules.forcedPlay || this.settings.gameMode === 'no_mercy') {
        const card = acting.hand.find((c) => c.id === this.drawnPlayableCardId);
        if (card) {
          this.onPlayCard(acting, card.id, this.pickBestColor(acting.hand));
          return;
        }
      }
      this.onPassTurn(acting);
      return;
    }

    this.addLog(`${acting.name} ran out of time — auto-drew.`);
    if (this.pendingDrawCount > 0) {
      this.onDrawCard(acting);
      return;
    }
    const prevCount = acting.hand.length;
    const drawn = this.giveCards(acting, 1);
    let animMs = this.emitCardsDrawn(acting, drawn.length, prevCount, 'timeout');
    const koStatus = this.checkMercyElimination(acting);
    if (koStatus === 'round_over') return;
    if (koStatus === 'eliminated') animMs = Math.max(animMs, 1850);
    this.currentTurnIndex = getNextIndex(this.currentTurnIndex, this.direction, this.players.length, 1, this.isSeatInactive);
    this.startTurnTimer(animMs);
    this.broadcastState();
  }

  private pickBestColor(hand: Card[]): ActiveColor {
    const sideColors = this.getSideColors();
    const counts = new Map<ActiveColor, number>(sideColors.map((c) => [c, 0]));
    for (const c of hand) {
      if (c.color !== 'wild' && counts.has(c.color)) {
        counts.set(c.color, (counts.get(c.color) ?? 0) + 1);
      }
    }
    let best = sideColors[0];
    let max = -1;
    for (const color of sideColors) {
      const count = counts.get(color) ?? 0;
      if (count > max) {
        max = count;
        best = color;
      }
    }
    return best;
  }

  private runBotMove(bot: InternalPlayer): void {
    if (this.phase !== 'playing' || bot.hasLeft || bot.eliminated) return;

    if (this.pendingStartWildPlayerId === bot.id) {
      this.onChooseStartColor(bot, this.pickBestColor(bot.hand));
      return;
    }

    if (this.pendingFlipWildPlayerId === bot.id) {
      this.onChooseFlipColor(bot, this.pickBestColor(bot.hand));
      return;
    }

    if (this.pendingRoulettePlayerId === bot.id) {
      const sideColors = this.getSideColors();
      this.onChooseRouletteColor(bot, sideColors[randomInt(0, sideColors.length)]);
      return;
    }

    if (this.pendingChallenge?.challengerId === bot.id) {
      const shouldChallenge = randomInt(0, 10) < 3;
      this.onChallengeWild4(bot, shouldChallenge ? 'challenge' : 'accept');
      return;
    }

    if (this.pendingSwapPlayerId === bot.id) {
      const target = this.getActivePlayers()
        .filter((p) => p.id !== bot.id)
        .sort((a, b) => a.hand.length - b.hand.length)[0];
      if (target) this.onSwapHand(bot, target.id);
      return;
    }

    const topCard = this.discardPile[this.discardPile.length - 1] ?? null;

    if (this.drawnPlayableCardId) {
      const card = bot.hand.find((c) => c.id === this.drawnPlayableCardId);
      if (card) {
        if (bot.hand.length === 2 && randomInt(0, 10) < 7) bot.calledUno = true;
        this.onPlayCard(bot, card.id, this.pickBestColor(bot.hand));
        return;
      }
    }

    const playable = bot.hand.filter((c) =>
      canPlayCard(c, topCard, this.activeColor, this.pendingDrawCount, this.settings.houseRules, this.settings.gameMode)
    );

    if (playable.length > 0) {
      const chosen = playable.find((c) => c.color !== 'wild') ?? playable[0];
      if (bot.hand.length === 2 && randomInt(0, 10) < 7) {
        bot.calledUno = true;
      }
      this.onPlayCard(bot, chosen.id, this.pickBestColor(bot.hand));
    } else {
      this.onDrawCard(bot);
    }
  }

  private onSendChat(member: InternalPlayer, rawText: string): void {
    if (member.isSpectator) return;
    const res = this.chat.addPlayerMessage(member.id, member.name, member.avatarColor, rawText);
    if (!res.ok) {
      this.sendTo(member.ws, 'error_toast', { message: res.error });
      return;
    }
    this.broadcastEvent('chat_message', res.message, undefined, false);
  }

  private onSendReaction(member: InternalPlayer, emoji: string): void {
    if (member.isSpectator) return;
    if (!ALLOWED_EMOJIS.has(emoji)) return;
    const now = Date.now();
    if (now - member.lastReactionAt < 1200) return;
    member.lastReactionAt = now;
    this.broadcastEvent(
      'emoji_reaction',
      {
        id: randomUUID(),
        playerId: member.id,
        name: member.name,
        emoji,
      },
      undefined,
      false
    );
  }

  // ---- WebRTC Voice Signaling (seated players only; capacity matches room maxPlayers) ----

  private onVoiceJoin(member: InternalPlayer): void {
    if (member.isSpectator || member.isBot || member.hasLeft || member.inVoice) return;
    const currentVoice = this.players.filter((m) => !m.isSpectator && !m.isBot && !m.hasLeft && m.inVoice);
    const maxVoiceUsers = this.settings.maxPlayers;
    if (currentVoice.length >= maxVoiceUsers) {
      this.sendTo(member.ws, 'error_toast', {
        message: `Voice channel is full (max ${maxVoiceUsers} room members).`,
      });
      return;
    }
    member.inVoice = true;
    member.voiceMuted = member.hostMuted;
    const existingPeerIds = currentVoice.map((m) => m.id);
    this.sendTo(member.ws, 'voice_joined', { peers: existingPeerIds });
    this.broadcastEvent('voice_peer_joined', { playerId: member.id, name: member.name }, member.id, false);
    this.broadcastState();
  }

  private onVoiceLeave(member: InternalPlayer): void {
    if (member.isSpectator || !member.inVoice) return;
    member.inVoice = false;
    this.broadcastEvent('voice_peer_left', { playerId: member.id }, undefined, false);
    this.broadcastState();
  }

  private onVoiceMuteState(member: InternalPlayer, muted: boolean): void {
    if (member.isSpectator || !member.inVoice) return;
    member.voiceMuted = member.hostMuted ? true : muted;
    this.broadcastState();
  }

  private onVoiceHostMute(member: InternalPlayer, targetId: string, muted: boolean): void {
    if (!member.isHost) return;
    const target = this.players.find((p) => p.id === targetId && !p.hasLeft);
    if (!target) return;
    target.hostMuted = muted;
    if (muted) target.voiceMuted = true;
    this.sendTo(target.ws, 'voice_host_muted', { muted });
    this.broadcastState();
  }

  private onVoiceSignal(member: InternalPlayer, payload: Record<string, unknown>): void {
    if (member.isSpectator || !member.inVoice) return;
    const toId = String(payload.to ?? '');
    const signalType = payload.type;
    if (signalType !== 'offer' && signalType !== 'answer' && signalType !== 'ice') return;

    const target = this.players.find((p) => p.id === toId && !p.hasLeft);
    if (!target || !target.inVoice || !target.ws) return;

    this.sendTo(target.ws, 'voice_signal', {
      from: member.id,
      type: signalType,
      data: payload.data,
    });
  }

  private formatCardName(card: Card): string {
    const labelMap: Record<string, string> = {
      skip: 'Skip',
      skip_all: 'Skip Everyone',
      reverse: 'Reverse',
      draw1: 'Draw 1',
      draw2: 'Draw 2',
      draw4: 'Draw 4',
      draw5: 'Draw 5',
      discard_all: 'Discard All',
      flip: 'Flip',
      wild: 'Wild',
      wild_draw2: 'Wild Draw 2',
      wild4: 'Wild Draw 4',
      wild_rev4: 'Wild Reverse +4',
      wild6: 'Wild Draw 6',
      wild10: 'Wild Draw 10',
      wild_roulette: 'Wild Color Roulette',
      wild_draw_color: 'Wild Draw Color',
    };
    const val = labelMap[card.value] ?? card.value;
    if (card.color === 'wild') return val;
    return `${card.color[0].toUpperCase()}${card.color.slice(1)} ${val}`;
  }
}
