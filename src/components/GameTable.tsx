import {
  AlertTriangle,
  ArrowRightLeft,
  BellRing,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Eye,
  Flame,
  Hand,
  Layers,
  LayoutGrid,
  LogOut,
  Maximize2,
  Mic,
  MicOff,
  Moon,
  RefreshCw,
  RotateCcw,
  RotateCw,
  ShieldAlert,
  Skull,
  Smartphone,
  Smile,
  Sun,
  Trophy,
  WifiOff,
  X,
} from 'lucide-react';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  getBoardSurfaceStyle,
  type TableCustomization,
} from '../shared/customization';
import {
  DARK_COLORS,
  GAME_MODE_LABELS,
  LIGHT_COLORS,
  sortUnoHand,
  type ActiveColor,
  type Card,
  type CardActionEvent,
  type CardsDrawnEvent,
  type ClientRoomState,
  type EliminationBlastEvent,
  type PlayerPublic,
} from '../shared/types';
import {
  ActionCardOverlay,
  type ActiveDrawFlight,
  AnimatedCounter,
  CrackedScreenOverlay,
  DrawFlightOverlay,
  EliminationBlastOverlay,
  UnoShoutOverlay,
  VictorySprinklesCanvas,
} from './TableEffects';
import { UNO_COLORS, UnoCard } from './UnoCard';

export interface FloatingReaction {
  id: string;
  playerId: string;
  emoji: string;
}

const QUICK_EMOJIS = ['🔥', '😂', '😱', '👏', '💀', '❤️', '😤', '🎉'];

/** Deterministic subtle physical angle/offset per card ID so each played card stays stacked where it landed */
function getDiscardCardPose(cardId: string): { rot: number; x: number; y: number; fromX: number; fromRot: number } {
  let hash = 0;
  for (let i = 0; i < cardId.length; i++) {
    hash = (hash * 31 + cardId.charCodeAt(i)) | 0;
  }
  const abs = Math.abs(hash);
  const rot = (abs % 15) - 7; // -7deg .. +7deg
  const x = ((abs >> 4) % 11) - 5; // -5px .. +5px
  const y = ((abs >> 8) % 7) - 3; // -3px .. +3px
  const fromX = ((abs >> 12) % 2 === 0 ? -1 : 1) * (16 + ((abs >> 13) % 16));
  const fromRot = rot + (fromX > 0 ? 12 : -12);
  return { rot, x, y, fromX, fromRot };
}

interface GameTableProps {
  state: ClientRoomState;
  colorBlind: boolean;
  customization: TableCustomization;
  isFullscreen: boolean;
  onToggleFullscreen: () => void;
  speakingMap: Record<string, boolean>;
  reactions: FloatingReaction[];
  latestDrawEvent: CardsDrawnEvent | null;
  latestActionEvent: CardActionEvent | null;
  latestBlastEvent: EliminationBlastEvent | null;
  latestUnoShout: { id: string; name: string } | null;
  voicePttActive: boolean;
  voicePttHolding: boolean;
  onPttHoldChange: (holding: boolean) => void;
  onPlayCard: (cardId: string, chosenColor?: ActiveColor) => void;
  onDrawCard: () => void;
  onPassTurn: () => void;
  onChooseStartColor: (color: ActiveColor) => void;
  onChooseFlipColor: (color: ActiveColor) => void;
  onChooseRouletteColor: (color: ActiveColor) => void;
  onChallengeWild4: (action: 'accept' | 'challenge') => void;
  onSwapHand: (targetPlayerId: string) => void;
  onCallUno: () => void;
  onCatchUno: (targetPlayerId: string) => void;
  onSendReaction: (emoji: string) => void;
  onNextRound: () => void;
  onPlayAgain: () => void;
  onQuitRoom: () => void;
}

