export type LightColor = 'red' | 'yellow' | 'green' | 'blue';
export type DarkColor = 'pink' | 'teal' | 'orange' | 'purple';
export type ActiveColor = LightColor | DarkColor;
export type CardColor = ActiveColor | 'wild';

export type GameMode = 'classic' | 'no_mercy' | 'flip';
export type FlipSide = 'light' | 'dark';
export type RoomVisibility = 'public' | 'private';

export type CardValue =
  | '0'
  | '1'
  | '2'
  | '3'
  | '4'
  | '5'
  | '6'
  | '7'
  | '8'
  | '9'
  | 'skip'
  | 'skip_all'
  | 'reverse'
  | 'draw1'
  | 'draw2'
  | 'draw4'
  | 'draw5'
  | 'discard_all'
  | 'flip'
  | 'wild'
  | 'wild_draw2'
  | 'wild4'
  | 'wild_rev4'
  | 'wild6'
  | 'wild10'
  | 'wild_roulette'
  | 'wild_draw_color';

export interface CardFace {
  color: CardColor;
  value: CardValue;
}

export interface Card {
  id: string;
  color: CardColor;
  value: CardValue;
  /** Opposite face used in UNO Flip mode (never exposed as hidden future info; flipped server-side) */
  backColor?: CardColor;
  backValue?: CardValue;
}

export interface HouseRules {
  stacking: boolean;
  jumpIn: boolean;
  sevenZeroSwap: boolean;
  drawUntilPlayable: boolean;
  forcedPlay: boolean;
}

export type ScoreMode = 'single' | '500';

export interface RoomSettings {
  gameMode: GameMode;
  visibility: RoomVisibility;
  roomName: string;
  scoreMode: ScoreMode;
  houseRules: HouseRules;
  turnTimeSec: number;
  maxPlayers: number;
  maxSpectators: number;
}

export interface OpenRoomSummary {
  code: string;
  roomName: string;
  visibility: RoomVisibility;
  gameMode: GameMode;
  phase: GamePhase;
  playerCount: number;
  maxPlayers: number;
  spectatorCount: number;
  maxSpectators: number;
  hostName: string;
  scoreMode: ScoreMode;
}

export interface PlayerPublic {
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
  cardCount: number;
  score: number;
  calledUno: boolean;
  vulnerableUno: boolean;
  inVoice: boolean;
  voiceMuted: boolean;
  hostMuted: boolean;
}

export interface ChatMessage {
  id: string;
  playerId: string | null;
  senderName: string;
  senderColor: string;
  text: string;
  timestamp: number;
  type: 'chat' | 'system';
}

export interface GameLogEntry {
  id: string;
  text: string;
  timestamp: number;
  color?: ActiveColor;
}

export type ChallengeCardValue = 'wild4' | 'wild_draw2' | 'wild_draw_color';

export interface PendingChallengePublic {
  challengerId: string;
  offenderId: string;
  offenderName: string;
  cardValue: ChallengeCardValue;
  chosenColor: ActiveColor;
  previousColor: ActiveColor;
}

export interface RoundSummary {
  winnerId: string;
  winnerName: string;
  pointsEarned: number;
  mercyBonusPoints?: number;
  targetScore: number;
  reason?: string;
  scores: Array<{
    playerId: string;
    name: string;
    avatarColor: string;
    isWinner: boolean;
    handPoints: number;
    roundPoints: number;
    totalScore: number;
    cardsLeft: number;
    hasLeft?: boolean;
    eliminated?: boolean;
  }>;
}

export type GamePhase = 'lobby' | 'playing' | 'round_over' | 'match_over';

export interface CardsDrawnEvent {
  id: string;
  playerId: string;
  name: string;
  count: number;
  prevCount: number;
  newCount: number;
  reason: 'draw' | 'auto' | 'stack' | 'penalty' | 'roulette' | 'catch' | 'timeout' | 'pass';
  animMs: number;
}

export interface CardActionEvent {
  id: string;
  playerId: string;
  playerName: string;
  cardValue: CardValue;
  activeColor: ActiveColor;
  label: string;
  subtitle?: string;
  animMs: number;
}

export interface EliminationBlastEvent {
  id: string;
  playerId: string;
  name: string;
  cardsCount: number;
  animMs: number;
}

