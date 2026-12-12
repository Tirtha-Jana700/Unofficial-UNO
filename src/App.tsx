import {
  ArrowLeft,
  ChevronDown,
  ChevronUp,
  Eye,
  EyeOff,
  Flame,
  Globe,
  HelpCircle,
  Lock,
  LogOut,
  Maximize2,
  MessageSquare,
  Mic,
  MicOff,
  Minimize2,
  Palette,
  PhoneCall,
  Plus,
  RefreshCw,
  ScrollText,
  Sparkles,
  Users,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ChatVoiceDrawer } from './components/ChatVoiceDrawer';
import { CustomizeModal } from './components/CustomizeModal';
import { type FloatingReaction, GameTable } from './components/GameTable';
import { LobbyView } from './components/LobbyView';
import { RulesModal } from './components/RulesModal';
import { UnoCard } from './components/UnoCard';
import { useVoiceChat } from './hooks/useVoiceChat';
import { useWakeLock } from './hooks/useWakeLock';
import {
  getBoardSurfaceStyle,
  loadCustomization,
  saveCustomization,
  type TableCustomization,
} from './shared/customization';
import {
  AVATAR_COLORS,
  GAME_MODE_LABELS,
  type ActiveColor,
  type Card,
  type CardActionEvent,
  type CardsDrawnEvent,
  type ClientRoomState,
  type EliminationBlastEvent,
  type GameMode,
  type HouseRules,
  type OpenRoomSummary,
  type RoomVisibility,
  type ScoreMode,
} from './shared/types';
import { haptic, sfx } from './utils/sound';

const SHOWCASE_BY_MODE: Record<GameMode, Card[]> = {
  classic: [
    { id: 'sc-c1', color: 'yellow', value: '7' },
    { id: 'sc-c2', color: 'green', value: 'reverse' },
    { id: 'sc-c3', color: 'blue', value: 'draw2' },
    { id: 'sc-c4', color: 'red', value: 'skip' },
    { id: 'sc-c5', color: 'wild', value: 'wild4' },
  ],
  no_mercy: [
    { id: 'sc-m1', color: 'red', value: 'draw4' },
    { id: 'sc-m2', color: 'yellow', value: 'skip_all' },
    { id: 'sc-m3', color: 'wild', value: 'wild10' },
    { id: 'sc-m4', color: 'blue', value: 'discard_all' },
    { id: 'sc-m5', color: 'wild', value: 'wild_roulette' },
  ],
  flip: [
    { id: 'sc-f1', color: 'pink', value: 'draw5' },
    { id: 'sc-f2', color: 'teal', value: 'skip_all' },
    { id: 'sc-f3', color: 'purple', value: 'flip' },
    { id: 'sc-f4', color: 'orange', value: 'reverse' },
    { id: 'sc-f5', color: 'wild', value: 'wild_draw_color' },
  ],
};

const PLAYER_COUNT_PRESETS = [2, 3, 4, 5, 6, 8, 10] as const;
const SPECTATOR_COUNT_PRESETS = [0, 2, 4, 6, 10] as const;