export const GameTable: React.FC<GameTableProps> = ({
  state,
  colorBlind,
  customization,
  isFullscreen,
  onToggleFullscreen,
  speakingMap,
  reactions,
  latestDrawEvent,
  latestActionEvent,
  latestBlastEvent,
  latestUnoShout,
  voicePttActive,
  voicePttHolding,
  onPttHoldChange,
  onPlayCard,
  onDrawCard,
  onPassTurn,
  onChooseStartColor,
  onChooseFlipColor,
  onChooseRouletteColor,
  onChallengeWild4,
  onSwapHand,
  onCallUno,
  onCatchUno,
  onSendReaction,
  onNextRound,
  onPlayAgain,
  onQuitRoom,
}) => {
  const [pendingWildCard, setPendingWildCard] = useState<Card | null>(null);
  const [secondsLeft, setSecondsLeft] = useState<number>(30);
  const [timerPercent, setTimerPercent] = useState<number>(100);
  const [preGameSecLeft, setPreGameSecLeft] = useState<number>(0);
  const [peekingDuringChallenge, setPeekingDuringChallenge] = useState(false);
  const [startWildMinimized, setStartWildMinimized] = useState(false);
  const [swapMinimized, setSwapMinimized] = useState(false);
  const [summaryDismissed, setSummaryDismissed] = useState(false);
  const [reactionBarOpen, setReactionBarOpen] = useState(false);
  const [allCardsOpen, setAllCardsOpen] = useState(false);
  const [landscapeHintDismissed, setLandscapeHintDismissed] = useState(false);

  // Animation & pacing state (draw flights, action bursts, elimination blast, screen crack, UNO shout)
  const tableRootRef = useRef<HTMLDivElement | null>(null);
  const deckBtnRef = useRef<HTMLButtonElement | null>(null);
  const myHandTargetRef = useRef<HTMLDivElement | null>(null);
  const seatRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const [isAnimatingLock, setIsAnimatingLock] = useState(false);
  const [drawFlights, setDrawFlights] = useState<ActiveDrawFlight[]>([]);
  const [activeActionEffect, setActiveActionEffect] = useState<CardActionEvent | null>(null);
  const [activeBlast, setActiveBlast] = useState<{
    event: EliminationBlastEvent;
    xPct: number;
    yPct: number;
    isMe: boolean;
  } | null>(null);
  const [activeUnoShout, setActiveUnoShout] = useState<{ id: string; name: string } | null>(null);
  const [screenShake, setScreenShake] = useState(false);
  const [crackFlash, setCrackFlash] = useState(false);
  const lastDrawIdRef = useRef<string | null>(null);
  const lastActionIdRef = useRef<string | null>(null);
  const lastBlastIdRef = useRef<string | null>(null);
  const lastUnoIdRef = useRef<string | null>(null);

  // 5-card hand scroll state
  const handScrollRef = useRef<HTMLDivElement | null>(null);
  const [handScrollInfo, setHandScrollInfo] = useState<{
    canLeft: boolean;
    canRight: boolean;
    startIdx: number;
    endIdx: number;
  }>({ canLeft: false, canRight: false, startIdx: 1, endIdx: 5 });

  const isChallenged = Boolean(state.pendingChallenge && state.pendingChallenge.challengerId === state.myId);
  const isDarkSide = state.flipSide === 'dark';
  const colorChoices: ActiveColor[] = isDarkSide ? DARK_COLORS : LIGHT_COLORS;
  const modeInfo = GAME_MODE_LABELS[state.settings.gameMode];

  // Always keep the player's hand sorted by color and card value (on deal, draw, flip, and swap)
  const sortedHand = useMemo(() => sortUnoHand(state.myHand), [state.myHand]);

  const updateHandScrollState = useCallback(() => {
    const el = handScrollRef.current;
    const total = sortedHand.length;
    if (!el || total <= 5) {
      setHandScrollInfo({
        canLeft: false,
        canRight: false,
        startIdx: total > 0 ? 1 : 0,
        endIdx: total,
      });
      return;
    }
    const maxScroll = Math.max(0, el.scrollWidth - el.clientWidth);
    const left = el.scrollLeft;
    const ratio = maxScroll > 0 ? left / maxScroll : 0;
    const firstHiddenOffset = Math.round(ratio * Math.max(0, total - 5));
    const startIdx = Math.min(total - 4, Math.max(1, firstHiddenOffset + 1));
    const endIdx = Math.min(total, startIdx + 4);
    setHandScrollInfo({
      canLeft: left > 6,
      canRight: left < maxScroll - 6,
      startIdx,
      endIdx,
    });
  }, [sortedHand.length]);

  useEffect(() => {
    updateHandScrollState();
    const id = window.setTimeout(updateHandScrollState, 80);
    window.addEventListener('resize', updateHandScrollState);
    return () => {
      window.clearTimeout(id);
      window.removeEventListener('resize', updateHandScrollState);
    };
  }, [updateHandScrollState, sortedHand]);

  // Opponents strip scroll state (ensures Player 1 is never clipped and all 2-10 players are reachable)
  const opponentsScrollRef = useRef<HTMLDivElement | null>(null);
  const [opponentsScrollInfo, setOpponentsScrollInfo] = useState<{
    overflows: boolean;
    canLeft: boolean;
    canRight: boolean;
  }>({ overflows: false, canLeft: false, canRight: false });

  const updateOpponentsScrollState = useCallback(() => {
    const el = opponentsScrollRef.current;
    if (!el) return;
    const maxScroll = Math.max(0, el.scrollWidth - el.clientWidth);
    setOpponentsScrollInfo({
      overflows: maxScroll > 6,
      canLeft: el.scrollLeft > 4,
      canRight: el.scrollLeft < maxScroll - 4,
    });
  }, []);

  useEffect(() => {
    updateOpponentsScrollState();
    const id = window.setTimeout(updateOpponentsScrollState, 80);
    window.addEventListener('resize', updateOpponentsScrollState);
    return () => {
      window.clearTimeout(id);
      window.removeEventListener('resize', updateOpponentsScrollState);
    };
  }, [updateOpponentsScrollState, state.players.length]);

  const scrollOpponentsBy = useCallback((dir: -1 | 1) => {
    const el = opponentsScrollRef.current;
    if (!el) return;
    const step = Math.max(120, el.clientWidth * 0.65);
    el.scrollBy({ left: dir * step, behavior: 'smooth' });
  }, []);

  const scrollHandBy = useCallback((dir: -1 | 1) => {
    const el = handScrollRef.current;
    if (!el) return;
    const step = Math.max(140, el.clientWidth * 0.62);
    el.scrollBy({ left: dir * step, behavior: 'smooth' });
  }, []);

  // Reset modal minimize states when fresh prompts appear or phase changes
  useEffect(() => {
    setPeekingDuringChallenge(false);
  }, [state.pendingChallenge?.offenderId, state.pendingChallenge?.challengerId, Boolean(state.pendingChallenge)]);

  useEffect(() => {
    setStartWildMinimized(false);
  }, [state.pendingStartWildPlayerId, state.pendingFlipWildPlayerId, state.pendingRoulettePlayerId]);

  useEffect(() => {
    setSwapMinimized(false);
  }, [state.pendingSwapPlayerId]);

  useEffect(() => {
    setSummaryDismissed(false);
  }, [state.phase, state.roundNumber]);

  // 5-second pre-game countdown timer (gives players time to switch to Landscape Fullscreen)
  useEffect(() => {
    if (!state.gameStartAt || state.phase !== 'playing') {
      setPreGameSecLeft(0);
      return;
    }
    const updatePreGame = () => {
      const remMs = Math.max(0, state.gameStartAt! - Date.now());
      setPreGameSecLeft(remMs > 0 ? Math.ceil(remMs / 1000) : 0);
    };
    updatePreGame();
    const id = window.setInterval(updatePreGame, 120);
    return () => window.clearInterval(id);
  }, [state.gameStartAt, state.phase]);

  // Turn pacing lock: next player waits until draw / action / blast animation completes
  useEffect(() => {
    if (!state.actionLockUntil || state.phase !== 'playing') {
      setIsAnimatingLock(false);
      return;
    }
    const remaining = state.actionLockUntil - Date.now();
    if (remaining <= 20) {
      setIsAnimatingLock(false);
      return;
    }
    setIsAnimatingLock(true);
    const id = window.setTimeout(() => setIsAnimatingLock(false), remaining);
    return () => window.clearTimeout(id);
  }, [state.actionLockUntil, state.phase]);

  // Spawn flying cards from deck stack to the player's hand whenever anyone draws
  useEffect(() => {
    if (!latestDrawEvent || latestDrawEvent.id === lastDrawIdRef.current) return;
    lastDrawIdRef.current = latestDrawEvent.id;

    const rootRect = tableRootRef.current?.getBoundingClientRect();
    if (!rootRect) return;

    const deckRect = deckBtnRef.current?.getBoundingClientRect();
    const fromX = deckRect ? deckRect.left - rootRect.left + deckRect.width / 2 : 64;
    const fromY = deckRect ? deckRect.top - rootRect.top + deckRect.height / 2 : rootRect.height * 0.56;

    const isMeTarget = latestDrawEvent.playerId === state.myId;
    const targetEl = isMeTarget
      ? myHandTargetRef.current
      : seatRefs.current[latestDrawEvent.playerId] ?? null;
    const targetRect = targetEl?.getBoundingClientRect();

    const toX = targetRect
      ? targetRect.left - rootRect.left + targetRect.width / 2
      : rootRect.width * 0.5;
    const toY = targetRect
      ? targetRect.top - rootRect.top + targetRect.height / 2
      : isMeTarget
      ? rootRect.height * 0.84
      : 28;

    const flight: ActiveDrawFlight = {
      event: latestDrawEvent,
      fromX,
      fromY,
      toX,
      toY,
      isMe: isMeTarget,
    };

    setDrawFlights((prev) => [...prev.slice(-2), flight]);
    const clearMs = Math.max(1250, latestDrawEvent.animMs + 220);
    const id = window.setTimeout(() => {
      setDrawFlights((prev) => prev.filter((f) => f.event.id !== latestDrawEvent.id));
    }, clearMs);
    return () => window.clearTimeout(id);
  }, [latestDrawEvent, state.myId]);

  // Action card burst overlay
  useEffect(() => {
    if (!latestActionEvent || latestActionEvent.id === lastActionIdRef.current) return;
    lastActionIdRef.current = latestActionEvent.id;
    setActiveActionEffect(latestActionEvent);
    const id = window.setTimeout(() => {
      setActiveActionEffect((prev) => (prev?.id === latestActionEvent.id ? null : prev));
    }, Math.max(900, latestActionEvent.animMs));
    return () => window.clearTimeout(id);
  }, [latestActionEvent]);

  // UNO! shout golden comic burst overlay
  useEffect(() => {
    if (!latestUnoShout || latestUnoShout.id === lastUnoIdRef.current) return;
    lastUnoIdRef.current = latestUnoShout.id;
    setActiveUnoShout(latestUnoShout);
    const id = window.setTimeout(() => {
      setActiveUnoShout((prev) => (prev?.id === latestUnoShout.id ? null : prev));
    }, 1400);
    return () => window.clearTimeout(id);
  }, [latestUnoShout]);

  // Elimination Blast + Screen Shake + Cracked Screen Glass impact
  useEffect(() => {
    if (!latestBlastEvent || latestBlastEvent.id === lastBlastIdRef.current) return;
    lastBlastIdRef.current = latestBlastEvent.id;

    const isMeTarget = latestBlastEvent.playerId === state.myId;
    let xPct = 50;
    let yPct = 50;
    const rootRect = tableRootRef.current?.getBoundingClientRect();
    if (!isMeTarget && rootRect) {
      const seatRect = seatRefs.current[latestBlastEvent.playerId]?.getBoundingClientRect();
      if (seatRect) {
        xPct = Math.min(88, Math.max(12, ((seatRect.left - rootRect.left + seatRect.width / 2) / rootRect.width) * 100));
        yPct = Math.min(82, Math.max(10, ((seatRect.top - rootRect.top + seatRect.height / 2) / rootRect.height) * 100));
      } else {
        yPct = 14;
      }
    }

    setActiveBlast({ event: latestBlastEvent, xPct, yPct, isMe: isMeTarget });
    setScreenShake(true);
    setCrackFlash(true);

    const shakeTimer = window.setTimeout(() => setScreenShake(false), 560);
    const blastTimer = window.setTimeout(() => {
      setActiveBlast((prev) => (prev?.event.id === latestBlastEvent.id ? null : prev));
    }, Math.max(1650, latestBlastEvent.animMs));
    const crackTimer = window.setTimeout(() => setCrackFlash(false), 1850);

    return () => {
      window.clearTimeout(shakeTimer);
      window.clearTimeout(blastTimer);
      window.clearTimeout(crackTimer);
    };
  }, [latestBlastEvent, state.myId]);

  // Smooth 30s turn countdown timer & progress bar
  useEffect(() => {
    if (!state.turnDeadline || state.phase !== 'playing') {
      setSecondsLeft(state.settings.turnTimeSec);
      setTimerPercent(100);
      return;
    }
    const totalMs = Math.max(1000, state.settings.turnTimeSec * 1000);
    const update = () => {
      const remMs = Math.max(0, state.turnDeadline! - Date.now());
      setSecondsLeft(Math.ceil(remMs / 1000));
      setTimerPercent(Math.max(0, Math.min(100, (remMs / totalMs) * 100)));
    };
    update();
    const id = window.setInterval(update, 200);
    return () => window.clearInterval(id);
  }, [state.turnDeadline, state.phase, state.settings.turnTimeSec]);

  useEffect(() => {
    if (pendingWildCard && !sortedHand.some((c) => c.id === pendingWildCard.id)) {
      setPendingWildCard(null);
    }
  }, [sortedHand, pendingWildCard]);

  const myPlayerIndex = state.players.findIndex((p) => p.id === state.myId);
  const me = myPlayerIndex >= 0 ? state.players[myPlayerIndex] : null;
  const isSpectator = !me;
  const isEliminatedMe = Boolean(me?.eliminated);
  const isHost = Boolean(me?.isHost);
  const isMyTurn = state.currentTurnPlayerId === state.myId && state.phase === 'playing' && !isEliminatedMe;

  // Opponents in true clockwise seating order starting after me (including grayed-out Left & KO seats)
  const orderedOpponents = useMemo(() => {
    if (state.players.length === 0) return [];
    if (myPlayerIndex === -1) return state.players;
    const list: PlayerPublic[] = [];
    for (let offset = 1; offset < state.players.length; offset++) {
      list.push(state.players[(myPlayerIndex + offset) % state.players.length]);
    }
    return list;
  }, [state.players, myPlayerIndex]);

  // Any active opponent who dropped to 1 card without pressing UNO!
  const vulnerableOpponents = useMemo(
    () =>
      state.players.filter(
        (p) => p.id !== state.myId && !p.hasLeft && !p.eliminated && p.vulnerableUno && p.cardCount === 1
      ),
    [state.players, state.myId]
  );

  const playableSet = useMemo(() => new Set(state.playableCardIds), [state.playableCardIds]);
  const jumpInSet = useMemo(() => new Set(state.jumpInCardIds), [state.jumpInCardIds]);

  const activeColorMeta = state.activeColor ? UNO_COLORS[state.activeColor] : null;
  const currentTurnPlayer = state.players.find((p) => p.id === state.currentTurnPlayerId);

  const stackableWild4Card = useMemo(() => {
    if (!isChallenged || !state.settings.houseRules.stacking) return null;
    return sortedHand.find((c) => c.value === 'wild4') ?? null;
  }, [isChallenged, state.settings.houseRules.stacking, sortedHand]);

  // Strictly show UNO! button ONLY when player has 1 or 2 cards remaining
  const showUnoButton =
    !isSpectator &&
    !isEliminatedMe &&
    state.phase === 'playing' &&
    sortedHand.length >= 1 &&
    sortedHand.length <= 2;

  const isUnoCalled = showUnoButton && Boolean(me?.calledUno);
  const isUnoReady = showUnoButton && !me?.calledUno;

  const isPreGameCountdown = state.phase === 'playing' && preGameSecLeft > 0;

  const isMyColorPrompt =
    state.pendingStartWildPlayerId === state.myId ||
    state.pendingFlipWildPlayerId === state.myId ||
    state.pendingRoulettePlayerId === state.myId;

  const hasAnyPrompt =
    Boolean(state.pendingChallenge) ||
    Boolean(state.pendingSwapPlayerId) ||
    Boolean(state.pendingStartWildPlayerId) ||
    Boolean(state.pendingFlipWildPlayerId) ||
    Boolean(state.pendingRoulettePlayerId);

  const canDrawNow =
    !isPreGameCountdown &&
    !isAnimatingLock &&
    isMyTurn &&
    !hasAnyPrompt &&
    !state.drawnPlayableCardId &&
    !(state.settings.houseRules.forcedPlay && state.playableCardIds.length > 0 && state.pendingDrawCount === 0);

  const mustPlayDrawnInNoMercy = state.settings.gameMode === 'no_mercy' && Boolean(state.drawnPlayableCardId);

  const canPassNow =
    !isPreGameCountdown &&
    !isAnimatingLock &&
    !isSpectator &&
    !isEliminatedMe &&
    isMyTurn &&
    !hasAnyPrompt &&
    !mustPlayDrawnInNoMercy &&
    !(
      state.settings.houseRules.forcedPlay &&
      (Boolean(state.drawnPlayableCardId) || (state.playableCardIds.length > 0 && state.pendingDrawCount === 0))
    );

  const boardSurfaceStyle = useMemo(
    () => getBoardSurfaceStyle(customization.boardMaterial, customization.boardColor, isDarkSide),
    [customization.boardMaterial, customization.boardColor, isDarkSide]
  );

  const handleCardClick = (card: Card) => {
    if (isPreGameCountdown || isAnimatingLock) return;
    const isPlayable = playableSet.has(card.id);
    const isJumpIn = jumpInSet.has(card.id);
    if (!isPlayable && !isJumpIn) return;

    setAllCardsOpen(false);
    // In UNO No Mercy (2.6), on Wild Color Roulette the NEXT player chooses the color, not the caster!
    if (card.color === 'wild' && card.value !== 'wild_roulette') {
      setPendingWildCard(card);
      return;
    }
    onPlayCard(card.id);
  };

  // Compact opponent profile card: Name, Card Number, UNO status, or Grayed-Out when Left / Mercy KO
  const denseOpponents = orderedOpponents.length >= 4;
  const renderCompactSeat = (player: PlayerPublic) => {
    const isOut = player.hasLeft || player.eliminated;
    const isCurrent = !isOut && state.currentTurnPlayerId === player.id && state.phase === 'playing';
    const isSpeaking = !isOut && !isSpectator && Boolean(speakingMap[player.id]);
    const seatReactions = isSpectator ? [] : reactions.filter((r) => r.playerId === player.id);
    const forgotUno = !isOut && player.vulnerableUno && player.cardCount === 1;
    const calledUnoSafe = !isOut && player.calledUno && player.cardCount === 1;

    return (
      <div
        key={player.id}
        ref={(el) => {
          seatRefs.current[player.id] = el;
        }}
        className={`relative flex items-center rounded-xl border backdrop-blur-md transition-all duration-150 shrink-0 ${
          denseOpponents ? 'gap-1.5 px-1.5 py-1' : 'gap-2 px-2 py-1.5'
        } ${
          isOut
            ? 'grayscale opacity-50 border-slate-600/40 bg-slate-800/75'
            : forgotUno
            ? 'border-[#D72600] bg-[#2A1215]/95 shadow-[0_0_18px_rgba(215,38,0,0.45)]'
            : isCurrent
            ? 'border-white/80 bg-[#1A2535]/95 shadow-[0_6px_22px_rgba(0,0,0,0.55)]'
            : 'border-white/10 bg-[#0F1621]/86'
        }`}
      >
        {/* Floating Emoji Reactions (seated players only) */}
        {seatReactions.map((r) => (
          <span
            key={r.id}
            className="pointer-events-none absolute -top-7 left-1/2 -translate-x-1/2 text-2xl z-40 animate-float-reaction"
          >
            {r.emoji}
          </span>
        ))}

        {/* Small Avatar + Voice Speaking Ring */}
        <div className="relative shrink-0">
          <div
            style={{ backgroundColor: isOut ? '#475569' : player.avatarColor }}
            className={`${
              denseOpponents ? 'w-6 h-6 text-[9px]' : 'w-7 h-7 text-[10px]'
            } rounded-full flex items-center justify-center font-bold text-white transition-shadow ${
              isSpeaking
                ? 'ring-2 ring-[#4ADE80] shadow-[0_0_14px_rgba(74,222,128,0.9)]'
                : isCurrent
                ? 'ring-2 ring-white'
                : 'ring-1 ring-white/20'
            }`}
          >
            {player.name.slice(0, 2).toUpperCase()}
          </div>
          {!isOut && !isSpectator && player.inVoice && (
            <span
              className={`absolute -bottom-0.5 -right-0.5 w-3.5 h-3.5 rounded-full flex items-center justify-center border border-[#0F1621] ${
                player.voiceMuted || player.hostMuted ? 'bg-rose-600 text-white' : 'bg-[#2E8B0E] text-white'
              }`}
            >
              {player.voiceMuted || player.hostMuted ? (
                <MicOff className="w-2 h-2" />
              ) : (
                <Mic className="w-2 h-2" />
              )}
            </span>
          )}
        </div>

        {/* Name + Status */}
        <div className={`min-w-0 ${denseOpponents ? 'max-w-[66px] sm:max-w-[76px]' : 'max-w-[88px]'}`}>
          <p className={`text-[10.5px] sm:text-[11px] font-semibold truncate leading-tight ${isOut ? 'text-slate-300 line-through' : 'text-white'}`}>
            {player.name}
          </p>
          <div className="flex items-center gap-1 mt-0.5 leading-none">
            {player.hasLeft ? (
              <span className="text-[10px] font-semibold text-slate-400">Left</span>
            ) : player.eliminated ? (
              <span className="inline-flex items-center gap-0.5 text-[10px] font-semibold text-slate-300">
                <Skull className="w-2.5 h-2.5" />
                KO
              </span>
            ) : calledUnoSafe ? (
              <span className="text-[10px] font-display font-extrabold tracking-wider text-[#FDE047]">
                UNO ✓
              </span>
            ) : forgotUno ? (
              <span className="text-[10px] font-bold text-rose-300">No UNO!</span>
            ) : !player.connected ? (
              <span className="inline-flex items-center gap-0.5 text-[9px] text-amber-300">
                <WifiOff className="w-2.5 h-2.5" />
                60s
              </span>
            ) : (
              <span className="text-[10px] text-slate-400">
                {player.calledUno ? 'UNO' : '—'}
              </span>
            )}
          </div>
        </div>

        {/* Crisp Card Count Number */}
        <div
          className={`${
            denseOpponents ? 'min-w-[21px] h-5 px-1 text-[11px]' : 'min-w-[24px] h-6 px-1.5 text-xs'
          } rounded-lg flex items-center justify-center font-mono-tabular font-bold shrink-0 ${
            isOut
              ? 'bg-slate-700/80 text-slate-400'
              : player.cardCount === 1
              ? 'bg-[#D72600] text-white'
              : state.settings.gameMode === 'no_mercy' && player.cardCount >= 20
              ? 'bg-amber-600/85 text-white'
              : 'bg-white/10 text-white'
          }`}
          title={isOut ? 'Out of round' : `${player.cardCount} cards`}
        >
          {isOut ? '0' : <AnimatedCounter value={player.cardCount} />}
        </div>

        {/* Direct Catch +2 button right on card when player forgot UNO */}
        {forgotUno && !isSpectator && !isEliminatedMe && (
          <button
            type="button"
            onClick={() => onCatchUno(player.id)}
            className="min-h-[26px] px-2 rounded-lg bg-[#D72600] hover:bg-[#B91F00] text-white text-[10px] font-bold tracking-wide shadow transition active:scale-95 whitespace-nowrap"
          >
            Catch +2
          </button>
        )}
      </div>
    );
  };

  // Contextual turn guidance text
  const turnGuidance = useMemo(() => {
    if (isPreGameCountdown) {
      const firstName =
        currentTurnPlayer?.id === state.myId ? 'You' : currentTurnPlayer?.name ?? 'Random player';
      return `Starting in ${preGameSecLeft}s · ${firstName} first`;
    }
    if (state.pendingChallenge) {
      const cardName =
        state.pendingChallenge.cardValue === 'wild_draw2'
          ? 'Wild +2'
          : state.pendingChallenge.cardValue === 'wild_draw_color'
          ? 'Wild Draw Color'
          : 'Wild +4';
      if (isChallenged) return `${state.pendingChallenge.offenderName} played ${cardName} — Make your choice`;
      const targetName =
        state.players.find((p) => p.id === state.pendingChallenge!.challengerId)?.name ?? 'Player';
      return `Waiting on ${targetName} to accept or challenge ${state.pendingChallenge.offenderName}'s ${cardName}`;
    }
    if (state.pendingStartWildPlayerId) {
      if (state.pendingStartWildPlayerId === state.myId) return 'Opening card is Wild — Choose starting color';
      const name = state.players.find((p) => p.id === state.pendingStartWildPlayerId)?.name ?? 'Player';
      return `${name} is choosing the starting color`;
    }
    if (state.pendingFlipWildPlayerId) {
      if (state.pendingFlipWildPlayerId === state.myId) return 'Flipped card is Wild — Choose continuing color';
      const name = state.players.find((p) => p.id === state.pendingFlipWildPlayerId)?.name ?? 'Player';
      return `${name} is choosing the flipped Wild color`;
    }
    if (state.pendingRoulettePlayerId) {
      if (state.pendingRoulettePlayerId === state.myId) return 'Color Roulette! Pick a color to draw until';
      const name = state.players.find((p) => p.id === state.pendingRoulettePlayerId)?.name ?? 'Player';
      return `${name} is picking a Roulette color`;
    }
    if (state.pendingSwapPlayerId) {
      if (state.pendingSwapPlayerId === state.myId) return 'You played 7 — Choose a player to swap hands with';
      const name = state.players.find((p) => p.id === state.pendingSwapPlayerId)?.name ?? 'Player';
      return `${name} is choosing a hand to swap`;
    }
    if (state.drawnPlayableCardId && isMyTurn) {
      return state.settings.houseRules.forcedPlay || state.settings.gameMode === 'no_mercy'
        ? 'You drew a playable card — Play it now'
        : 'You drew a playable card — Play it or Keep & Pass';
    }
    if (isMyTurn) {
      if (state.pendingDrawCount > 0) {
        return state.playableCardIds.length > 0
          ? `Stack draw card or auto-draw +${state.pendingDrawCount}`
          : `Auto-drawing +${state.pendingDrawCount}...`;
      }
      return state.playableCardIds.length > 0 ? 'Your Turn' : 'No playable card — Auto-drawing...';
    }
    return `${currentTurnPlayer?.name ?? 'Waiting'}'s Turn`;
  }, [
    isPreGameCountdown,
    preGameSecLeft,
    state.pendingChallenge,
    state.pendingStartWildPlayerId,
    state.pendingFlipWildPlayerId,
    state.pendingRoulettePlayerId,
    state.pendingSwapPlayerId,
    state.drawnPlayableCardId,
    state.pendingDrawCount,
    state.playableCardIds.length,
    state.players,
    state.myId,
    state.settings.houseRules.forcedPlay,
    state.settings.gameMode,
    isChallenged,
    isMyTurn,
    currentTurnPlayer?.id,
    currentTurnPlayer?.name,
  ]);

  const challengeCardValue = state.pendingChallenge?.cardValue ?? 'wild4';
  const isDrawColorChallenge = challengeCardValue === 'wild_draw_color';
  const challengeCardTitle =
    challengeCardValue === 'wild_draw2'
      ? 'Wild Draw Two Challenge'
      : challengeCardValue === 'wild_draw_color'
      ? 'Wild Draw Color Challenge'
      : 'Wild Draw Four Challenge';
  const challengeShortName =
    challengeCardValue === 'wild_draw2'
      ? 'Wild +2'
      : challengeCardValue === 'wild_draw_color'
      ? 'Wild Draw Color'
      : 'Wild +4';
  const drawPenalty = challengeCardValue === 'wild_draw2' ? 2 : state.pendingDrawCount || 4;
  const challengeWinPenalty = challengeCardValue === 'wild_draw2' ? 2 : 4;
  const challengeFailPenalty = drawPenalty + 2;
  const swappablePlayers = state.players.filter((p) => p.id !== state.myId && !p.hasLeft && !p.eliminated);

  return (
    <div
      ref={tableRootRef}
      className={`relative flex-1 flex flex-col min-h-0 overflow-hidden select-none ${
        screenShake ? 'animate-screen-shake' : ''
      }`}
    >
      {/* Top 3px Live Turn Progress Bar */}
      <div className="relative z-20 h-[3px] w-full bg-white/8 shrink-0">
        <div
          className="h-full transition-[width] duration-200 ease-linear"
          style={{
            width: `${timerPercent}%`,
            backgroundColor: secondsLeft <= 8 ? '#EF4444' : activeColorMeta?.bg ?? '#94A3B8',
          }}
        />
      </div>

      {/* Dismissible Portrait-Orientation Landscape Hint (only visible on narrow portrait mobile screens) */}
      {!landscapeHintDismissed && (
        <div className="relative z-30 flex sm:hidden portrait:flex landscape:hidden items-center justify-between gap-2 px-3 py-1.5 bg-[#121A26] border-b border-white/10 text-[11px] text-slate-200">
          <span className="inline-flex items-center gap-1.5">
            <Smartphone className="w-3.5 h-3.5 text-[#FDE047] rotate-90 shrink-0" />
            Rotate your device to landscape for the best 16:9 UNO table experience.
          </span>
          <button
            type="button"
            onClick={() => setLandscapeHintDismissed(true)}
            className="p-1 rounded-md text-slate-400 hover:text-white hover:bg-white/10"
            aria-label="Dismiss orientation hint"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Custom Tabletop Material & Color Backdrop + Subtle Active Color Glow */}
      <div className="pointer-events-none absolute inset-0 z-0 transition-all duration-500" style={boardSurfaceStyle}>
        <div
          className="absolute inset-0 transition-all duration-500"
          style={{
            background: isDarkSide
              ? `radial-gradient(circle at 50% 42%, ${activeColorMeta?.bg ?? '#7C3AED'}32 0%, rgba(11, 7, 22, 0.28) 54%, rgba(5, 4, 14, 0.72) 100%)`
              : `radial-gradient(circle at 50% 42%, ${activeColorMeta?.bg ?? '#1E293B'}24 0%, rgba(6, 10, 16, 0.14) 54%, rgba(5, 9, 15, 0.62) 100%)`,
          }}
        />
      </div>

      {/* Main Landscape 16:9 Table Layout — Zero Overlap, Height-Responsive, Actions (z-30) > Hand (z-20) > Center Card (z-10) */}
      <div className="relative flex-1 flex flex-col justify-between min-h-0 px-2.5 sm:px-4 pt-1.5 pb-1.5 gap-1">
        {/* TOP STRIP (Single Compact Row — leaves left room for collapsible nav arrow; Player 1 never clipped) */}
        <div className="relative z-20 shrink-0 flex items-center justify-between gap-1.5 pl-11 sm:pl-12 pr-1 min-h-[34px]">
          {/* Opponents Row — safe mx-auto centering without clipping Player 1 + scroll arrows when overflowing */}
          <div className="flex-1 flex items-center gap-1 min-w-0">
            {opponentsScrollInfo.overflows && (
              <button
                type="button"
                disabled={!opponentsScrollInfo.canLeft}
                onClick={() => scrollOpponentsBy(-1)}
                aria-label="Scroll players left"
                className={`shrink-0 w-6 h-7 rounded-lg border flex items-center justify-center backdrop-blur-md transition ${
                  opponentsScrollInfo.canLeft
                    ? 'border-white/25 bg-[#0F1621]/92 hover:bg-white/15 text-white cursor-pointer active:scale-95'
                    : 'border-white/8 bg-[#0F1621]/45 text-slate-600 cursor-default'
                }`}
              >
                <ChevronLeft className="w-3.5 h-3.5" />
              </button>
            )}

            <div
              ref={opponentsScrollRef}
              onScroll={updateOpponentsScrollState}
              className="flex-1 overflow-x-auto overflow-y-hidden thin-scroll py-0.5 min-w-0"
            >
              <div className="flex items-center gap-1.5 w-max mx-auto px-0.5">
                {orderedOpponents.map((p) => renderCompactSeat(p))}
              </div>
            </div>

            {opponentsScrollInfo.overflows && (
              <button
                type="button"
                disabled={!opponentsScrollInfo.canRight}
                onClick={() => scrollOpponentsBy(1)}
                aria-label="Scroll players right"
                className={`shrink-0 w-6 h-7 rounded-lg border flex items-center justify-center backdrop-blur-md transition ${
                  opponentsScrollInfo.canRight
                    ? 'border-white/25 bg-[#0F1621]/92 hover:bg-white/15 text-white cursor-pointer active:scale-95'
                    : 'border-white/8 bg-[#0F1621]/45 text-slate-600 cursor-default'
                }`}
              >
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {/* Compact Turn & Timer Status Readout */}
          <div className="shrink-0 flex items-center gap-1.5 rounded-xl border border-white/10 bg-[#0E151F]/88 px-2.5 py-1 backdrop-blur-md max-w-[46%] sm:max-w-[260px]">
            <span
              className="w-2.5 h-2.5 rounded-sm shrink-0 border border-white/75"
              style={{ backgroundColor: activeColorMeta?.bg ?? '#64748B' }}
            />
            {state.settings.gameMode === 'flip' && (
              <span
                className={`inline-flex items-center gap-0.5 text-[10px] font-bold shrink-0 ${
                  isDarkSide ? 'text-fuchsia-300' : 'text-amber-200'
                }`}
              >
                {isDarkSide ? <Moon className="w-3 h-3" /> : <Sun className="w-3 h-3" />}
              </span>
            )}
            {state.settings.gameMode === 'no_mercy' && (
              <Flame className="w-3 h-3 text-rose-400 shrink-0" />
            )}
            <span className="text-[11px] font-semibold text-white truncate">{turnGuidance}</span>
            <span className="text-slate-600 shrink-0" aria-hidden="true">
              ·
            </span>
            <span
              className={`inline-flex items-center gap-0.5 font-mono-tabular text-[11px] font-bold shrink-0 ${
                secondsLeft <= 8 ? 'text-rose-400' : 'text-slate-200'
              }`}
            >
              <Clock className="w-3 h-3 opacity-75" />
              {secondsLeft}s
            </span>
          </div>
        </div>

        {/* CENTER ARENA ONLY (z-10: strictly BELOW player hand z-20 and primary action rails z-30) */}
        <div className="relative z-10 flex-1 flex items-center justify-center min-h-0 px-[104px] sm:px-[142px]">
          <div className="relative flex items-center justify-center gap-3 sm:gap-4">
            {/* Directional Ring + Last Applied (Top Discard) Card */}
            <div className="relative flex flex-col items-center justify-center gap-1">
              <div aria-hidden="true" className="pointer-events-none absolute inset-0 flex items-center justify-center">
                <svg
                  viewBox="0 0 240 200"
                  className={`w-[clamp(140px,38dvh,230px)] h-[clamp(116px,32dvh,190px)] opacity-60 transition-transform duration-300 ${
                    state.direction === 1 ? '' : '-scale-x-100'
                  }`}
                >
                  <ellipse
                    cx="120"
                    cy="98"
                    rx="96"
                    ry="74"
                    fill="none"
                    stroke={activeColorMeta?.bg ?? '#94A3B8'}
                    strokeWidth="2.4"
                    strokeDasharray="10 8"
                  />
                  <polygon points="128,24 115,17 117,31" fill={activeColorMeta?.ring ?? '#E2E8F0'} />
                  <polygon points="112,172 125,179 123,165" fill={activeColorMeta?.ring ?? '#E2E8F0'} />
                </svg>
              </div>

              {/* 3D Layered Discard Pile — GPU-only transforms so cards stack 1 after another smoothly on every mobile */}
              <div className="relative z-10 discard-3d-stage py-1">
                {(() => {
                  const stackCards =
                    state.recentDiscardCards && state.recentDiscardCards.length > 0
                      ? state.recentDiscardCards
                      : state.topCard
                      ? [state.topCard]
                      : [];
                  if (stackCards.length === 0) {
                    return (
                      <div className="w-[72px] h-[108px] rounded-[14px] border border-dashed border-white/20 flex items-center justify-center text-xs text-slate-500">
                        Card
                      </div>
                    );
                  }
                  const underCards = stackCards.slice(0, -1);
                  const newestCard = stackCards[stackCards.length - 1];
                  const newestPose = getDiscardCardPose(newestCard.id);
                  const topZ = underCards.length * 4;

                  return (
                    <div className="discard-3d-stack">
                      {/* Soft 3D contact shadow under the stacked pile */}
                      <div
                        aria-hidden="true"
                        className="pointer-events-none absolute -inset-1 rounded-[18px] bg-black/55 blur-[6px] translate-y-2.5 scale-[0.94]"
                      />

                      {/* Previous played cards visible underneath in 3D layers */}
                      {underCards.map((card, idx) => {
                        const pose = getDiscardCardPose(card.id);
                        const depthFromTop = underCards.length - idx;
                        const zOffset = idx * 4;
                        const yDrop = depthFromTop * 2;
                        const layerOpacity = Math.max(0.68, 1 - depthFromTop * 0.11);
                        return (
                          <div
                            key={`${card.id}-${state.flipSide}`}
                            aria-hidden="true"
                            className="pointer-events-none absolute inset-0 discard-3d-card"
                            style={{
                              transform: `translate3d(${pose.x}px, ${pose.y + yDrop}px, ${zOffset}px) rotateZ(${pose.rot}deg)`,
                              opacity: layerOpacity,
                              zIndex: idx + 1,
                            }}
                          >
                            <UnoCard
                              card={card}
                              flipSide={state.flipSide}
                              size="table"
                              colorBlind={colorBlind}
                              cardStyle={customization.cardStyle}
                              cardBack={customization.cardBack}
                            />
                          </div>
                        );
                      })}

                      {/* Top card landing cleanly in 3D on top of the stack */}
                      <div
                        key={`${newestCard.id}-${state.flipSide}-${state.discardPileCount}`}
                        className="relative discard-3d-card animate-card-3d-land"
                        style={
                          {
                            zIndex: stackCards.length + 2,
                            '--land-x': `${newestPose.x}px`,
                            '--land-y': `${newestPose.y}px`,
                            '--land-z': `${topZ + 4}px`,
                            '--land-rot': `${newestPose.rot}deg`,
                            '--land-from-x': `${newestPose.fromX}px`,
                            '--land-from-rot': `${newestPose.fromRot}deg`,
                          } as React.CSSProperties
                        }
                      >
                        <UnoCard
                          card={newestCard}
                          flipSide={state.flipSide}
                          size="table"
                          colorBlind={colorBlind}
                          cardStyle={customization.cardStyle}
                          cardBack={customization.cardBack}
                        />
                      </div>
                    </div>
                  );
                })()}
              </div>

              {/* Crisp Active Color & Game Direction Label directly under card */}
              <div className="relative z-10 flex items-center gap-1.5 rounded-lg border border-white/12 bg-[#0D141F]/92 px-2.5 py-0.5 text-[11px] font-semibold text-white backdrop-blur-md shadow">
                <span
                  className="w-2.5 h-2.5 rounded-sm border border-white/85 shrink-0"
                  style={{ backgroundColor: activeColorMeta?.bg ?? '#475569' }}
                />
                <span>
                  {activeColorMeta
                    ? `${activeColorMeta.label}${colorBlind ? ` ${activeColorMeta.symbol}` : ''}`
                    : 'Wild'}
                </span>
                <span className="text-slate-500" aria-hidden="true">
                  ·
                </span>
                <span className="inline-flex items-center gap-1 text-slate-200 font-medium">
                  {state.direction === 1 ? <RotateCw className="w-3 h-3" /> : <RotateCcw className="w-3 h-3" />}
                  {state.direction === 1 ? 'Clockwise' : 'Reverse'}
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* PRIMARY LEFT ACTION STACK (z-30: NEVER overlapped by any card) */}
        {/* Order from top to bottom: Emoji Button -> Pass Button -> Draw Deck Button */}
        <div className="pointer-events-none absolute left-2.5 sm:left-4 top-[50%] -translate-y-1/2 z-30 flex flex-col items-stretch gap-1.5 w-[86px] sm:w-[106px]">
          {!isSpectator && !isEliminatedMe && (
            <>
              {/* 1. TOP: EMOJI REACTION BUTTON (popover opens cleanly inward to the right) */}
              <div className="pointer-events-auto relative">
                <button
                  type="button"
                  onClick={() => setReactionBarOpen((v) => !v)}
                  className={`w-full min-h-[34px] sm:min-h-[38px] px-2 rounded-xl border text-[11px] sm:text-xs font-semibold inline-flex items-center justify-center gap-1.5 shadow-lg backdrop-blur-md transition active:scale-95 ${
                    reactionBarOpen
                      ? 'bg-white text-slate-950 border-white'
                      : 'bg-[#0E1622]/95 border-white/18 text-slate-100 hover:bg-[#172335] hover:border-white/35'
                  }`}
                  aria-label="Send quick emoji reaction"
                  title="Send Emoji"
                >
                  <Smile className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0 text-[#FDE047]" />
                  <span>Emoji</span>
                </button>

                {reactionBarOpen && (
                  <div className="absolute left-full ml-2 top-0 z-50 rounded-2xl border border-white/18 bg-[#121A26]/98 p-2 shadow-2xl backdrop-blur-md">
                    <div className="flex items-center justify-between gap-2 pb-1.5 mb-1.5 border-b border-white/10 px-1">
                      <span className="text-[11px] font-semibold text-slate-300">Reactions</span>
                      <button
                        type="button"
                        onClick={() => setReactionBarOpen(false)}
                        className="w-6 h-6 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 flex items-center justify-center"
                        aria-label="Close emoji picker"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    <div className="grid grid-cols-4 gap-1">
                      {QUICK_EMOJIS.map((emoji) => (
                        <button
                          key={emoji}
                          type="button"
                          onClick={() => {
                            onSendReaction(emoji);
                            setReactionBarOpen(false);
                          }}
                          className="w-9 h-9 rounded-xl hover:bg-white/12 active:scale-90 transition flex items-center justify-center text-lg"
                        >
                          {emoji}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {/* 2. MIDDLE (DIRECTLY ABOVE DECK): PASS BUTTON */}
              <button
                type="button"
                disabled={!canPassNow}
                onClick={() => {
                  if (canPassNow) onPassTurn();
                }}
                className={`pointer-events-auto w-full min-h-[34px] sm:min-h-[38px] px-2 rounded-xl text-[11px] sm:text-xs font-bold inline-flex items-center justify-center gap-1 shadow-lg backdrop-blur-md transition whitespace-nowrap ${
                  canPassNow
                    ? state.drawnPlayableCardId
                      ? 'bg-white text-slate-950 hover:bg-[#FDE047] ring-2 ring-[#FDE047]/80 cursor-pointer active:scale-95'
                      : 'bg-[#162335]/96 hover:bg-[#1E314A] text-white border border-white/45 hover:border-[#FDE047] cursor-pointer active:scale-95'
                    : 'bg-[#0D141F]/80 text-slate-500 border border-white/10 cursor-not-allowed opacity-70'
                }`}
                title={
                  canPassNow
                    ? state.drawnPlayableCardId
                      ? 'Keep drawn card and pass turn'
                      : 'Draw a card and pass turn'
                    : 'Available on your turn'
                }
              >
                <Hand className="w-3.5 h-3.5 shrink-0" />
                <span>{state.drawnPlayableCardId ? 'Pass' : 'Pass'}</span>
              </button>
            </>
          )}

          {/* 3. BOTTOM: DRAW DECK BUTTON */}
          <button
            ref={deckBtnRef}
            type="button"
            disabled={!canDrawNow}
            onClick={canDrawNow ? onDrawCard : undefined}
            aria-label={canDrawNow ? `Draw card from deck (${state.drawPileCount} remaining)` : `Deck (${state.drawPileCount} remaining)`}
            className={`pointer-events-auto group relative flex flex-col items-center gap-1 rounded-2xl border p-1.5 sm:p-2 transition-all duration-150 backdrop-blur-md ${
              canDrawNow
                ? 'border-white/75 bg-[#121D2B]/96 hover:bg-[#172638] hover:border-[#FDE047] shadow-[0_0_24px_rgba(255,255,255,0.2)] cursor-pointer active:scale-95'
                : 'border-white/12 bg-[#0D141F]/86 opacity-85 cursor-default'
            }`}
          >
            <div className="relative pointer-events-none">
              <div className="absolute top-0.5 left-0.5 w-full h-full rounded-[10px] bg-[#090D13] border border-white/20" />
              <UnoCard
                faceDown
                flipSide={state.flipSide}
                size="deck"
                cardStyle={customization.cardStyle}
                cardBack={customization.cardBack}
                className={canDrawNow ? 'group-hover:-translate-y-0.5 transition-transform' : ''}
              />
              {state.pendingDrawCount > 0 && (
                <span className="absolute -top-2 -right-2 rounded-lg bg-[#D72600] px-1.5 py-0.5 text-[10px] font-mono-tabular font-bold text-white shadow-lg border border-white/90">
                  +{state.pendingDrawCount}
                </span>
              )}
            </div>
            <div className="text-center leading-tight">
              <span className={`block text-[10px] sm:text-[11px] font-bold ${canDrawNow ? 'text-[#FDE047]' : 'text-slate-300'}`}>
                {canDrawNow ? (state.pendingDrawCount > 0 ? `Draw +${state.pendingDrawCount}` : 'Draw') : 'Deck'}
              </span>
              <span className="block text-[9px] sm:text-[10px] font-mono-tabular text-slate-400">
                <AnimatedCounter value={state.drawPileCount} /> left
              </span>
            </div>
          </button>
        </div>

        {/* PRIMARY RIGHT ACTION STACK (z-30: NEVER overlapped by any card) */}
        {/* UNO! Button ONLY shown when holding 1–2 cards left! */}
        {!isSpectator && !isEliminatedMe && (showUnoButton || voicePttActive) && (
          <div className="pointer-events-none absolute right-2.5 sm:right-4 top-[48%] -translate-y-1/2 z-30 flex flex-col items-end gap-2">
            {showUnoButton && (
              <button
                type="button"
                onClick={onCallUno}
                disabled={isUnoCalled}
                aria-label={isUnoCalled ? 'UNO called' : 'Shout UNO'}
                className={`pointer-events-auto w-[96px] sm:w-[126px] min-h-[58px] sm:min-h-[68px] px-3 rounded-2xl font-display font-extrabold text-xl sm:text-2xl tracking-wider transition-all duration-150 whitespace-nowrap flex flex-col items-center justify-center leading-none animate-card-drop ${
                  isUnoCalled
                    ? 'bg-[#2E8B0E] text-[#FDE047] ring-2 ring-[#4ADE80] shadow-[0_0_24px_rgba(74,222,128,0.45)] cursor-default'
                    : isUnoReady
                    ? 'bg-gradient-to-b from-[#EF3208] to-[#B91C00] hover:from-[#FF3D12] hover:to-[#C92100] text-[#FDE047] ring-2 ring-[#FDE047] shadow-[0_0_32px_rgba(239,50,8,0.75)] cursor-pointer active:scale-95 animate-pulse'
                    : 'bg-[#121B28]/94 text-slate-200 border border-white/20 shadow-xl'
                }`}
              >
                <span>{isUnoCalled ? 'UNO ✓' : 'UNO!'}</span>
                <span className="font-sans text-[9px] sm:text-[10px] font-semibold tracking-normal mt-1 opacity-90">
                  {isUnoCalled ? 'Safe' : 'Tap Now!'}
                </span>
              </button>
            )}

            {/* Push-to-Talk Button (tucked neatly below UNO! only when PTT is enabled) */}
            {voicePttActive && (
              <button
                type="button"
                onPointerDown={() => onPttHoldChange(true)}
                onPointerUp={() => onPttHoldChange(false)}
                onPointerLeave={() => onPttHoldChange(false)}
                onPointerCancel={() => onPttHoldChange(false)}
                className={`pointer-events-auto w-[92px] sm:w-[122px] min-h-[36px] px-2.5 rounded-xl text-[11px] font-semibold inline-flex items-center justify-center gap-1.5 select-none shadow-lg transition whitespace-nowrap ${
                  voicePttHolding
                    ? 'bg-[#2E8B0E] text-white shadow-[0_0_20px_rgba(46,139,14,0.55)]'
                    : 'bg-[#0F1621]/95 text-slate-200 border border-white/18'
                }`}
              >
                <Mic className="w-3.5 h-3.5 shrink-0" />
                <span>{voicePttHolding ? 'Talking' : 'Talk'}</span>
              </button>
            )}
          </div>
        )}

        {/* NEXT-PLAYER UNO CATCH SUGGESTION BANNER */}
        {!isSpectator && !isEliminatedMe && vulnerableOpponents.length > 0 && (
          <div className="w-full max-w-xl mx-auto rounded-2xl border border-[#D72600]/80 bg-[#281115]/95 px-4 py-1.5 shadow-[0_8px_28px_rgba(215,38,0,0.4)] flex flex-wrap items-center justify-between gap-2 z-30">
            <div className="flex items-center gap-2 text-xs font-semibold text-rose-100">
              <BellRing className="w-4 h-4 text-[#FDE047] shrink-0" />
              <span>
                {vulnerableOpponents.map((v) => v.name).join(', ')} forgot to press UNO!
                {isMyTurn ? ' Catch them before playing (+2 penalty).' : ' Catch them for +2 cards!'}
              </span>
            </div>
            <div className="flex items-center gap-1.5">
              {vulnerableOpponents.map((target) => (
                <button
                  key={target.id}
                  type="button"
                  onClick={() => onCatchUno(target.id)}
                  className="min-h-[34px] px-3 rounded-xl bg-[#D72600] hover:bg-[#B91F00] text-white text-xs font-bold shadow transition active:scale-95 whitespace-nowrap"
                >
                  Catch {target.name} (+2)
                </button>
              ))}
            </div>
          </div>
        )}

        {/* MINIMIZED FLOATING PROMPT BARS (when player closes a required modal to inspect the table) */}
        {isChallenged && peekingDuringChallenge && (
          <div className="w-full max-w-xl mx-auto rounded-2xl border border-amber-400/50 bg-[#181B24]/95 px-4 py-2 shadow-2xl flex flex-wrap items-center justify-between gap-2 z-30">
            <div className="flex items-center gap-2 text-xs font-semibold text-amber-200">
              <ShieldAlert className="w-4 h-4 text-amber-400 shrink-0" />
              <span>
                {state.pendingChallenge!.offenderName} played {challengeShortName} (was{' '}
                {UNO_COLORS[state.pendingChallenge!.previousColor ?? 'red'].label})
              </span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => onChallengeWild4('accept')}
                className="min-h-[34px] px-3 rounded-xl bg-white/12 hover:bg-white/20 text-xs font-semibold text-white transition"
              >
                {isDrawColorChallenge ? 'Accept (Draw Color)' : `Accept (+${drawPenalty})`}
              </button>
              <button
                type="button"
                onClick={() => onChallengeWild4('challenge')}
                className="min-h-[34px] px-3 rounded-xl bg-[#D72600] hover:bg-[#B91F00] text-xs font-semibold text-white transition"
              >
                Challenge!
              </button>
              <button
                type="button"
                onClick={() => setPeekingDuringChallenge(false)}
                className="min-h-[34px] px-2.5 rounded-xl border border-white/15 text-xs text-slate-300 hover:text-white transition"
              >
                Open
              </button>
            </div>
          </div>
        )}

        {isMyColorPrompt && startWildMinimized && (
          <div className="w-full max-w-md mx-auto rounded-2xl border border-white/20 bg-[#141C27]/95 px-4 py-2 shadow-2xl flex items-center justify-between gap-3 z-30">
            <span className="text-xs font-semibold text-white">
              {state.pendingRoulettePlayerId === state.myId
                ? 'Wild Color Roulette — Pick a color to draw until'
                : state.pendingFlipWildPlayerId === state.myId
                ? 'Flipped Wild — Pick the continuing color'
                : 'Opening Wild — Pick the starting color'}
            </span>
            <button
              type="button"
              onClick={() => setStartWildMinimized(false)}
              className="min-h-[34px] px-3 rounded-xl bg-[#0956BF] hover:bg-[#0B66E0] text-xs font-semibold text-white transition"
            >
              Pick Color
            </button>
          </div>
        )}

        {state.pendingSwapPlayerId === state.myId && swapMinimized && (
          <div className="w-full max-w-md mx-auto rounded-2xl border border-amber-400/40 bg-[#141C27]/95 px-4 py-2 shadow-2xl flex items-center justify-between gap-3 z-30">
            <span className="text-xs font-semibold text-amber-200">You played 7 — Pick a player to swap hands</span>
            <button
              type="button"
              onClick={() => setSwapMinimized(false)}
              className="min-h-[34px] px-3 rounded-xl bg-[#D72600] hover:bg-[#B91F00] text-xs font-semibold text-white transition"
            >
              Choose Swap
            </button>
          </div>
        )}

        {(state.phase === 'round_over' || state.phase === 'match_over') && state.roundSummary && summaryDismissed && (
          <div className="w-full max-w-xl mx-auto rounded-2xl border border-[#FDE047]/40 bg-[#141C27]/95 px-4 py-2 shadow-2xl flex flex-wrap items-center justify-between gap-2 z-30">
            <span className="inline-flex items-center gap-2 text-xs font-semibold text-white">
              <Trophy className="w-4 h-4 text-[#FDE047]" />
              {state.roundSummary.winnerName} won!
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setSummaryDismissed(false)}
                className="min-h-[34px] px-3 rounded-xl bg-white/10 hover:bg-white/16 text-xs font-semibold text-white transition"
              >
                Scoreboard
              </button>
              {isHost && (
                <button
                  type="button"
                  onClick={state.phase === 'round_over' ? onNextRound : onPlayAgain}
                  className="min-h-[34px] px-3 rounded-xl bg-[#2E8B0E] hover:bg-[#25710B] text-xs font-semibold text-white transition"
                >
                  {state.phase === 'round_over' ? 'Next Round' : 'Play Again'}
                </button>
              )}
              <button
                type="button"
                onClick={onQuitRoom}
                className="min-h-[34px] px-3 rounded-xl bg-rose-600/80 hover:bg-rose-600 text-xs font-semibold text-white transition"
              >
                Quit
              </button>
            </div>
          </div>
        )}

        {/* BOTTOM PLAYER DOCK (z-20: Strictly 5 Readable Cards Visible + Scroll Left/Right + View All Cards Button) */}
        <div className="relative z-20 shrink-0 flex flex-col items-center gap-1 pt-0.5 px-[96px] sm:px-[128px]">
          {isSpectator ? (
            <div className="w-full max-w-lg rounded-2xl border border-white/10 bg-[#0F1621]/92 px-4 py-2 flex items-center justify-between gap-3 text-xs text-slate-300">
              <span className="inline-flex items-center gap-2 font-medium text-white">
                <Eye className="w-4 h-4 text-sky-300 shrink-0" />
                Spectator Mode — Live Table &amp; Game Sound Only
              </span>
              <span className="font-mono-tabular text-slate-400 whitespace-nowrap">
                {modeInfo.short} · Round {state.roundNumber}
              </span>
            </div>
          ) : isEliminatedMe ? (
            <div className="w-full max-w-lg rounded-2xl border border-slate-600/50 bg-slate-900/90 px-4 py-2 flex items-center justify-between gap-3 text-xs text-slate-300">
              <span className="inline-flex items-center gap-2 font-semibold text-slate-200">
                <Skull className="w-4 h-4 text-rose-400 shrink-0" />
                Mercy Rule KO (25+ cards) — Your cards returned to the pile. Watching round finish.
              </span>
            </div>
          ) : (
            <div
              ref={myHandTargetRef}
              className="w-full flex flex-col items-center gap-1"
              style={
                {
                  '--hand-card-w': 'clamp(54px, min(10.2vw, 18dvh), 86px)',
                } as React.CSSProperties
              }
            >
              {/* Compact Hand Info Bar: "Me" plate + visible card range + "All Cards" button */}
              <div className="flex items-center justify-center gap-2 flex-wrap">
                <div
                  className={`relative flex items-center gap-1.5 rounded-xl border px-2.5 py-0.5 backdrop-blur-md transition-all ${
                    isMyTurn
                      ? 'border-[#FDE047]/70 bg-[#121D2D]/95 shadow-[0_0_16px_rgba(253,224,71,0.22)]'
                      : 'border-white/12 bg-[#0F1621]/92'
                  }`}
                >
                  {reactions
                    .filter((r) => r.playerId === state.myId)
                    .map((r) => (
                      <span
                        key={r.id}
                        className="pointer-events-none absolute -top-9 left-1/2 -translate-x-1/2 text-2xl z-40 animate-float-reaction"
                      >
                        {r.emoji}
                      </span>
                    ))}
                  <span
                    style={{ backgroundColor: me.avatarColor }}
                    className={`w-5 h-5 rounded-full flex items-center justify-center text-[9px] font-bold text-white transition-shadow ${
                      speakingMap[state.myId]
                        ? 'ring-2 ring-[#4ADE80] shadow-[0_0_14px_rgba(74,222,128,0.85)]'
                        : isMyTurn
                        ? 'ring-2 ring-[#FDE047]'
                        : ''
                    }`}
                  >
                    ME
                  </span>
                  <span className="text-[11px] font-semibold text-white">Me</span>
                  <span
                    className={`font-mono-tabular text-[11px] font-bold ${
                      state.settings.gameMode === 'no_mercy' && sortedHand.length >= 20
                        ? 'text-rose-300'
                        : 'text-slate-300'
                    }`}
                  >
                    <AnimatedCounter value={sortedHand.length} />
                    {state.settings.gameMode === 'no_mercy' ? '/25' : ''}
                  </span>
                  {me.calledUno && sortedHand.length <= 2 && (
                    <span className="text-[10px] font-display font-extrabold text-[#FDE047]">UNO ✓</span>
                  )}
                </div>

                {sortedHand.length > 5 && (
                  <span className="text-[11px] font-mono-tabular text-slate-300/90 hidden sm:inline">
                    Showing {handScrollInfo.startIdx}–{handScrollInfo.endIdx} of {sortedHand.length}
                  </span>
                )}

                <button
                  type="button"
                  onClick={() => setAllCardsOpen(true)}
                  className="min-h-[28px] px-2.5 rounded-xl border border-white/16 bg-[#0F1621]/92 hover:bg-white/14 text-[11px] font-semibold text-white inline-flex items-center gap-1.5 backdrop-blur-md transition active:scale-95 whitespace-nowrap"
                  aria-label="View all my cards at once"
                >
                  <LayoutGrid className="w-3.5 h-3.5 text-[#FDE047] shrink-0" />
                  <span>All Cards ({sortedHand.length})</span>
                </button>
              </div>

              {/* Strictly 5-Card Scrollable Hand Viewport (Zero Card Overlap + Left/Right Scroll Arrows) */}
              <div className="flex items-center justify-center gap-1.5 max-w-full">
                {sortedHand.length > 5 && (
                  <button
                    type="button"
                    disabled={!handScrollInfo.canLeft}
                    onClick={() => scrollHandBy(-1)}
                    aria-label="Scroll cards left"
                    className={`shrink-0 w-7 h-10 sm:w-8 sm:h-12 rounded-xl border flex items-center justify-center backdrop-blur-md transition ${
                      handScrollInfo.canLeft
                        ? 'border-white/25 bg-[#0F1621]/92 hover:bg-white/15 text-white cursor-pointer active:scale-95'
                        : 'border-white/8 bg-[#0F1621]/45 text-slate-600 cursor-default'
                    }`}
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>
                )}

                <div
                  ref={handScrollRef}
                  onScroll={updateHandScrollState}
                  style={{
                    width: 'min(100%, calc(var(--hand-card-w) * 5 + 32px + 16px))',
                  }}
                  className="overflow-x-auto overflow-y-hidden thin-scroll snap-x snap-mandatory scroll-smooth pt-3 pb-1 px-2"
                >
                  <div
                    className={`flex items-end gap-2 w-max ${
                      sortedHand.length <= 5 ? 'mx-auto' : ''
                    }`}
                  >
                    {sortedHand.map((card) => {
                      const playable = !isAnimatingLock && !isPreGameCountdown && playableSet.has(card.id);
                      const jumpIn = !isAnimatingLock && !isPreGameCountdown && jumpInSet.has(card.id);
                      const dimmed =
                        isMyTurn &&
                        !isAnimatingLock &&
                        !isPreGameCountdown &&
                        !playable &&
                        !hasAnyPrompt;

                      return (
                        <div key={card.id} className="shrink-0 snap-start">
                          <UnoCard
                            card={card}
                            flipSide={state.flipSide}
                            size="hand"
                            playable={playable}
                            jumpIn={jumpIn}
                            dimmed={dimmed}
                            turnGlow={isMyTurn && !isAnimatingLock}
                            colorBlind={colorBlind}
                            cardStyle={customization.cardStyle}
                            cardBack={customization.cardBack}
                            onClick={playable || jumpIn ? () => handleCardClick(card) : undefined}
                          />
                        </div>
                      );
                    })}
                  </div>
                </div>

                {sortedHand.length > 5 && (
                  <button
                    type="button"
                    disabled={!handScrollInfo.canRight}
                    onClick={() => scrollHandBy(1)}
                    aria-label="Scroll cards right"
                    className={`shrink-0 w-7 h-10 sm:w-8 sm:h-12 rounded-xl border flex items-center justify-center backdrop-blur-md transition ${
                      handScrollInfo.canRight
                        ? 'border-white/25 bg-[#0F1621]/92 hover:bg-white/15 text-white cursor-pointer active:scale-95'
                        : 'border-white/8 bg-[#0F1621]/45 text-slate-600 cursor-default'
                    }`}
                  >
                    <ChevronRight className="w-4 h-4" />
                  </button>
                )}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* LIVE TABLE ANIMATION OVERLAYS: Card Draw Flights, Action Bursts, UNO Shout, Elimination Blast, Cracked Screen & Victory Sprinkles */}
      <DrawFlightOverlay
        flights={drawFlights}
        flipSide={state.flipSide}
        cardStyle={customization.cardStyle}
        cardBack={customization.cardBack}
      />
      <ActionCardOverlay effect={activeActionEffect} />
      <UnoShoutOverlay shout={activeUnoShout} />
      <EliminationBlastOverlay blast={activeBlast} />
      <CrackedScreenOverlay active={isEliminatedMe || crackFlash} intense={isEliminatedMe} />
      <VictorySprinklesCanvas active={state.phase === 'round_over' || state.phase === 'match_over'} />

      {/* ===================================================================== */}
      {/* VIEW ALL MY CARDS MODAL (with explicit Close button & direct play)    */}
      {/* ===================================================================== */}
      {allCardsOpen && !isSpectator && !isEliminatedMe && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/78 backdrop-blur-sm p-3 sm:p-5"
          onClick={() => setAllCardsOpen(false)}
        >
          <div
            className="w-full max-w-3xl max-h-[88dvh] flex flex-col rounded-3xl border border-white/15 bg-[#121923] shadow-[0_24px_70px_rgba(0,0,0,0.85)] overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="shrink-0 flex items-center justify-between gap-3 px-5 py-3.5 border-b border-white/10">
              <div>
                <h3 className="font-display text-xl font-extrabold text-white leading-tight">
                  All My Cards ({sortedHand.length})
                </h3>
                <p className="text-xs text-slate-400">
                  {isMyTurn
                    ? state.playableCardIds.length > 0
                      ? `${state.playableCardIds.length} playable — tap any highlighted card to play it right away.`
                      : 'No playable card right now.'
                    : 'Sorted by color and value.'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setAllCardsOpen(false)}
                className="min-h-[38px] min-w-[38px] rounded-xl text-slate-400 hover:text-white hover:bg-white/10 inline-flex items-center justify-center transition shrink-0"
                aria-label="Close all cards view"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto thin-scroll p-4 sm:p-5">
              <div className="grid grid-cols-4 sm:grid-cols-6 md:grid-cols-7 gap-3 place-items-center">
                {sortedHand.map((card) => {
                  const playable = !isAnimatingLock && !isPreGameCountdown && playableSet.has(card.id);
                  const jumpIn = !isAnimatingLock && !isPreGameCountdown && jumpInSet.has(card.id);
                  const dimmed =
                    isMyTurn &&
                    !isAnimatingLock &&
                    !isPreGameCountdown &&
                    !playable &&
                    !hasAnyPrompt;
                  return (
                    <div key={`all-${card.id}`} className="pt-2">
                      <UnoCard
                        card={card}
                        flipSide={state.flipSide}
                        size="md"
                        playable={playable}
                        jumpIn={jumpIn}
                        dimmed={dimmed}
                        turnGlow={isMyTurn && !isAnimatingLock}
                        colorBlind={colorBlind}
                        cardStyle={customization.cardStyle}
                        cardBack={customization.cardBack}
                        onClick={playable || jumpIn ? () => handleCardClick(card) : undefined}
                      />
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* WILD DRAW FOUR CHALLENGE DECISION MODAL (with explicit Close button)  */}
      {/* ===================================================================== */}
      {isChallenged && !peekingDuringChallenge && !pendingWildCard && state.pendingChallenge && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/72 backdrop-blur-sm p-4">
          <div className="w-full max-w-md rounded-3xl border border-white/15 bg-[#121923] shadow-[0_24px_70px_rgba(0,0,0,0.75)] overflow-hidden">
            <div className="h-1.5 w-full bg-white/8">
              <div
                className="h-full transition-[width] duration-200 ease-linear"
                style={{
                  width: `${timerPercent}%`,
                  backgroundColor: secondsLeft <= 8 ? '#EF4444' : '#F59E0B',
                }}
              />
            </div>

            <div className="p-6 space-y-5">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="w-11 h-11 rounded-2xl bg-amber-500/15 border border-amber-400/30 flex items-center justify-center text-amber-300 shrink-0">
                    <ShieldAlert className="w-6 h-6" />
                  </div>
                  <div>
                    <h3 className="font-display text-2xl font-extrabold text-white leading-tight">
                      {challengeCardTitle}
                    </h3>
                    <p className="text-xs text-slate-400">
                      {isDrawColorChallenge
                        ? `${state.pendingChallenge.offenderName} played Wild Draw Color · ${secondsLeft}s left`
                        : `${state.pendingChallenge.offenderName} hit you with +${drawPenalty} · ${secondsLeft}s left`}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => setPeekingDuringChallenge(true)}
                    className="min-h-[36px] px-2.5 rounded-xl border border-white/12 bg-white/5 hover:bg-white/10 text-xs font-medium text-slate-200 inline-flex items-center gap-1 transition"
                  >
                    <Eye className="w-3.5 h-3.5" />
                    Peek
                  </button>
                  <button
                    type="button"
                    onClick={() => setPeekingDuringChallenge(true)}
                    className="min-h-[36px] min-w-[36px] rounded-xl text-slate-400 hover:text-white hover:bg-white/10 inline-flex items-center justify-center transition"
                    aria-label="Close challenge popup to peek table"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="rounded-2xl border border-white/10 bg-[#0C1219] p-3.5">
                  <p className="text-[11px] text-slate-400">Color Before {challengeShortName}</p>
                  <div className="mt-1.5 flex items-center gap-2">
                    <span
                      className="w-4 h-4 rounded border border-white/80 shrink-0"
                      style={{ backgroundColor: UNO_COLORS[state.pendingChallenge.previousColor ?? 'red'].bg }}
                    />
                    <span className="text-sm font-bold text-white">
                      {UNO_COLORS[state.pendingChallenge.previousColor ?? 'red'].label}
                    </span>
                  </div>
                </div>
                <div className="rounded-2xl border border-white/10 bg-[#0C1219] p-3.5">
                  <p className="text-[11px] text-slate-400">New Active Color</p>
                  <div className="mt-1.5 flex items-center gap-2">
                    <span
                      className="w-4 h-4 rounded border border-white/80 shrink-0"
                      style={{ backgroundColor: UNO_COLORS[state.pendingChallenge.chosenColor ?? 'red'].bg }}
                    />
                    <span className="text-sm font-bold text-white">
                      {UNO_COLORS[state.pendingChallenge.chosenColor ?? 'red'].label}
                    </span>
                  </div>
                </div>
              </div>

              <p className="text-xs text-slate-300 leading-relaxed">
                Think <strong className="text-white">{state.pendingChallenge.offenderName}</strong> was holding a{' '}
                <strong className="text-white">
                  {UNO_COLORS[state.pendingChallenge.previousColor ?? 'red'].label}
                </strong>{' '}
                card?{' '}
                {isDrawColorChallenge
                  ? `If guilty, they draw until ${UNO_COLORS[state.pendingChallenge.chosenColor ?? 'pink'].label} and you play! If legal, you draw until ${UNO_COLORS[state.pendingChallenge.chosenColor ?? 'pink'].label} + 2 extra.`
                  : `If caught bluffing, they draw ${challengeWinPenalty} and you play! If legal, you draw ${challengeFailPenalty}.`}
              </p>

              <div className="space-y-2.5">
                <button
                  type="button"
                  onClick={() => onChallengeWild4('challenge')}
                  className="w-full min-h-[52px] px-4 rounded-2xl bg-[#D72600] hover:bg-[#B91F00] text-white transition active:scale-[0.98] flex items-center justify-between shadow-lg"
                >
                  <span className="text-sm font-bold">Challenge Bluff!</span>
                  <span className="text-xs text-white/85 font-mono-tabular">
                    {isDrawColorChallenge
                      ? 'Win: They draw · Lose: Color +2'
                      : `Win: They +${challengeWinPenalty} · Lose: You +${challengeFailPenalty}`}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => onChallengeWild4('accept')}
                  className="w-full min-h-[50px] px-4 rounded-2xl bg-white/10 hover:bg-white/16 border border-white/12 text-white transition active:scale-[0.98] flex items-center justify-between"
                >
                  <span className="text-sm font-semibold">Accept Penalty</span>
                  <span className="text-xs text-slate-300 font-mono-tabular">
                    {isDrawColorChallenge
                      ? `Draw until ${UNO_COLORS[state.pendingChallenge.chosenColor ?? 'pink'].label} & skip`
                      : `Draw +${drawPenalty} & skip`}
                  </span>
                </button>

                {challengeCardValue === 'wild4' && stackableWild4Card && (
                  <button
                    type="button"
                    onClick={() => setPendingWildCard(stackableWild4Card)}
                    className="w-full min-h-[50px] px-4 rounded-2xl bg-[#0956BF] hover:bg-[#0B66E0] text-white transition active:scale-[0.98] flex items-center justify-between shadow-lg"
                  >
                    <span className="text-sm font-bold inline-flex items-center gap-2">
                      <Layers className="w-4 h-4" />
                      Stack Your Wild +4
                    </span>
                    <span className="text-xs text-white/90 font-mono-tabular">Pass +{drawPenalty + 4}</span>
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* WILD COLOR PICKER MODAL (Light Side or Dark Side colors + explicit Close button) */}
      {/* 5-SECOND PRE-GAME COUNTDOWN OVERLAY WITH BIG LANDSCAPE FULLSCREEN BUTTON */}
      {isPreGameCountdown && (
        <div className="absolute inset-0 z-[35] flex items-center justify-center bg-[#060B12]/72 backdrop-blur-[3px] p-4 pt-14">
          <div className="w-full max-w-md rounded-3xl border border-white/16 bg-[#111924]/96 p-5 sm:p-6 shadow-[0_24px_70px_rgba(0,0,0,0.8)] text-center space-y-4">
            <div className="flex flex-col items-center gap-1.5">
              <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-full border-4 border-[#FDE047] bg-[#FDE047]/15 flex items-center justify-center shadow-[0_0_30px_rgba(253,224,71,0.35)]">
                <span className="font-display font-extrabold text-4xl sm:text-5xl text-[#FDE047] font-mono-tabular leading-none">
                  {preGameSecLeft}
                </span>
              </div>
              <h3 className="font-display text-2xl sm:text-3xl font-extrabold text-white tracking-wide">
                Match Starting Soon
              </h3>
              <p className="text-xs sm:text-sm text-slate-300">
                {currentTurnPlayer?.id === state.myId ? (
                  <>
                    <strong className="text-[#FDE047]">You</strong> were randomly chosen to go first!
                  </>
                ) : (
                  <>
                    <strong className="text-white">{currentTurnPlayer?.name ?? 'Random player'}</strong> was randomly
                    chosen to go first!
                  </>
                )}
              </p>
            </div>

            {!isFullscreen ? (
              <button
                type="button"
                onClick={onToggleFullscreen}
                className="w-full min-h-[56px] px-5 rounded-2xl bg-gradient-to-b from-[#0C68E5] to-[#084BB0] hover:from-[#1676F5] hover:to-[#0A55C6] text-white font-display font-extrabold text-xl tracking-wide inline-flex items-center justify-center gap-2.5 shadow-[0_10px_30px_rgba(9,86,191,0.5)] ring-2 ring-white/30 transition active:scale-[0.98]"
              >
                <Maximize2 className="w-5 h-5 shrink-0" />
                <span>Enter Landscape Fullscreen</span>
              </button>
            ) : (
              <div className="w-full min-h-[52px] px-4 rounded-2xl border border-[#4ADE80]/45 bg-[#122A1B] text-[#86EFAC] font-semibold text-sm inline-flex items-center justify-center gap-2">
                <CheckCircle2 className="w-5 h-5 shrink-0" />
                <span>Fullscreen Active — Ready to Play!</span>
              </div>
            )}

            <p className="text-[11px] text-slate-400">
              Use the top bar anytime to hide navigation or tap <strong className="text-slate-200">Exit</strong> to
              leave fullscreen.
            </p>
          </div>
        </div>
      )}

      {(pendingWildCard || (!isPreGameCountdown && isMyColorPrompt && !startWildMinimized)) && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4">
          <div className="w-full max-w-sm rounded-3xl border border-white/15 bg-[#121923] p-6 shadow-2xl space-y-5">
            <div className="flex items-start justify-between gap-2">
              <div className="space-y-0.5">
                <h3 className="font-display text-2xl font-extrabold text-white">
                  {state.pendingRoulettePlayerId === state.myId
                    ? 'Wild Color Roulette!'
                    : state.pendingFlipWildPlayerId === state.myId
                    ? 'Flipped Wild — Pick Color'
                    : state.pendingStartWildPlayerId === state.myId
                    ? 'Choose Starting Color'
                    : isDarkSide
                    ? 'Pick Dark Side Color'
                    : 'Pick Active Color'}
                </h3>
                <p className="text-xs text-slate-400">
                  {state.pendingRoulettePlayerId === state.myId
                    ? `Pick a color — you draw until it appears (Wilds don't count) · ${secondsLeft}s`
                    : state.pendingFlipWildPlayerId === state.myId
                    ? 'Top card after Flip is Wild — choose the continuing color'
                    : pendingWildCard?.value === 'wild_draw_color'
                    ? 'Next player draws until pulling this Dark color (or challenges)'
                    : 'Select the next color for the table'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  if (pendingWildCard) {
                    setPendingWildCard(null);
                  } else {
                    setStartWildMinimized(true);
                  }
                }}
                className="min-h-[38px] min-w-[38px] rounded-xl text-slate-400 hover:text-white hover:bg-white/10 inline-flex items-center justify-center transition shrink-0"
                aria-label="Close color picker"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3">
              {colorChoices.map((color) => {
                const meta = UNO_COLORS[color];
                return (
                  <button
                    key={color}
                    type="button"
                    onClick={() => {
                      if (state.pendingRoulettePlayerId === state.myId) {
                        onChooseRouletteColor(color);
                      } else if (state.pendingFlipWildPlayerId === state.myId) {
                        onChooseFlipColor(color);
                      } else if (state.pendingStartWildPlayerId === state.myId) {
                        onChooseStartColor(color);
                      } else if (pendingWildCard) {
                        onPlayCard(pendingWildCard.id, color);
                        setPendingWildCard(null);
                      }
                    }}
                    style={{
                      background: `linear-gradient(145deg, ${meta.bg} 0%, ${meta.deep} 100%)`,
                      color: meta.textOnBg,
                    }}
                    className="min-h-[72px] rounded-2xl font-display font-extrabold text-2xl tracking-wide border-2 border-white/90 shadow-lg hover:scale-[1.03] active:scale-95 transition flex items-center justify-center gap-2"
                  >
                    {colorBlind && <span className="font-mono text-base">{meta.symbol}</span>}
                    <span>{meta.label}</span>
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              onClick={() => {
                if (pendingWildCard) {
                  setPendingWildCard(null);
                } else {
                  setStartWildMinimized(true);
                }
              }}
              className="w-full min-h-[42px] rounded-xl bg-white/8 hover:bg-white/14 text-xs font-semibold text-slate-300 transition"
            >
              {pendingWildCard ? 'Cancel' : 'Minimize to Peek Table'}
            </button>
          </div>
        </div>
      )}

      {/* 7-0 HAND SWAP MODAL (with explicit Close button) */}
      {state.pendingSwapPlayerId === state.myId && !swapMinimized && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4">
          <div className="w-full max-w-sm rounded-3xl border border-white/15 bg-[#121923] p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-white">
                <ArrowRightLeft className="w-5 h-5 text-[#FDE047]" />
                <h3 className="font-display text-2xl font-extrabold">Choose Hand to Swap</h3>
              </div>
              <button
                type="button"
                onClick={() => setSwapMinimized(true)}
                className="min-h-[38px] min-w-[38px] rounded-xl text-slate-400 hover:text-white hover:bg-white/10 inline-flex items-center justify-center transition"
                aria-label="Close swap popup"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="space-y-2">
              {swappablePlayers.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => onSwapHand(p.id)}
                  className="w-full min-h-[52px] px-4 rounded-2xl border border-white/10 bg-white/5 hover:bg-white/12 flex items-center justify-between transition"
                >
                  <div className="flex items-center gap-2.5">
                    <span
                      style={{ backgroundColor: p.avatarColor }}
                      className="w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold text-white"
                    >
                      {p.name.slice(0, 2).toUpperCase()}
                    </span>
                    <span className="text-sm font-semibold text-white">{p.name}</span>
                  </div>
                  <span className="text-xs font-mono-tabular text-slate-300">
                    {p.cardCount} {p.cardCount === 1 ? 'card' : 'cards'}
                  </span>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* ROUND OVER / WINNER SCOREBOARD OVERLAY (with Close button + Play Again & Quit) */}
      {(state.phase === 'round_over' || state.phase === 'match_over') && state.roundSummary && !summaryDismissed && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/82 backdrop-blur-sm p-4">
          <div className="relative w-full max-w-lg max-h-[90vh] overflow-y-auto thin-scroll rounded-3xl border border-white/15 bg-[#121923] p-6 shadow-2xl space-y-5">
            <button
              type="button"
              onClick={() => setSummaryDismissed(true)}
              className="absolute top-4 right-4 min-h-[38px] min-w-[38px] rounded-xl text-slate-400 hover:text-white hover:bg-white/10 inline-flex items-center justify-center transition"
              aria-label="Close scoreboard"
            >
              <X className="w-5 h-5" />
            </button>

            <div className="text-center space-y-1.5 pt-1">
              <div className="relative w-16 h-16 mx-auto flex items-center justify-center">
                <div
                  aria-hidden="true"
                  className="absolute inset-0 rounded-full bg-gradient-to-tr from-[#FDE047]/45 via-[#FB923C]/35 to-[#4ADE80]/45 blur-md animate-victory-halo"
                />
                <div className="relative w-14 h-14 rounded-2xl bg-gradient-to-b from-[#FDE047]/25 to-[#F59E0B]/20 border border-[#FDE047]/60 text-[#FDE047] flex items-center justify-center shadow-[0_0_28px_rgba(253,224,71,0.45)] animate-card-drop">
                  <Trophy className="w-7 h-7" />
                </div>
              </div>
              <h2 className="font-display text-3xl font-extrabold text-white drop-shadow">
                {state.phase === 'match_over'
                  ? `${state.matchWinner?.name ?? state.roundSummary.winnerName} Wins the Match!`
                  : `${state.roundSummary.winnerName} Wins Round ${state.roundNumber}!`}
              </h2>
              <p className="text-xs sm:text-sm text-slate-300">
                {state.roundSummary.reason ? `${state.roundSummary.reason} ` : ''}
                Earned <strong className="text-[#FDE047] font-mono-tabular">+{state.roundSummary.pointsEarned}</strong>{' '}
                points
                {state.roundSummary.mercyBonusPoints
                  ? ` (includes +${state.roundSummary.mercyBonusPoints} Mercy KO bonus!)`
                  : '.'}
              </p>
            </div>

            <div className="space-y-2">
              <div className="overflow-hidden rounded-2xl border border-white/10 bg-[#0C1219]">
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr className="border-b border-white/10 text-xs text-slate-400">
                      <th className="py-2.5 px-4 font-medium">Player</th>
                      <th className="py-2.5 px-2.5 text-right font-medium">Cards</th>
                      <th className="py-2.5 px-2.5 text-right font-medium">Card Score</th>
                      <th className="py-2.5 px-4 text-right font-medium">Match Total</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/6">
                    {state.roundSummary.scores.map((row) => {
                      const out = Boolean(row.hasLeft || row.eliminated);
                      const isWinnerRow = Boolean(row.isWinner || row.playerId === state.roundSummary!.winnerId);
                      const targetPts =
                        state.roundSummary!.targetScore ?? (state.settings.gameMode === 'no_mercy' ? 1000 : 500);
                      return (
                        <tr
                          key={row.playerId}
                          className={`${isWinnerRow ? 'bg-[#FDE047]/[0.06]' : ''} ${out ? 'opacity-50 grayscale' : ''}`}
                        >
                          <td className="py-2.5 px-4 font-medium text-white">
                            <div className="flex items-center gap-2.5 min-w-0">
                              <span
                                style={{ backgroundColor: out ? '#475569' : row.avatarColor }}
                                className="w-6 h-6 rounded-full flex items-center justify-center text-[10px] font-bold text-white shrink-0"
                              >
                                {row.playerId === state.myId ? 'ME' : row.name.slice(0, 2).toUpperCase()}
                              </span>
                              <span className="truncate">{row.playerId === state.myId ? 'Me' : row.name}</span>
                              {isWinnerRow && (
                                <span className="text-[10px] font-bold uppercase tracking-wider text-[#FDE047] shrink-0">
                                  Winner
                                </span>
                              )}
                              {row.hasLeft && <span className="text-[10px] text-slate-400 shrink-0">(Left)</span>}
                              {row.eliminated && !row.hasLeft && (
                                <span className="text-[10px] text-rose-300 shrink-0">(Mercy KO · +250)</span>
                              )}
                            </div>
                          </td>
                          <td className="py-2.5 px-2.5 text-right font-mono-tabular text-slate-300">
                            {row.cardsLeft}
                          </td>
                          <td className="py-2.5 px-2.5 text-right font-mono-tabular font-semibold whitespace-nowrap">
                            {isWinnerRow ? (
                              <span className="text-[#4ADE80]">+{row.roundPoints}</span>
                            ) : row.eliminated ? (
                              <span className="text-slate-400">KO</span>
                            ) : (
                              <span className="text-amber-300" title="Official value of cards remaining in hand">
                                {row.handPoints ?? row.roundPoints} pts
                              </span>
                            )}
                          </td>
                          <td className="py-2.5 px-4 text-right font-mono-tabular font-bold text-white whitespace-nowrap">
                            {row.totalScore}
                            {state.settings.scoreMode === '500' ? ` / ${targetPts}` : ''}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              <p className="text-[11px] text-slate-400 text-center leading-relaxed">
                {state.settings.gameMode === 'flip'
                  ? 'Official UNO Flip Scoring: 1–9 = Face · Draw 1 = 10 · Draw 5/Rev/Skip/Flip = 20 · Skip All = 30 · Wild = 40 · Wild +2 = 50 · Wild Draw Color = 60'
                  : state.settings.gameMode === 'no_mercy'
                  ? 'Official No Mercy Scoring: 0–9 = Face · Action = 20 · Wild = 50 · Mercy KO Bonus = +250 each (Target: 1000 pts)'
                  : 'Official Classic UNO Scoring: 0–9 = Face Value · Skip/Reverse/+2 = 20 · Wild/Wild +4 = 50 (Target: 500 pts)'}
              </p>
            </div>

            {/* Play Again + Quit Actions */}
            <div className="space-y-2.5">
              {isHost ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {state.phase === 'round_over' ? (
                    <button
                      type="button"
                      onClick={onNextRound}
                      className="min-h-[48px] px-4 rounded-2xl bg-[#2E8B0E] hover:bg-[#25710B] text-white font-semibold text-sm inline-flex items-center justify-center gap-2 transition active:scale-[0.98]"
                    >
                      <RefreshCw className="w-4 h-4" />
                      Next Round ({state.roundNumber + 1})
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={onPlayAgain}
                      className="min-h-[48px] px-4 rounded-2xl bg-[#D72600] hover:bg-[#B91F00] text-white font-semibold text-sm inline-flex items-center justify-center gap-2 transition active:scale-[0.98]"
                    >
                      <RefreshCw className="w-4 h-4" />
                      Play Again
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={onQuitRoom}
                    className="min-h-[48px] px-4 rounded-2xl border border-white/14 bg-white/6 hover:bg-white/12 text-white font-semibold text-sm inline-flex items-center justify-center gap-2 transition active:scale-[0.98]"
                  >
                    <LogOut className="w-4 h-4" />
                    Quit to Home
                  </button>
                </div>
              ) : (
                <div className="space-y-2.5">
                  <div className="flex items-center justify-center gap-2 text-xs text-slate-400 py-0.5">
                    <AlertTriangle className="w-3.5 h-3.5" />
                    <span>Waiting for host to play again, or quit to return home.</span>
                  </div>
                  <button
                    type="button"
                    onClick={onQuitRoom}
                    className="w-full min-h-[46px] px-4 rounded-2xl border border-white/14 bg-white/8 hover:bg-white/14 text-white font-semibold text-sm inline-flex items-center justify-center gap-2 transition active:scale-[0.98]"
                  >
                    <LogOut className="w-4 h-4" />
                    Quit to Home
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