export interface ClientRoomState {
  roomCode: string;
  phase: GamePhase;
  settings: RoomSettings;
  flipSide: FlipSide;
  players: PlayerPublic[];
  spectators: PlayerPublic[];
  myId: string;
  myHand: Card[];
  playableCardIds: string[];
  jumpInCardIds: string[];
  topCard: Card | null;
  recentDiscardCards: Card[];
  activeColor: ActiveColor | null;
  direction: 1 | -1;
  currentTurnPlayerId: string | null;
  turnDeadline: number | null;
  gameStartAt: number | null;
  actionLockUntil: number | null;
  drawPileCount: number;
  discardPileCount: number;
  pendingDrawCount: number;
  drawnPlayableCardId: string | null;
  pendingStartWildPlayerId: string | null;
  pendingFlipWildPlayerId: string | null;
  pendingRoulettePlayerId: string | null;
  pendingChallenge: PendingChallengePublic | null;
  pendingSwapPlayerId: string | null;
  roundNumber: number;
  roundSummary: RoundSummary | null;
  matchWinner: { playerId: string; name: string; totalScore: number } | null;
  chat: ChatMessage[];
  gameLog: GameLogEntry[];
  voicePeers: string[];
}

export interface PlayerProfileStats {
  id: string;
  username: string;
  displayName: string;
  avatarColor: string;
  gamesPlayed: number;
  wins: number;
  totalPoints: number;
  winRate: number;
  recentMatches: Array<{
    matchId: string;
    roomCode: string;
    finishedAt: string;
    scoreMode: string;
    winnerName: string;
    playerScore: number;
    placement: number;
    won: boolean;
  }>;
}

export interface LeaderboardEntry {
  rank: number;
  username: string;
  displayName: string;
  avatarColor: string;
  wins: number;
  gamesPlayed: number;
  winRate: number;
  totalPoints: number;
}

export const LIGHT_COLORS: LightColor[] = ['red', 'blue', 'green', 'yellow'];
export const DARK_COLORS: DarkColor[] = ['pink', 'teal', 'orange', 'purple'];

export const AVATAR_COLORS = [
  '#D72600',
  '#0956BF',
  '#379711',
  '#D97706',
  '#0E7490',
  '#BE185D',
  '#4F46E5',
  '#047857',
] as const;

export const DEFAULT_HOUSE_RULES: HouseRules = {
  stacking: false,
  jumpIn: false,
  sevenZeroSwap: false,
  drawUntilPlayable: false,
  forcedPlay: false,
};

export const DEFAULT_ROOM_SETTINGS: RoomSettings = {
  gameMode: 'classic',
  visibility: 'public',
  roomName: '',
  scoreMode: 'single',
  houseRules: { ...DEFAULT_HOUSE_RULES },
  turnTimeSec: 30,
  maxPlayers: 4,
  maxSpectators: 4,
};

export const GAME_MODE_LABELS: Record<GameMode, { name: string; short: string; tagline: string }> = {
  classic: {
    name: 'Classic UNO',
    short: 'Classic',
    tagline: 'Official 108-card deck, Wild +4 challenge, and optional house rules.',
  },
  no_mercy: {
    name: "UNO No Mercy",
    short: 'No Mercy',
    tagline: 'Brutal +4/+6/+10 stacking, Skip Everyone, Discard All, Color Roulette & 25-card KO.',
  },
  flip: {
    name: 'UNO Flip!',
    short: 'Flip',
    tagline: 'Double-sided Light & Dark decks — play Flip to turn the whole table to Dark Side (+5 & Skip All).',
  },
};

const COLOR_SORT_ORDER: Record<CardColor, number> = {
  red: 0,
  blue: 1,
  green: 2,
  yellow: 3,
  pink: 4,
  teal: 5,
  orange: 6,
  purple: 7,
  wild: 8,
};

const VALUE_SORT_ORDER: Record<CardValue, number> = {
  '0': 0,
  '1': 1,
  '2': 2,
  '3': 3,
  '4': 4,
  '5': 5,
  '6': 6,
  '7': 7,
  '8': 8,
  '9': 9,
  skip: 10,
  skip_all: 11,
  reverse: 12,
  draw1: 13,
  draw2: 14,
  draw4: 15,
  draw5: 16,
  discard_all: 17,
  flip: 18,
  wild: 19,
  wild_draw2: 20,
  wild4: 21,
  wild_rev4: 22,
  wild6: 23,
  wild10: 24,
  wild_roulette: 25,
  wild_draw_color: 26,
};

export function sortUnoHand(hand: Card[]): Card[] {
  return [...hand].sort((a, b) => {
    const colorDiff = (COLOR_SORT_ORDER[a.color] ?? 99) - (COLOR_SORT_ORDER[b.color] ?? 99);
    if (colorDiff !== 0) return colorDiff;
    const valueDiff = (VALUE_SORT_ORDER[a.value] ?? 99) - (VALUE_SORT_ORDER[b.value] ?? 99);
    if (valueDiff !== 0) return valueDiff;
    return a.id.localeCompare(b.id);
  });
}