function getInitialPlayerId(): string {
  try {
    const existing = sessionStorage.getItem('uno_player_id');
    if (existing) return existing;
    const fresh = crypto.randomUUID ? crypto.randomUUID() : `p_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    sessionStorage.setItem('uno_player_id', fresh);
    return fresh;
  } catch {
    return `p_${Date.now()}`;
  }
}

interface JoinSessionCredentials {
  visibility: RoomVisibility;
  password: string;
  isCreator: boolean;
}

export default function App() {
  const [playerId] = useState<string>(() => getInitialPlayerId());
  const [displayName, setDisplayName] = useState<string>(() => {
    try {
      return localStorage.getItem('uno_display_name') || '';
    } catch {
      return '';
    }
  });
  const [avatarColor, setAvatarColor] = useState<string>(() => {
    try {
      return localStorage.getItem('uno_avatar_color') || AVATAR_COLORS[0];
    } catch {
      return AVATAR_COLORS[0];
    }
  });
  const [colorBlind, setColorBlind] = useState<boolean>(() => {
    try {
      return localStorage.getItem('uno_color_blind') === '1';
    } catch {
      return false;
    }
  });
  const [sfxMuted, setSfxMuted] = useState<boolean>(() => sfx.isMuted());

  // Home — Create Room configuration
  const [createGameMode, setCreateGameMode] = useState<GameMode>('classic');
  const [createVisibility, setCreateVisibility] = useState<RoomVisibility>('public');
  const [createRoomName, setCreateRoomName] = useState<string>('');
  const [createPassword, setCreatePassword] = useState<string>('');
  const [showCreatePassword, setShowCreatePassword] = useState<boolean>(false);
  const [createMaxPlayers, setCreateMaxPlayers] = useState<number>(4);
  const [createMaxSpectators, setCreateMaxSpectators] = useState<number>(4);
  const [creatingRoom, setCreatingRoom] = useState<boolean>(false);

  // Home — Join Room configuration
  const [joinVisibility, setJoinVisibility] = useState<RoomVisibility>('public');
  const [joinCodeInput, setJoinCodeInput] = useState<string>(() => {
    const params = new URLSearchParams(window.location.search);
    return (params.get('room') || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
  });
  const [joinPasswordInput, setJoinPasswordInput] = useState<string>('');
  const [showJoinPassword, setShowJoinPassword] = useState<boolean>(false);
  const [joiningRoom, setJoiningRoom] = useState<boolean>(false);

  // Open rooms list + Private room unlock modal
  const [openRooms, setOpenRooms] = useState<OpenRoomSummary[]>([]);
  const [loadingRooms, setLoadingRooms] = useState(false);
  const [privatePrompt, setPrivatePrompt] = useState<{
    room: OpenRoomSummary;
    asSpectator: boolean;
  } | null>(null);
  const [privatePromptPassword, setPrivatePromptPassword] = useState('');
  const [privatePromptError, setPrivatePromptError] = useState<string | null>(null);

  // Active room connection & state
  const [activeRoomCode, setActiveRoomCode] = useState<string | null>(null);
  const [joinAsSpectator, setJoinAsSpectator] = useState(false);
  const [roomState, setRoomState] = useState<ClientRoomState | null>(null);
  const [connectionStatus, setConnectionStatus] = useState<'idle' | 'connecting' | 'connected' | 'reconnecting'>('idle');
  const [toast, setToast] = useState<{ id: number; text: string; tone?: 'info' | 'warn' | 'win' } | null>(null);
  const [reactions, setReactions] = useState<FloatingReaction[]>([]);
  const [latestDrawEvent, setLatestDrawEvent] = useState<CardsDrawnEvent | null>(null);
  const [latestActionEvent, setLatestActionEvent] = useState<CardActionEvent | null>(null);
  const [latestBlastEvent, setLatestBlastEvent] = useState<EliminationBlastEvent | null>(null);
  const [latestUnoShout, setLatestUnoShout] = useState<{ id: string; name: string } | null>(null);

  // Modals & drawers
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [drawerTab, setDrawerTab] = useState<'chat' | 'voice' | 'log'>('chat');
  const [unreadChat, setUnreadChat] = useState(0);
  const [rulesOpen, setRulesOpen] = useState(false);
  const [customizeOpen, setCustomizeOpen] = useState(false);
  const [customization, setCustomization] = useState<TableCustomization>(() => loadCustomization());
  const [leaveConfirmOpen, setLeaveConfirmOpen] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [navOpen, setNavOpen] = useState(true);

  const drawerStateRef = useRef({ open: false, tab: 'chat' as 'chat' | 'voice' | 'log' });
  drawerStateRef.current = { open: drawerOpen, tab: drawerTab };

  const roomStageRef = useRef<HTMLDivElement | null>(null);
  const wsRef = useRef<WebSocket | null>(null);
  const reconnectTimerRef = useRef<number | null>(null);
  const intentionalCloseRef = useRef(false);
  const prevTurnPlayerRef = useRef<string | null>(null);
  const prevPhaseRef = useRef<string | null>(null);
  const sessionCredsRef = useRef<JoinSessionCredentials>({
    visibility: 'public',
    password: '',
    isCreator: false,
  });
  const joinMetaRef = useRef({ displayName, avatarColor });
  joinMetaRef.current = { displayName, avatarColor };

  useWakeLock(Boolean(activeRoomCode && roomState?.phase === 'playing'));

  // Unlock Web Audio & SpeechSynthesis smoothly on first user interaction
  useEffect(() => {
    const unlock = () => sfx.unlock();
    window.addEventListener('pointerdown', unlock, { once: true, passive: true });
    window.addEventListener('keydown', unlock, { once: true });
    return () => {
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
    };
  }, []);

  const showToast = useCallback((text: string, tone: 'info' | 'warn' | 'win' = 'info') => {
    const id = Date.now();
    setToast({ id, text, tone });
    window.setTimeout(() => {
      setToast((prev) => (prev?.id === id ? null : prev));
    }, 4200);
  }, []);

  const sendWs = useCallback((event: string, payload: Record<string, unknown> = {}) => {
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({ event, payload }));
    }
  }, []);

  const seatedMe = roomState?.players.find((p) => p.id === (roomState?.myId ?? playerId)) ?? null;
  const isSpectator = Boolean(
    activeRoomCode && (joinAsSpectator || (roomState && !seatedMe))
  );

  const voice = useVoiceChat({
    myId: roomState?.myId ?? playerId,
    sendWs,
    hostMuted: Boolean(seatedMe?.hostMuted),
  });

  const voiceHandlerRef = useRef(voice.handleVoiceEvent);
  voiceHandlerRef.current = voice.handleVoiceEvent;

  // Poll active rooms on Home screen
  const fetchOpenRooms = useCallback(async (showSpinner = false) => {
    if (showSpinner) setLoadingRooms(true);
    try {
      const res = await fetch('/api/rooms');
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data.rooms)) {
          setOpenRooms(data.rooms);
        }
      }
    } catch {
      // Ignore transient network errors
    } finally {
      if (showSpinner) setLoadingRooms(false);
    }
  }, []);

  useEffect(() => {
    if (activeRoomCode) return;
    fetchOpenRooms(false);
    const id = window.setInterval(() => fetchOpenRooms(false), 4000);
    return () => window.clearInterval(id);
  }, [activeRoomCode, fetchOpenRooms]);

  // If invite link has ?room=CODE, auto-detect whether that room is private so Join UI matches
  useEffect(() => {
    if (activeRoomCode || joinCodeInput.length !== 6) return;
    let cancelled = false;
    fetch(`/api/rooms/${joinCodeInput}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((info) => {
        if (!cancelled && info && (info.visibility === 'private' || info.visibility === 'public')) {
          setJoinVisibility(info.visibility);
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [activeRoomCode, joinCodeInput]);

  // Persist local player preferences & board/card customization
  useEffect(() => {
    try {
      localStorage.setItem('uno_display_name', displayName);
      localStorage.setItem('uno_avatar_color', avatarColor);
      localStorage.setItem('uno_color_blind', colorBlind ? '1' : '0');
    } catch {
      // Ignore storage limits
    }
  }, [displayName, avatarColor, colorBlind]);

  useEffect(() => {
    saveCustomization(customization);
  }, [customization]);

  // Sync fullscreen state with browser fullscreenchange events
  useEffect(() => {
    const syncFullscreen = () => {
      const doc = document as Document & { webkitFullscreenElement?: Element | null };
      setIsFullscreen(Boolean(doc.fullscreenElement || doc.webkitFullscreenElement));
    };
    document.addEventListener('fullscreenchange', syncFullscreen);
    document.addEventListener('webkitfullscreenchange', syncFullscreen);
    return () => {
      document.removeEventListener('fullscreenchange', syncFullscreen);
      document.removeEventListener('webkitfullscreenchange', syncFullscreen);
    };
  }, []);

  const toggleLandscapeFullscreen = useCallback(async () => {
    const doc = document as Document & {
      webkitFullscreenElement?: Element | null;
      webkitExitFullscreen?: () => Promise<void> | void;
    };
    const orientation = screen.orientation as
      | (ScreenOrientation & { lock?: (orientation: string) => Promise<void>; unlock?: () => void })
      | undefined;

    try {
      if (doc.fullscreenElement || doc.webkitFullscreenElement) {
        if (doc.exitFullscreen) {
          await doc.exitFullscreen();
        } else if (doc.webkitExitFullscreen) {
          await doc.webkitExitFullscreen();
        }
        try {
          orientation?.unlock?.();
        } catch {
          // Ignore browsers that do not support orientation unlock
        }
        return;
      }

      const target = (roomStageRef.current ?? document.documentElement) as HTMLElement & {
        webkitRequestFullscreen?: () => Promise<void> | void;
      };
      if (target.requestFullscreen) {
        await target.requestFullscreen();
      } else if (target.webkitRequestFullscreen) {
        await target.webkitRequestFullscreen();
      } else {
        showToast('Fullscreen is not supported in this browser.', 'warn');
        return;
      }

      try {
        await orientation?.lock?.('landscape');
      } catch {
        // Desktop browsers or unsupported devices ignore orientation lock cleanly
      }
    } catch {
      showToast('Could not switch to fullscreen mode.', 'warn');
    }
  }, [showToast]);

  // Handle browser Back button cleanly inside a room
  useEffect(() => {
    if (!activeRoomCode) return;
    window.history.pushState({ unoRoom: activeRoomCode }, '');
    const onPopState = () => {
      setLeaveConfirmOpen(true);
      window.history.pushState({ unoRoom: activeRoomCode }, '');
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, [activeRoomCode]);

  // WebSocket Room Lifecycle & Auto-Reconnect
  useEffect(() => {
    if (!activeRoomCode) return;
    intentionalCloseRef.current = false;
    let attempts = 0;
    let pingInterval: number | null = null;

    const connect = () => {
      if (intentionalCloseRef.current) return;
      setConnectionStatus(attempts === 0 ? 'connecting' : 'reconnecting');
      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const ws = new WebSocket(`${proto}//${window.location.host}/ws/room/${activeRoomCode}`);
      wsRef.current = ws;

      ws.onopen = () => {
        attempts = 0;
        setConnectionStatus('connected');
        const meta = joinMetaRef.current;
        const creds = sessionCredsRef.current;
        const safeName = (meta.displayName.trim() || 'Player').slice(0, 20);
        ws.send(
          JSON.stringify({
            event: 'join_room',
            payload: {
              playerId,
              name: safeName,
              avatarColor: meta.avatarColor,
              asSpectator: joinAsSpectator,
              visibility: creds.visibility,
              password: creds.password || undefined,
              isCreator: creds.isCreator,
            },
          })
        );

        pingInterval = window.setInterval(() => {
          if (ws.readyState === WebSocket.OPEN) {
            ws.send(JSON.stringify({ event: 'ping', payload: {} }));
          }
        }, 25000);
      };

      ws.onmessage = (evt) => {
        try {
          const msg = JSON.parse(String(evt.data));
          const event = msg.event as string;
          const payload = (msg.payload || {}) as Record<string, unknown>;

          if (event === 'join_error') {
            intentionalCloseRef.current = true;
            sfx.playError();
            showToast(String(payload.message || 'Unable to join room.'), 'warn');
            setActiveRoomCode(null);
            setRoomState(null);
            window.history.replaceState({}, '', window.location.pathname);
            return;
          }

          if (event === 'room_state') {
            const nextState = payload as unknown as ClientRoomState;
            setRoomState(nextState);

            if (
              nextState.phase === 'playing' &&
              nextState.currentTurnPlayerId === nextState.myId &&
              prevTurnPlayerRef.current !== nextState.myId
            ) {
              sfx.playYourTurn();
            }
            prevTurnPlayerRef.current = nextState.currentTurnPlayerId;

            if (nextState.phase === 'playing' && prevPhaseRef.current !== 'playing') {
              setNavOpen(true);
            }
            if (
              (nextState.phase === 'round_over' || nextState.phase === 'match_over') &&
              prevPhaseRef.current === 'playing'
            ) {
              const winnerId = nextState.matchWinner?.playerId ?? nextState.roundSummary?.winnerId;
              const winnerName = nextState.matchWinner?.name ?? nextState.roundSummary?.winnerName;
              sfx.playWin(winnerName, winnerId === nextState.myId);
            }
            prevPhaseRef.current = nextState.phase;
          } else if (event === 'chat_message') {
            const chatMsg = payload as unknown as ClientRoomState['chat'][number];
            setRoomState((prev) => (prev ? { ...prev, chat: [...prev.chat.slice(-99), chatMsg] } : prev));
            const viewingChat = drawerStateRef.current.open && drawerStateRef.current.tab === 'chat';
            if (!viewingChat && chatMsg.playerId !== playerId) {
              setUnreadChat((u) => u + 1);
            }
          } else if (event === 'emoji_reaction') {
            const reaction: FloatingReaction = {
              id: String(payload.id || Date.now()),
              playerId: String(payload.playerId || ''),
              emoji: String(payload.emoji || '🔥'),
            };
            setReactions((prev) => [...prev, reaction]);
            window.setTimeout(() => {
              setReactions((prev) => prev.filter((r) => r.id !== reaction.id));
            }, 2200);
          } else if (event === 'card_played') {
            sfx.playCard();
          } else if (event === 'cards_drawn') {
            const drawEvt = payload as unknown as CardsDrawnEvent;
            sfx.playDraw(drawEvt.count);
            setLatestDrawEvent(drawEvt);
          } else if (event === 'action_effect') {
            const actEvt = payload as unknown as CardActionEvent;
            sfx.playAction(actEvt.cardValue, true);
            setLatestActionEvent(actEvt);
          } else if (event === 'auto_drew') {
            const count = Number(payload.count ?? 1);
            const isMe = String(payload.playerId || '') === playerId;
            const cardWord = count === 1 ? 'card' : 'cards';
            if (isMe) {
              showToast(
                payload.playableDrawn
                  ? `Auto-drew ${count} ${cardWord} — playable! Play it or Pass.`
                  : `No playable card — auto-drew ${count} ${cardWord}.`,
                payload.playableDrawn ? 'win' : 'info'
              );
            } else {
              showToast(`${payload.name} had no playable card — auto-drew ${count}.`, 'info');
            }
          } else if (event === 'uno_called') {
            sfx.playUno();
            const callerName = String(payload.playerId || '') === playerId ? 'You' : String(payload.name || 'Player');
            setLatestUnoShout({ id: `${Date.now()}-${Math.random()}`, name: callerName });
            showToast(`${payload.name} shouted UNO!`, 'win');
          } else if (event === 'uno_caught') {
            sfx.playCatch();
            showToast(`${payload.catcherName} caught ${payload.targetName}! (+2 cards)`, 'warn');
          } else if (event === 'player_left') {
            sfx.playDraw(1);
            const returned = Number(payload.returnedCards ?? 0);
            const leftMsg =
              returned > 0
                ? `${payload.name} left the room — ${returned} ${returned === 1 ? 'card' : 'cards'} returned to the pile.`
                : `${payload.name} left the room.`;
            showToast(leftMsg, 'warn');
          } else if (event === 'flip_triggered') {
            const sideLabel = payload.side === 'dark' ? 'DARK SIDE' : 'LIGHT SIDE';
            showToast(`${payload.byName} flipped the table to ${sideLabel}!`, 'win');
          } else if (event === 'mercy_ko') {
            const blastEvt: EliminationBlastEvent = {
              id: String(payload.id || Date.now()),
              playerId: String(payload.playerId || ''),
              name: String(payload.name || 'Player'),
              cardsCount: Number(payload.cardsCount ?? 25),
              animMs: Number(payload.animMs ?? 1850),
            };
            sfx.playBlast(blastEvt.playerId === playerId);
            setLatestBlastEvent(blastEvt);
            showToast(
              `${blastEvt.name} hit ${blastEvt.cardsCount} cards — Mercy Rule KO! Cards returned to pile.`,
              'warn'
            );
          } else if (event === 'challenge_result') {
            const count = Number(payload.drawCount ?? 4);
            const cardWord = count === 1 ? 'card' : 'cards';
            if (payload.type === 'won') {
              sfx.playAction('wild', false);
              showToast(`Bluff caught! ${payload.offenderName} drew ${count} ${cardWord}.`, 'win');
            } else if (payload.type === 'lost') {
              sfx.playCatch();
              showToast(`Legal play! ${payload.challengerName} drew ${count} ${cardWord}.`, 'warn');
            } else if (payload.type === 'accepted') {
              showToast(`${payload.challengerName} drew ${count} ${cardWord}.`, 'info');
            }
          } else if (event === 'error_toast') {
            sfx.playError();
            showToast(String(payload.message || 'Action blocked'), 'warn');
          } else if (event === 'kicked') {
            intentionalCloseRef.current = true;
            showToast(String(payload.message || 'Removed by host.'), 'warn');
            setActiveRoomCode(null);
            setRoomState(null);
          } else if (event.startsWith('voice_')) {
            voiceHandlerRef.current(event, payload);
          }
        } catch {
          // Ignore malformed WS message
        }
      };

      ws.onclose = () => {
        if (pingInterval) window.clearInterval(pingInterval);
        if (intentionalCloseRef.current) return;
        attempts += 1;
        const delay = Math.min(5000, 700 * attempts);
        setConnectionStatus('reconnecting');
        reconnectTimerRef.current = window.setTimeout(connect, delay);
      };
    };

    connect();

    return () => {
      intentionalCloseRef.current = true;
      if (pingInterval) window.clearInterval(pingInterval);
      if (reconnectTimerRef.current) window.clearTimeout(reconnectTimerRef.current);
      if (wsRef.current) {
        wsRef.current.close();
        wsRef.current = null;
      }
    };
  }, [activeRoomCode, joinAsSpectator, playerId, showToast]);

  const handleCreateRoom = async () => {
    const cleanName = displayName.trim() || 'Player';
    if (!displayName.trim()) setDisplayName(cleanName);

    const trimmedRoomName = createRoomName.trim();
    const trimmedPassword = createPassword.trim();

    if (createVisibility === 'private') {
      if (trimmedRoomName.length < 2) {
        showToast('Enter a Private Room Name (at least 2 characters).', 'warn');
        return;
      }
      if (trimmedPassword.length < 3) {
        showToast('Enter a Private Room Password (at least 3 characters).', 'warn');
        return;
      }
    }

    setCreatingRoom(true);
    try {
      const res = await fetch('/api/rooms', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          visibility: createVisibility,
          roomName: trimmedRoomName,
          password: createVisibility === 'private' ? trimmedPassword : '',
          gameMode: createGameMode,
          maxPlayers: createMaxPlayers,
          maxSpectators: createMaxSpectators,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast(data.error || 'Could not create room.', 'warn');
        return;
      }
      if (data.code) {
        sessionCredsRef.current = {
          visibility: createVisibility,
          password: createVisibility === 'private' ? trimmedPassword : '',
          isCreator: true,
        };
        setJoinAsSpectator(false);
        setActiveRoomCode(data.code);
        window.history.replaceState({}, '', `?room=${data.code}`);
        haptic(20);
      }
    } catch {
      showToast('Could not create room. Please retry.', 'warn');
    } finally {
      setCreatingRoom(false);
    }
  };

  const verifyAndEnterRoom = async (
    rawCode: string,
    options: { visibility: RoomVisibility; password: string; asSpectator: boolean }
  ): Promise<{ ok: boolean; error?: string }> => {
    const code = rawCode.trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
    if (code.length !== 6) {
      const err = 'Enter a valid 6-character room code.';
      showToast(err, 'warn');
      return { ok: false, error: err };
    }

    const cleanName = displayName.trim() || 'Player';
    if (!displayName.trim()) setDisplayName(cleanName);

    setJoiningRoom(true);
    try {
      const res = await fetch(`/api/rooms/${code}/verify`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          visibility: options.visibility,
          password: options.password.trim(),
          asSpectator: options.asSpectator,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        if (data.visibility === 'private' || data.visibility === 'public') {
          setJoinVisibility(data.visibility);
        }
        const err = data.error || 'Unable to join room.';
        showToast(err, 'warn');
        return { ok: false, error: err };
      }

      const resolvedVisibility: RoomVisibility =
        data.summary?.visibility === 'private' ? 'private' : 'public';
      sessionCredsRef.current = {
        visibility: resolvedVisibility,
        password: options.password.trim(),
        isCreator: false,
      };
      setJoinAsSpectator(options.asSpectator);
      setActiveRoomCode(code);
      window.history.replaceState({}, '', `?room=${code}`);
      haptic(20);
      return { ok: true };
    } catch {
      const err = 'Network error while verifying room. Please retry.';
      showToast(err, 'warn');
      return { ok: false, error: err };
    } finally {
      setJoiningRoom(false);
    }
  };

  const handleOpenRoomAction = (room: OpenRoomSummary, asSpectator: boolean) => {
    if (room.visibility === 'private') {
      setPrivatePrompt({ room, asSpectator });
      setPrivatePromptPassword('');
      setPrivatePromptError(null);
      return;
    }
    void verifyAndEnterRoom(room.code, {
      visibility: 'public',
      password: '',
      asSpectator,
    });
  };

  const handlePrivatePromptSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!privatePrompt) return;
    setPrivatePromptError(null);
    const res = await verifyAndEnterRoom(privatePrompt.room.code, {
      visibility: 'private',
      password: privatePromptPassword,
      asSpectator: privatePrompt.asSpectator,
    });
    if (res.ok) {
      setPrivatePrompt(null);
      setPrivatePromptPassword('');
    } else {
      setPrivatePromptError(res.error || 'Incorrect password.');
    }
  };

  const confirmLeaveRoom = () => {
    intentionalCloseRef.current = true;
    voice.leaveVoice();
    sendWs('leave_room');
    wsRef.current?.close();
    setLeaveConfirmOpen(false);
    setActiveRoomCode(null);
    setRoomState(null);
    setDrawerOpen(false);
    setUnreadChat(0);
    setLatestDrawEvent(null);
    setLatestActionEvent(null);
    setLatestBlastEvent(null);
    setLatestUnoShout(null);
    window.history.replaceState({}, '', window.location.pathname);
  };

  const openDrawer = (tab: 'chat' | 'voice' | 'log') => {
    if (isSpectator) return;
    setDrawerTab(tab);
    setDrawerOpen(true);
    if (tab === 'chat') setUnreadChat(0);
  };

  const toggleSfx = () => {
    const next = !sfxMuted;
    sfx.setMuted(next);
    setSfxMuted(next);
  };

  // ============================================================================
  // RENDER: ACTIVE ROOM (LOBBY WITHOUT NAV BAR, OR LIVE 16:9 MATCH WITH NAV BAR)
  // ============================================================================
  if (activeRoomCode) {
    const voiceCount = roomState?.voicePeers.length ?? 0;
    const maxVoiceMembers = roomState?.settings.maxPlayers ?? 4;
    const isPlayingStage = Boolean(roomState && roomState.phase !== 'lobby');
    const isHost = Boolean(seatedMe?.isHost);
    const currentMode = roomState?.settings.gameMode ?? 'classic';

    return (
      <div
        ref={roomStageRef}
        className="h-[100dvh] w-full bg-[#05080D] flex items-center justify-center overflow-hidden"
      >
        {/* Strict Landscape 16:9 Ratio Stage Container for Live Game (full-bleed for Lobby) */}
        <div
          className={
            isPlayingStage
              ? `relative flex flex-col bg-[#0B1117] text-slate-100 overflow-hidden aspect-video w-[min(100vw,calc(100dvh*16/9))] h-[min(100dvh,calc(100vw*9/16))] max-w-full max-h-full ${
                  isFullscreen ? '' : 'sm:rounded-2xl sm:border sm:border-white/12 sm:shadow-[0_24px_80px_rgba(0,0,0,0.85)]'
                }`
              : 'relative h-full w-full flex flex-col bg-[#0B1117] text-slate-100 overflow-hidden'
          }
        >
          {/* In-Match Collapsible Navigation Bar (ONLY during live match — Lobby has no nav bar) */}
          {isPlayingStage && (
            <>
              <header
                className={`absolute top-0 inset-x-0 h-11 sm:h-12 px-3 sm:px-4 border-b border-white/12 bg-[#0F1620]/96 backdrop-blur-md flex items-center justify-between gap-2 z-40 shadow-[0_12px_36px_rgba(0,0,0,0.65)] transition-transform duration-200 ease-out ${
                  navOpen ? 'translate-y-0' : '-translate-y-full pointer-events-none'
                }`}
              >
                <div className="flex items-center gap-2 min-w-0">
                  <button
                    type="button"
                    onClick={() => setLeaveConfirmOpen(true)}
                    className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-xl text-slate-300 hover:text-white hover:bg-white/10 transition shrink-0"
                    aria-label="Leave or quit room"
                    title="Quit / Play Again"
                  >
                    <ArrowLeft className="w-4 h-4" />
                  </button>
                  <div className="min-w-0 flex items-center gap-2">
                    <span className="font-display font-extrabold text-base sm:text-lg tracking-wide text-white whitespace-nowrap">
                      {GAME_MODE_LABELS[currentMode].short}
                    </span>
                    <span className="font-mono-tabular text-xs font-semibold text-slate-300">{activeRoomCode}</span>
                    {roomState?.settings.visibility === 'private' && (
                      <Lock className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                    )}
                    {isSpectator && (
                      <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-sky-300 whitespace-nowrap">
                        <Eye className="w-3.5 h-3.5" />
                        Spectator
                      </span>
                    )}
                    {connectionStatus === 'reconnecting' && (
                      <span className="text-[10px] text-amber-300 whitespace-nowrap">Reconnecting...</span>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
                  {/* Seated Players ONLY: Live Voice Call, Chat (with red unread dot + count), and Log */}
                  {!isSpectator && (
                    <>
                      {voice.inVoice ? (
                        <>
                          <button
                            type="button"
                            disabled={Boolean(seatedMe?.hostMuted) || voice.pttEnabled}
                            onClick={voice.toggleMute}
                            className={`min-h-[36px] px-2.5 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 transition whitespace-nowrap disabled:opacity-50 ${
                              voice.isMuted
                                ? 'bg-rose-600/30 text-rose-200 border border-rose-500/40'
                                : 'bg-[#379711]/30 text-[#4ADE80] border border-[#379711]/55'
                            }`}
                            title={voice.isMuted ? 'Unmute Mic' : 'Mute Mic'}
                          >
                            {voice.isMuted ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
                            <span className="hidden sm:inline">{voice.isMuted ? 'Muted' : 'Live'}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => openDrawer('voice')}
                            className="min-h-[36px] px-2.5 rounded-xl bg-white/8 hover:bg-white/14 text-slate-200 text-xs font-semibold font-mono-tabular inline-flex items-center gap-1 transition"
                            title="Voice Call Settings"
                          >
                            <PhoneCall className="w-3.5 h-3.5 text-[#4ADE80]" />
                            <span>
                              {voiceCount}/{maxVoiceMembers}
                            </span>
                          </button>
                        </>
                      ) : (
                        <button
                          type="button"
                          onClick={() => openDrawer('voice')}
                          className="min-h-[36px] px-2.5 sm:px-3 rounded-xl bg-white/6 hover:bg-white/12 text-slate-200 text-xs font-semibold inline-flex items-center gap-1.5 transition whitespace-nowrap"
                          title="Join Voice Call"
                        >
                          <Mic className="w-4 h-4" />
                          <span className="hidden sm:inline">
                            Call ({voiceCount}/{maxVoiceMembers})
                          </span>
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => openDrawer('chat')}
                        className="relative min-h-[36px] min-w-[36px] px-2.5 rounded-xl bg-white/6 hover:bg-white/12 text-slate-200 inline-flex items-center justify-center gap-1.5 transition"
                        aria-label={unreadChat > 0 ? `Open chat (${unreadChat} unread)` : 'Open chat'}
                        title="Room Chat"
                      >
                        <MessageSquare className="w-4 h-4" />
                        {unreadChat > 0 && (
                          <span className="absolute -top-1.5 -right-1.5 min-w-[19px] h-[19px] px-1 rounded-full bg-[#EF4444] ring-2 ring-[#0F1620] text-[10px] font-mono-tabular font-bold text-white flex items-center justify-center shadow-[0_0_10px_rgba(239,68,68,0.85)]">
                            {unreadChat > 99 ? '99+' : unreadChat}
                          </span>
                        )}
                      </button>

                      <button
                        type="button"
                        onClick={() => openDrawer('log')}
                        className="inline-flex min-h-[36px] min-w-[36px] rounded-xl bg-white/6 hover:bg-white/12 text-slate-200 items-center justify-center transition"
                        aria-label="Game log"
                        title="Game Log"
                      >
                        <ScrollText className="w-4 h-4" />
                      </button>
                    </>
                  )}

                  {/* Board & Card Customization */}
                  <button
                    type="button"
                    onClick={() => setCustomizeOpen(true)}
                    className="min-h-[36px] px-2.5 rounded-xl bg-white/6 hover:bg-white/12 text-slate-200 text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition whitespace-nowrap"
                    aria-label="Customize board and cards"
                    title="Customize Board & Cards"
                  >
                    <Palette className="w-4 h-4 text-[#FDE047]" />
                    <span className="hidden lg:inline">Customize</span>
                  </button>

                  {/* Color-blind mode toggle */}
                  <button
                    type="button"
                    onClick={() => setColorBlind((v) => !v)}
                    className={`min-h-[36px] min-w-[36px] rounded-xl inline-flex items-center justify-center transition ${
                      colorBlind ? 'bg-[#0956BF] text-white' : 'bg-white/6 text-slate-300 hover:bg-white/12'
                    }`}
                    aria-label="Toggle color-blind symbols"
                    title={colorBlind ? 'Color-blind symbols ON' : 'Color-blind symbols OFF'}
                  >
                    <Eye className="w-4 h-4" />
                  </button>

                  {/* Game Sound Effects mute toggle */}
                  <button
                    type="button"
                    onClick={toggleSfx}
                    className="min-h-[36px] min-w-[36px] rounded-xl bg-white/6 hover:bg-white/12 text-slate-300 inline-flex items-center justify-center transition"
                    aria-label={sfxMuted ? 'Unmute game sound' : 'Mute game sound'}
                    title={sfxMuted ? 'Game Sound Muted' : 'Game Sound On'}
                  >
                    {sfxMuted ? <VolumeX className="w-4 h-4 text-slate-500" /> : <Volume2 className="w-4 h-4" />}
                  </button>

                  {/* Landscape Fullscreen toggle */}
                  <button
                    type="button"
                    onClick={() => void toggleLandscapeFullscreen()}
                    className={`min-h-[36px] px-2.5 rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition whitespace-nowrap ${
                      isFullscreen
                        ? 'bg-white text-slate-950'
                        : 'bg-white/6 hover:bg-white/12 text-slate-200'
                    }`}
                    aria-label={isFullscreen ? 'Exit fullscreen' : 'Enter landscape fullscreen'}
                    title={isFullscreen ? 'Exit Fullscreen' : 'Landscape Fullscreen'}
                  >
                    {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
                    <span className="hidden md:inline">{isFullscreen ? 'Exit' : 'Fullscreen'}</span>
                  </button>

                  {/* Rules help */}
                  <button
                    type="button"
                    onClick={() => setRulesOpen(true)}
                    className="min-h-[36px] min-w-[36px] rounded-xl bg-white/6 hover:bg-white/12 text-slate-300 inline-flex items-center justify-center transition"
                    aria-label="UNO rules"
                    title="Game Rules"
                  >
                    <HelpCircle className="w-4 h-4" />
                  </button>

                  {/* Quick hide nav arrow */}
                  <button
                    type="button"
                    onClick={() => setNavOpen(false)}
                    className="min-h-[36px] min-w-[36px] rounded-xl bg-white/10 hover:bg-white/20 text-white inline-flex items-center justify-center transition"
                    aria-label="Hide navigation bar"
                    title="Hide Navigation Bar"
                  >
                    <ChevronUp className="w-4 h-4" />
                  </button>
                </div>
              </header>

              {/* Compact Pull-Arrow Toggle Handle for In-Game Navigation Bar (shows red unread count when hidden!) */}
              <button
                type="button"
                onClick={() => setNavOpen((v) => !v)}
                aria-label={navOpen ? 'Hide navigation bar' : 'Show navigation bar'}
                title={navOpen ? 'Hide Navigation Bar' : 'Show Navigation Bar'}
                className={`absolute left-2.5 z-40 h-7 px-2.5 rounded-b-xl border-x border-b border-white/20 bg-[#0F1620]/94 hover:bg-[#1B2738] text-slate-100 shadow-lg backdrop-blur-md inline-flex items-center justify-center gap-1 transition-all duration-200 active:scale-95 ${
                  navOpen ? 'top-11 sm:top-12' : 'top-0'
                }`}
              >
                {navOpen ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                {!navOpen && !isSpectator && unreadChat > 0 && (
                  <span className="min-w-[17px] h-[17px] px-1 rounded-full bg-[#EF4444] text-[10px] font-mono-tabular font-bold text-white flex items-center justify-center shadow-[0_0_8px_rgba(239,68,68,0.85)]">
                    {unreadChat > 99 ? '99+' : unreadChat}
                  </span>
                )}
              </button>
            </>
          )}

          {/* Room Toast Notification (with explicit close button) */}
          {toast && (
            <div
              className={`absolute left-1/2 -translate-x-1/2 z-50 px-4 max-w-full transition-all duration-200 ${
                isPlayingStage && navOpen ? 'top-13' : 'top-2.5'
              }`}
            >
              <div
                className={`rounded-xl pl-4 pr-2 py-1.5 text-xs sm:text-sm font-semibold shadow-2xl border backdrop-blur-md flex items-center gap-2 ${
                  toast.tone === 'win'
                    ? 'bg-[#132919]/95 border-[#4ADE80]/40 text-[#86EFAC]'
                    : toast.tone === 'warn'
                    ? 'bg-[#2B1517]/95 border-rose-500/40 text-rose-200'
                    : 'bg-[#161F2A]/95 border-white/15 text-white'
                }`}
              >
                <span>{toast.text}</span>
                <button
                  type="button"
                  onClick={() => setToast(null)}
                  className="p-1 rounded-lg hover:bg-white/10 text-current opacity-80 hover:opacity-100"
                  aria-label="Close notification"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}

          {/* Room Content */}
          {!roomState ? (
            <div className="flex-1 flex items-center justify-center text-sm text-slate-400">
              {connectionStatus === 'reconnecting'
                ? `Reconnecting to room ${activeRoomCode}...`
                : `Connecting to room ${activeRoomCode}...`}
            </div>
          ) : roomState.phase === 'lobby' ? (
            <LobbyView
              state={roomState}
              isFullscreen={isFullscreen}
              onToggleFullscreen={() => void toggleLandscapeFullscreen()}
              onOpenCustomize={() => setCustomizeOpen(true)}
              onOpenRules={() => setRulesOpen(true)}
              inVoice={voice.inVoice}
              voiceMuted={voice.isMuted}
              voiceCount={voiceCount}
              unreadChat={unreadChat}
              onOpenVoice={() => openDrawer('voice')}
              onOpenChat={() => openDrawer('chat')}
              onUpdateSettings={(patch: {
                gameMode: GameMode;
                scoreMode: ScoreMode;
                houseRules: HouseRules;
                maxPlayers: number;
                maxSpectators: number;
              }) => sendWs('update_settings', patch)}
              onStartGame={() => sendWs('start_game')}
              onAddBot={() => sendWs('add_bot')}
              onRemoveBot={(targetId) => sendWs('remove_bot', { targetId })}
              onKickPlayer={(targetId) => sendWs('kick_player', { targetId })}
              onQuitRoom={() => setLeaveConfirmOpen(true)}
            />
          ) : (
            <GameTable
              state={roomState}
              colorBlind={colorBlind}
              customization={customization}
              isFullscreen={isFullscreen}
              onToggleFullscreen={() => void toggleLandscapeFullscreen()}
              speakingMap={isSpectator ? {} : voice.speakingMap}
              reactions={isSpectator ? [] : reactions}
              latestDrawEvent={latestDrawEvent}
              latestActionEvent={latestActionEvent}
              latestBlastEvent={latestBlastEvent}
              latestUnoShout={latestUnoShout}
              voicePttActive={!isSpectator && voice.inVoice && voice.pttEnabled}
              voicePttHolding={voice.pttHolding}
              onPttHoldChange={voice.setPttHolding}
              onPlayCard={(cardId, chosenColor?: ActiveColor) => {
                haptic(18);
                sendWs('play_card', { cardId, chosenColor });
              }}
              onDrawCard={() => {
                sendWs('draw_card');
              }}
              onPassTurn={() => sendWs('pass_turn')}
              onChooseStartColor={(chosenColor) => sendWs('choose_start_color', { chosenColor })}
              onChooseFlipColor={(chosenColor) => sendWs('choose_flip_color', { chosenColor })}
              onChooseRouletteColor={(chosenColor) => sendWs('choose_roulette_color', { chosenColor })}
              onChallengeWild4={(action) => sendWs('challenge_wild4', { action })}
              onSwapHand={(targetPlayerId) => sendWs('swap_hand', { targetPlayerId })}
              onCallUno={() => {
                haptic([35, 35, 65]);
                sendWs('call_uno');
              }}
              onCatchUno={(targetPlayerId) => sendWs('catch_uno', { targetPlayerId })}
              onSendReaction={(emoji) => sendWs('send_reaction', { emoji })}
              onNextRound={() => sendWs('next_round')}
              onPlayAgain={() => sendWs('play_again')}
              onQuitRoom={() => setLeaveConfirmOpen(true)}
            />
          )}
        </div>

        {/* Chat / Voice / Log Drawer — STRICTLY MOUNTED FOR SEATED PLAYERS ONLY */}
        {roomState && !isSpectator && (
          <ChatVoiceDrawer
            open={drawerOpen}
            initialTab={drawerTab}
            onTabChange={(nextTab) => {
              setDrawerTab(nextTab);
              if (nextTab === 'chat') setUnreadChat(0);
            }}
            onQuitRoom={() => setLeaveConfirmOpen(true)}
            onClose={() => setDrawerOpen(false)}
            myId={roomState.myId}
            isHost={isHost}
            maxPlayers={maxVoiceMembers}
            players={roomState.players}
            chat={roomState.chat}
            gameLog={roomState.gameLog}
            onSendChat={(text) => sendWs('send_chat', { text })}
            onSendReaction={(emoji) => sendWs('send_reaction', { emoji })}
            voice={voice}
            onHostMutePeer={(targetId, muted) => sendWs('voice_host_mute', { targetId, muted })}
          />
        )}

        {/* Quit / Play Again Modal (with explicit Close button) */}
        {leaveConfirmOpen && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4"
            onClick={() => setLeaveConfirmOpen(false)}
          >
            <div
              className="w-full max-w-sm rounded-2xl border border-white/12 bg-[#141C25] p-6 shadow-2xl space-y-4"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h3 className="text-base font-semibold text-white">Room {activeRoomCode}</h3>
                  <p className="text-xs text-slate-400 mt-0.5">
                    {isSpectator
                      ? 'Leave spectator view and return to the home screen?'
                      : roomState?.phase === 'playing'
                      ? 'Leaving turns your table card gray, returns your cards to the pile, and notifies everyone.'
                      : 'Choose whether to play again or quit back to the home screen.'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setLeaveConfirmOpen(false)}
                  className="min-h-[36px] min-w-[36px] rounded-xl text-slate-400 hover:text-white hover:bg-white/10 inline-flex items-center justify-center transition shrink-0"
                  aria-label="Close quit dialog"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="space-y-2">
                {isHost && roomState && roomState.phase !== 'lobby' && (
                  <button
                    type="button"
                    onClick={() => {
                      sendWs('play_again');
                      setLeaveConfirmOpen(false);
                    }}
                    className="w-full min-h-[44px] rounded-xl bg-[#2E8B0E] hover:bg-[#25710B] text-xs font-semibold text-white inline-flex items-center justify-center gap-2 transition"
                  >
                    <RefreshCw className="w-4 h-4" />
                    Play Again (Return to Lobby)
                  </button>
                )}

                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => setLeaveConfirmOpen(false)}
                    className="min-h-[44px] rounded-xl bg-white/10 hover:bg-white/15 text-xs font-semibold text-white transition"
                  >
                    Stay in Room
                  </button>
                  <button
                    type="button"
                    onClick={confirmLeaveRoom}
                    className="min-h-[44px] rounded-xl bg-[#D72600] hover:bg-[#B91F00] text-xs font-semibold text-white inline-flex items-center justify-center gap-1.5 transition"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    Quit Room
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        <CustomizeModal
          open={customizeOpen}
          value={customization}
          onChange={setCustomization}
          onClose={() => setCustomizeOpen(false)}
        />
        <RulesModal open={rulesOpen} initialMode={currentMode} onClose={() => setRulesOpen(false)} />
      </div>
    );
  }

  // ============================================================================
  // RENDER: HOME SCREEN (No Top 20 / No Sign In — Public & Private Rooms + Spectator)
  // ============================================================================
  const showcaseCards = SHOWCASE_BY_MODE[createGameMode];
  const showcaseDark = createGameMode === 'flip';

  return (
    <div className="min-h-screen flex flex-col bg-[#0B1117] text-slate-100">
      {/* Strict 3-Zone Top Bar (Zero Top 20, Zero Sign In) */}
      <header className="w-full border-b border-white/10 bg-[#0B1117]/90 backdrop-blur-md sticky top-0 z-30">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-8">
          {/* Zone 1: Brand Wordmark */}
          <span className="font-display text-2xl font-extrabold tracking-tight text-white whitespace-nowrap shrink-0">
            UNO Arena
          </span>

          {/* Zone 2: Mode Quick-Switch Links */}
          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-300">
            {(['classic', 'no_mercy', 'flip'] as GameMode[]).map((mode) => (
              <button
                key={mode}
                type="button"
                onClick={() => setCreateGameMode(mode)}
                className={`transition-colors whitespace-nowrap shrink-0 ${
                  createGameMode === mode ? 'text-white font-semibold' : 'hover:text-white'
                }`}
              >
                {GAME_MODE_LABELS[mode].name}
              </button>
            ))}
          </nav>

          {/* Zone 3: Customize Action (Game Rules lives inside the Showcase Card Box) */}
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setCustomizeOpen(true)}
              className="min-h-[40px] px-3.5 rounded-lg border border-white/14 bg-white/6 hover:bg-white/12 text-white text-xs font-semibold transition inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <Palette className="w-3.5 h-3.5 text-[#FDE047]" />
              Customize
            </button>
          </div>
        </div>
      </header>

      {/* Home Toast Notification (with explicit close button) */}
      {toast && (
        <div className="fixed top-20 left-1/2 -translate-x-1/2 z-50 px-4 max-w-full">
          <div className="rounded-xl bg-[#2B1517]/95 border border-rose-500/40 pl-4 pr-2 py-2 text-xs font-semibold text-rose-200 shadow-2xl flex items-center gap-2">
            <span>{toast.text}</span>
            <button
              type="button"
              onClick={() => setToast(null)}
              className="p-1 rounded-lg hover:bg-white/10 text-rose-200"
              aria-label="Close message"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Main Content */}
      <main className="flex-1 flex flex-col justify-center max-w-7xl w-full mx-auto px-4 sm:px-6 py-7 sm:py-9 space-y-7">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-7 lg:gap-8 items-start">
          {/* Left Column: Player Name + Create Room (Public/Private + Mode + Players + Spectators) */}
          <div className="lg:col-span-6 space-y-5">
            <div className="space-y-2.5">
              <h1 className="font-display text-4xl sm:text-5xl font-extrabold tracking-tight text-white leading-[1.04] [text-wrap:balance]">
                Classic, No Mercy &amp; Flip UNO — Live Online.
              </h1>
              <p className="text-sm text-slate-300 leading-relaxed max-w-xl">
                Create a Public or password-protected Private room, set seats and spectator limits, and play on a true
                16:9 landscape table with auto-sorted hands, live voice, and chat.
              </p>
            </div>

            {/* Player Identity & Create Room Card */}
            <div className="rounded-3xl border border-white/10 bg-[#121923] p-5 sm:p-6 space-y-5 shadow-[0_20px_50px_rgba(0,0,0,0.45)]">
              {/* Name & Avatar Color */}
              <div className="space-y-2.5">
                <label htmlFor="player-name-input" className="text-xs font-semibold text-slate-300 block">
                  Your Table Name
                </label>
                <div className="flex items-center gap-3">
                  <div
                    style={{ backgroundColor: avatarColor }}
                    className="w-11 h-11 rounded-2xl flex items-center justify-center text-sm font-bold text-white shrink-0 shadow-md ring-2 ring-white/15"
                  >
                    {(displayName.trim() || 'PL').slice(0, 2).toUpperCase()}
                  </div>
                  <input
                    id="player-name-input"
                    type="text"
                    maxLength={20}
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    placeholder="Enter nickname..."
                    className="flex-1 min-h-[46px] rounded-2xl bg-[#0A0F16] border border-white/12 px-4 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-white/40 transition"
                  />
                </div>
                <div className="flex items-center gap-2 pt-0.5">
                  {AVATAR_COLORS.map((hex) => (
                    <button
                      key={hex}
                      type="button"
                      onClick={() => setAvatarColor(hex)}
                      style={{ backgroundColor: hex }}
                      aria-label={`Select avatar color ${hex}`}
                      className={`w-6 h-6 rounded-full transition-transform ${
                        avatarColor === hex
                          ? 'ring-2 ring-white ring-offset-2 ring-offset-[#121923] scale-110'
                          : 'opacity-75 hover:opacity-100'
                      }`}
                    />
                  ))}
                </div>
              </div>

              <div className="h-px bg-white/8" />

              {/* CREATE ROOM SECTION */}
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <h2 className="text-sm font-semibold text-white">Create a Room</h2>
                  <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-[#0A0F16] border border-white/10">
                    <button
                      type="button"
                      onClick={() => setCreateVisibility('public')}
                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition ${
                        createVisibility === 'public' ? 'bg-white text-slate-950' : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      <Globe className="w-3.5 h-3.5" />
                      Public
                    </button>
                    <button
                      type="button"
                      onClick={() => setCreateVisibility('private')}
                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition ${
                        createVisibility === 'private' ? 'bg-white text-slate-950' : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      <Lock className="w-3.5 h-3.5" />
                      Private
                    </button>
                  </div>
                </div>

                {/* Game Mode Selector */}
                <div className="grid grid-cols-3 gap-2">
                  {(['classic', 'no_mercy', 'flip'] as GameMode[]).map((mode) => {
                    const active = createGameMode === mode;
                    return (
                      <button
                        key={mode}
                        type="button"
                        onClick={() => setCreateGameMode(mode)}
                        className={`min-h-[52px] px-2.5 py-2 rounded-xl border text-left transition flex flex-col justify-center gap-0.5 ${
                          active
                            ? mode === 'classic'
                              ? 'border-[#0956BF]/70 bg-[#0956BF]/20 text-white'
                              : mode === 'no_mercy'
                              ? 'border-[#D72600]/70 bg-[#D72600]/20 text-white'
                              : 'border-[#7C3AED]/70 bg-[#7C3AED]/20 text-white'
                            : 'border-white/10 bg-[#0A0F16] text-slate-300 hover:bg-white/[0.04]'
                        }`}
                      >
                        <span className="inline-flex items-center gap-1.5 text-xs font-bold">
                          {mode === 'classic' && <Sparkles className="w-3.5 h-3.5 text-sky-300 shrink-0" />}
                          {mode === 'no_mercy' && <Flame className="w-3.5 h-3.5 text-rose-400 shrink-0" />}
                          {mode === 'flip' && <RefreshCw className="w-3.5 h-3.5 text-fuchsia-300 shrink-0" />}
                          {GAME_MODE_LABELS[mode].short}
                        </span>
                        <span className="text-[10px] text-slate-400 leading-tight">
                          {mode === 'classic' ? 'Official 108' : mode === 'no_mercy' ? '+10 & 25 KO' : 'Light & Dark'}
                        </span>
                      </button>
                    );
                  })}
                </div>

                {/* Room Name & Password (Private requires both; Public allows optional room name) */}
                {createVisibility === 'private' ? (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div>
                      <label htmlFor="create-room-name" className="text-[11px] font-medium text-slate-400 block mb-1">
                        Private Room Name *
                      </label>
                      <input
                        id="create-room-name"
                        type="text"
                        maxLength={32}
                        value={createRoomName}
                        onChange={(e) => setCreateRoomName(e.target.value)}
                        placeholder="Friday Night Table"
                        className="w-full min-h-[42px] rounded-xl bg-[#0A0F16] border border-white/12 px-3.5 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-white/40"
                      />
                    </div>
                    <div>
                      <label htmlFor="create-room-pass" className="text-[11px] font-medium text-slate-400 block mb-1">
                        Room Password *
                      </label>
                      <div className="relative">
                        <input
                          id="create-room-pass"
                          type={showCreatePassword ? 'text' : 'password'}
                          maxLength={48}
                          value={createPassword}
                          onChange={(e) => setCreatePassword(e.target.value)}
                          placeholder="Min 3 characters"
                          className="w-full min-h-[42px] rounded-xl bg-[#0A0F16] border border-white/12 pl-3.5 pr-9 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-white/40"
                        />
                        <button
                          type="button"
                          onClick={() => setShowCreatePassword((v) => !v)}
                          className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-white"
                          aria-label={showCreatePassword ? 'Hide password' : 'Show password'}
                        >
                          {showCreatePassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                        </button>
                      </div>
                    </div>
                  </div>
                ) : (
                  <div>
                    <label htmlFor="create-public-name" className="text-[11px] font-medium text-slate-400 block mb-1">
                      Room Name (optional)
                    </label>
                    <input
                      id="create-public-name"
                      type="text"
                      maxLength={32}
                      value={createRoomName}
                      onChange={(e) => setCreateRoomName(e.target.value)}
                      placeholder="Open UNO Table"
                      className="w-full min-h-[40px] rounded-xl bg-[#0A0F16] border border-white/12 px-3.5 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-white/40"
                    />
                  </div>
                )}

                {/* Max Players & Max Spectators */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="text-slate-400">Players</span>
                      <span className="font-mono-tabular font-semibold text-white">{createMaxPlayers}</span>
                    </div>
                    <div className="flex items-center gap-1 bg-[#0A0F16] border border-white/10 p-1 rounded-xl">
                      {PLAYER_COUNT_PRESETS.map((n) => (
                        <button
                          key={n}
                          type="button"
                          onClick={() => setCreateMaxPlayers(n)}
                          className={`flex-1 h-7 rounded-lg text-[11px] font-mono-tabular font-bold transition ${
                            createMaxPlayers === n ? 'bg-white text-slate-950' : 'text-slate-400 hover:text-white'
                          }`}
                        >
                          {n}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="text-slate-400">Max Spectators</span>
                      <span className="font-mono-tabular font-semibold text-white">
                        {createMaxSpectators === 0 ? 'None' : createMaxSpectators}
                      </span>
                    </div>
                    <div className="flex items-center gap-1 bg-[#0A0F16] border border-white/10 p-1 rounded-xl">
                      {SPECTATOR_COUNT_PRESETS.map((n) => (
                        <button
                          key={n}
                          type="button"
                          onClick={() => setCreateMaxSpectators(n)}
                          className={`flex-1 h-7 rounded-lg text-[11px] font-mono-tabular font-bold transition ${
                            createMaxSpectators === n ? 'bg-white text-slate-950' : 'text-slate-400 hover:text-white'
                          }`}
                        >
                          {n}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                <button
                  type="button"
                  disabled={creatingRoom}
                  onClick={handleCreateRoom}
                  className="w-full min-h-[48px] rounded-2xl bg-gradient-to-b from-[#E52C00] to-[#C22200] hover:from-[#F23407] hover:to-[#CC2400] disabled:opacity-50 text-white font-semibold text-sm inline-flex items-center justify-center gap-2 shadow-[0_10px_28px_rgba(215,38,0,0.35)] transition active:scale-[0.98]"
                >
                  <Plus className="w-4 h-4" />
                  Create {createVisibility === 'private' ? 'Private' : 'Public'} {GAME_MODE_LABELS[createGameMode].short} Room
                </button>
              </div>
            </div>
          </div>

          {/* Right Column: Live 16:9 Showcase + Join Room & Spectator Below */}
          <div className="lg:col-span-6 space-y-5">
            {/* Tactile Card Table Showcase (reflects live Board & Card Customization + Game Rules inside box) */}
            <div
              className="relative rounded-3xl border border-white/12 overflow-hidden min-h-[260px] sm:min-h-[300px] flex flex-col justify-between gap-3 p-4 sm:p-6 shadow-[0_24px_60px_rgba(0,0,0,0.5)] transition-all duration-500"
              style={getBoardSurfaceStyle(customization.boardMaterial, customization.boardColor, showcaseDark)}
            >
              <div className="absolute inset-0 bg-gradient-to-t from-[#090D13]/90 via-[#090D13]/15 to-[#090D13]/50" />

              <div className="relative z-10 flex items-center justify-between gap-2 text-xs text-slate-200">
                <span className="font-semibold">{GAME_MODE_LABELS[createGameMode].name}</span>
                <span className="font-mono-tabular text-slate-300">16:9 Landscape · 2–10 Players</span>
              </div>

              <div className="relative z-10 flex items-center justify-center py-2 sm:py-3">
                <div className="flex items-center justify-center -space-x-6 sm:-space-x-7 scale-90 sm:scale-100 origin-center">
                  {showcaseCards.map((c, idx) => {
                    const rot = (idx - 2) * 10;
                    const lift = Math.abs(idx - 2) * 7;
                    return (
                      <div
                        key={c.id}
                        style={{ transform: `rotate(${rot}deg) translateY(${lift}px)` }}
                        className="transition-transform duration-200 hover:-translate-y-4 hover:z-30"
                      >
                        <UnoCard
                          card={c}
                          flipSide={showcaseDark ? 'dark' : 'light'}
                          size="md"
                          colorBlind={colorBlind}
                          cardStyle={customization.cardStyle}
                          cardBack={customization.cardBack}
                          turnGlow={idx === 2}
                        />
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="relative z-10 space-y-2.5 text-xs text-slate-200">
                <p className="text-[11px] sm:text-xs text-slate-200/95 leading-snug">
                  Auto-Sorted Hand · Live Voice &amp; Chat · Spectator Mode
                </p>
                <div className="pt-2.5 border-t border-white/12 flex flex-wrap items-center justify-between gap-2.5">
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                    <button
                      type="button"
                      onClick={() => setCustomizeOpen(true)}
                      className="text-[#FDE047] underline underline-offset-4 hover:text-white transition whitespace-nowrap"
                    >
                      Customize Board &amp; Cards
                    </button>
                    <button
                      type="button"
                      onClick={() => setColorBlind((v) => !v)}
                      className="text-white underline underline-offset-4 hover:text-[#FDE047] transition whitespace-nowrap"
                    >
                      {colorBlind ? 'Color-Blind: On' : 'Color-Blind'}
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={() => setRulesOpen(true)}
                    className="min-h-[38px] px-4 rounded-xl bg-white text-slate-950 text-xs font-bold hover:bg-slate-200 shadow-lg transition inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 active:scale-95"
                  >
                    <HelpCircle className="w-4 h-4" />
                    Game Rules
                  </button>
                </div>
              </div>
            </div>

            {/* JOIN ROOM PANEL (Public/Private check + Join button + Spectator button with Eye icon BELOW) */}
            <div className="rounded-3xl border border-white/10 bg-[#121923] p-5 sm:p-6 space-y-4 shadow-[0_20px_50px_rgba(0,0,0,0.4)]">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-sm font-semibold text-white">Join an Existing Room</h2>
                <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-[#0A0F16] border border-white/10">
                  <button
                    type="button"
                    onClick={() => setJoinVisibility('public')}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition ${
                      joinVisibility === 'public' ? 'bg-white text-slate-950' : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    <Globe className="w-3.5 h-3.5" />
                    Public
                  </button>
                  <button
                    type="button"
                    onClick={() => setJoinVisibility('private')}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition ${
                      joinVisibility === 'private' ? 'bg-white text-slate-950' : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    <Lock className="w-3.5 h-3.5" />
                    Private
                  </button>
                </div>
              </div>

              <div className="space-y-2.5">
                <input
                  id="room-code-input"
                  type="text"
                  maxLength={80}
                  value={joinCodeInput}
                  onChange={(e) => {
                    const raw = e.target.value.trim();
                    const match = raw.match(/[?&]room=([A-Za-z0-9]{6})/i);
                    const cleaned = (match ? match[1] : raw).toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
                    setJoinCodeInput(cleaned);
                  }}
                  placeholder="Enter 6-character room code (e.g. ABC123)"
                  className="w-full min-h-[46px] rounded-2xl bg-[#0A0F16] border border-white/12 px-4 font-mono-tabular text-sm font-semibold tracking-[0.18em] text-white placeholder:text-slate-500 placeholder:tracking-normal placeholder:font-sans placeholder:font-normal focus:outline-none focus:border-white/40 uppercase transition"
                />

                {joinVisibility === 'private' && (
                  <div className="relative">
                    <input
                      type={showJoinPassword ? 'text' : 'password'}
                      maxLength={48}
                      value={joinPasswordInput}
                      onChange={(e) => setJoinPasswordInput(e.target.value)}
                      placeholder="Enter Private Room Password..."
                      className="w-full min-h-[44px] rounded-2xl bg-[#0A0F16] border border-amber-400/35 pl-4 pr-10 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-amber-300"
                    />
                    <button
                      type="button"
                      onClick={() => setShowJoinPassword((v) => !v)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white"
                      aria-label={showJoinPassword ? 'Hide password' : 'Show password'}
                    >
                      {showJoinPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                )}

                {/* JOIN ROOM BUTTON — PLACED DIRECTLY BELOW THE CODE / PASSWORD INPUTS */}
                <button
                  type="button"
                  disabled={joiningRoom}
                  onClick={() =>
                    void verifyAndEnterRoom(joinCodeInput, {
                      visibility: joinVisibility,
                      password: joinVisibility === 'private' ? joinPasswordInput : '',
                      asSpectator: false,
                    })
                  }
                  className="w-full min-h-[46px] px-5 rounded-2xl bg-[#0956BF] hover:bg-[#0B66E0] disabled:opacity-50 text-white text-sm font-semibold transition active:scale-[0.98]"
                >
                  Join Room
                </button>

                {/* SPECTATOR BUTTON WITH EYE ICON — PLACED BELOW JOIN OPTIONS */}
                <button
                  type="button"
                  disabled={joiningRoom}
                  onClick={() =>
                    void verifyAndEnterRoom(joinCodeInput, {
                      visibility: joinVisibility,
                      password: joinVisibility === 'private' ? joinPasswordInput : '',
                      asSpectator: true,
                    })
                  }
                  className="w-full min-h-[44px] rounded-2xl border border-white/14 bg-white/[0.04] hover:bg-white/[0.09] disabled:opacity-50 text-slate-100 text-xs font-semibold inline-flex items-center justify-center gap-2 transition"
                >
                  <Eye className="w-4 h-4 text-sky-300" />
                  Spectator
                </button>
                <p className="text-[11px] text-slate-400 text-center">
                  Spectators watch live gameplay and hear game audio only (no room chat or voice).
                </p>
              </div>
            </div>
          </div>
        </div>

        {/* SUGGESTED ACTIVE ROOMS */}
        {openRooms.length > 0 && (
          <section className="rounded-3xl border border-white/10 bg-[#121923] p-5 sm:p-6 space-y-4">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <Users className="w-4 h-4 text-[#4ADE80]" />
                <h2 className="text-base font-semibold text-white">Suggested Rooms</h2>
                <span className="text-xs text-slate-400 font-mono-tabular">{openRooms.length} active</span>
              </div>
              <button
                type="button"
                onClick={() => fetchOpenRooms(true)}
                className="min-h-[36px] px-3 rounded-xl border border-white/10 bg-white/5 hover:bg-white/10 text-xs font-medium text-slate-300 hover:text-white inline-flex items-center gap-1.5 transition"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loadingRooms ? 'animate-spin' : ''}`} />
                Refresh
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {openRooms.map((room) => {
                const canJoinSeat = room.phase === 'lobby' && room.playerCount < room.maxPlayers;
                const canSpectate = room.maxSpectators > 0 && room.spectatorCount < room.maxSpectators;
                return (
                  <div
                    key={room.code}
                    className="rounded-2xl border border-white/10 bg-[#0D131C] p-4 flex flex-col justify-between gap-3"
                  >
                    <div className="space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-white truncate">
                          {room.visibility === 'private' ? (
                            <Lock className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                          ) : (
                            <Globe className="w-3.5 h-3.5 text-[#4ADE80] shrink-0" />
                          )}
                          <span className="truncate">{room.roomName}</span>
                        </span>
                        <span className="font-mono-tabular text-xs font-bold tracking-[0.12em] text-slate-300 shrink-0">
                          {room.code}
                        </span>
                      </div>
                      <p className="text-xs text-slate-400">
                        <span className="text-slate-200 font-medium">{GAME_MODE_LABELS[room.gameMode].short}</span> ·{' '}
                        {room.playerCount}/{room.maxPlayers} players · {room.spectatorCount}/{room.maxSpectators}{' '}
                        spectators
                      </p>
                      <p className="text-[11px] text-slate-500">
                        Host: {room.hostName} · {canJoinSeat ? 'Waiting in Lobby' : room.phase === 'lobby' ? 'Full' : 'In Progress'}
                      </p>
                    </div>

                    <div className="flex items-center gap-2">
                      {canJoinSeat && (
                        <button
                          type="button"
                          onClick={() => handleOpenRoomAction(room, false)}
                          className="flex-1 min-h-[38px] px-3 rounded-xl bg-[#2E8B0E] hover:bg-[#25710B] text-white text-xs font-semibold transition whitespace-nowrap"
                        >
                          {room.visibility === 'private' ? 'Join Private' : 'Join Room'}
                        </button>
                      )}
                      {canSpectate && (
                        <button
                          type="button"
                          onClick={() => handleOpenRoomAction(room, true)}
                          className={`${canJoinSeat ? '' : 'flex-1'} min-h-[38px] px-3 rounded-xl border border-white/12 bg-white/6 hover:bg-white/12 text-slate-200 text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition whitespace-nowrap`}
                        >
                          <Eye className="w-3.5 h-3.5 text-sky-300" />
                          Spectator
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        )}
      </main>

      {/* Private Room Password Prompt Modal (with explicit Close button) */}
      {privatePrompt && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/78 backdrop-blur-sm p-4"
          onClick={() => setPrivatePrompt(null)}
        >
          <form
            onSubmit={handlePrivatePromptSubmit}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm rounded-2xl border border-white/14 bg-[#141C25] p-6 shadow-2xl space-y-4"
          >
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <div className="w-10 h-10 rounded-xl bg-amber-500/15 border border-amber-400/30 flex items-center justify-center text-amber-300 shrink-0">
                  <Lock className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-semibold text-white">{privatePrompt.room.roomName}</h3>
                  <p className="text-xs text-slate-400">
                    Code {privatePrompt.room.code} · {privatePrompt.asSpectator ? 'Spectator Access' : 'Player Seat'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setPrivatePrompt(null)}
                className="min-h-[36px] min-w-[36px] rounded-xl text-slate-400 hover:text-white hover:bg-white/10 inline-flex items-center justify-center transition"
                aria-label="Close password popup"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="private-modal-pass" className="text-xs font-medium text-slate-300 block">
                Enter Private Room Password
              </label>
              <input
                id="private-modal-pass"
                type="password"
                autoFocus
                maxLength={48}
                value={privatePromptPassword}
                onChange={(e) => setPrivatePromptPassword(e.target.value)}
                placeholder="Room password..."
                className="w-full min-h-[44px] rounded-xl bg-[#0A0F16] border border-white/14 px-3.5 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-amber-300"
              />
              {privatePromptError && <p className="text-xs text-rose-300">{privatePromptError}</p>}
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => setPrivatePrompt(null)}
                className="min-h-[44px] rounded-xl bg-white/8 hover:bg-white/14 text-xs font-semibold text-slate-200 transition"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={joiningRoom || !privatePromptPassword.trim()}
                className="min-h-[44px] rounded-xl bg-[#0956BF] hover:bg-[#0B66E0] disabled:opacity-50 text-xs font-semibold text-white transition"
              >
                {privatePrompt.asSpectator ? 'Enter as Spectator' : 'Unlock & Join'}
              </button>
            </div>
          </form>
        </div>
      )}

      <CustomizeModal
        open={customizeOpen}
        value={customization}
        onChange={setCustomization}
        onClose={() => setCustomizeOpen(false)}
      />
      <RulesModal open={rulesOpen} initialMode={createGameMode} onClose={() => setRulesOpen(false)} />
    </div>
  );
}
