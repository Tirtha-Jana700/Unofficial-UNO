import {
  Bot,
  Check,
  Copy,
  Crown,
  Eye,
  Flame,
  Globe,
  HelpCircle,
  Link2,
  Lock,
  LogOut,
  Maximize2,
  MessageSquare,
  Mic,
  MicOff,
  Minimize2,
  Palette,
  Play,
  RefreshCw,
  Sliders,
  Sparkles,
  UserMinus,
  Users,
} from 'lucide-react';
import React, { useState } from 'react';
import {
  GAME_MODE_LABELS,
  type ClientRoomState,
  type GameMode,
  type HouseRules,
  type ScoreMode,
} from '../shared/types';

interface LobbyViewProps {
  state: ClientRoomState;
  isFullscreen: boolean;
  onToggleFullscreen: () => void;
  onOpenCustomize: () => void;
  onOpenRules: () => void;
  inVoice: boolean;
  voiceMuted: boolean;
  voiceCount: number;
  unreadChat: number;
  onOpenVoice: () => void;
  onOpenChat: () => void;
  onUpdateSettings: (patch: {
    gameMode: GameMode;
    scoreMode: ScoreMode;
    houseRules: HouseRules;
    maxPlayers: number;
    maxSpectators: number;
  }) => void;
  onStartGame: () => void;
  onAddBot: () => void;
  onRemoveBot: (botId: string) => void;
  onKickPlayer: (playerId: string) => void;
  onQuitRoom: () => void;
}

const PLAYER_COUNT_OPTIONS = [2, 3, 4, 5, 6, 7, 8, 9, 10] as const;
const SPECTATOR_COUNT_OPTIONS = [0, 1, 2, 3, 4, 6, 8, 10] as const;

const GAME_MODES: Array<{ id: GameMode; icon: 'classic' | 'no_mercy' | 'flip'; accent: string }> = [
  { id: 'classic', icon: 'classic', accent: 'border-[#0956BF]/60 bg-[#0956BF]/15 text-white' },
  { id: 'no_mercy', icon: 'no_mercy', accent: 'border-[#D72600]/65 bg-[#D72600]/18 text-white' },
  { id: 'flip', icon: 'flip', accent: 'border-[#7C3AED]/65 bg-[#7C3AED]/18 text-white' },
];

const HOUSE_RULE_ITEMS: Array<{ key: keyof HouseRules; label: string; desc: string; forcedInNoMercy?: boolean }> = [
  {
    key: 'stacking',
    label: 'Stacking (+2 / +4)',
    desc: 'Stack Draw cards to pass the penalty forward.',
    forcedInNoMercy: true,
  },
  { key: 'jumpIn', label: 'Jump-In', desc: 'Play an exact matching color + number card out of turn.' },
  {
    key: 'sevenZeroSwap',
    label: '7-0 Hand Swap',
    desc: '7 swaps hands with a chosen player; 0 rotates all hands.',
    forcedInNoMercy: true,
  },
  {
    key: 'drawUntilPlayable',
    label: 'Draw Until Playable',
    desc: 'Keep drawing until you pull a card you can play.',
    forcedInNoMercy: true,
  },
  {
    key: 'forcedPlay',
    label: 'Forced Play',
    desc: 'Must play if you hold a playable card; cannot pass a playable draw.',
  },
];

export const LobbyView: React.FC<LobbyViewProps> = ({
  state,
  isFullscreen,
  onToggleFullscreen,
  onOpenCustomize,
  onOpenRules,
  inVoice,
  voiceMuted,
  voiceCount,
  unreadChat,
  onOpenVoice,
  onOpenChat,
  onUpdateSettings,
  onStartGame,
  onAddBot,
  onRemoveBot,
  onKickPlayer,
  onQuitRoom,
}) => {
  const [copiedType, setCopiedType] = useState<'code' | 'link' | null>(null);
  const me = state.players.find((p) => p.id === state.myId);
  const isSpectator = !me;
  const isHost = Boolean(me?.isHost);
  const maxPlayers = state.settings.maxPlayers ?? 4;
  const maxSpectators = state.settings.maxSpectators ?? 4;
  const gameMode = state.settings.gameMode ?? 'classic';
  const modeMeta = GAME_MODE_LABELS[gameMode];

  const copyText = (text: string, kind: 'code' | 'link') => {
    navigator.clipboard?.writeText(text).catch(() => {});
    setCopiedType(kind);
    setTimeout(() => setCopiedType(null), 1800);
  };

  const shareUrl = `${window.location.origin}${window.location.pathname}?room=${state.roomCode}`;

  const handleShareInvite = async () => {
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title: `Join ${state.settings.roomName || 'UNO Arena'} — Room ${state.roomCode}`,
          text: `Join my ${modeMeta.name} room (${state.settings.visibility}) with code ${state.roomCode}`,
          url: shareUrl,
        });
        return;
      } catch (err) {
        if ((err as { name?: string })?.name === 'AbortError') return;
      }
    }
    copyText(shareUrl, 'link');
  };

  const emitSettings = (overrides: Partial<Parameters<LobbyViewProps['onUpdateSettings']>[0]>) => {
    if (!isHost) return;
    onUpdateSettings({
      gameMode,
      scoreMode: state.settings.scoreMode,
      houseRules: state.settings.houseRules,
      maxPlayers,
      maxSpectators,
      ...overrides,
    });
  };

  return (
    <div className="flex-1 overflow-y-auto thin-scroll px-4 py-4 sm:py-6">
      <div className="max-w-6xl mx-auto space-y-4">
        {/* Clean Minimal Corner Controls — Customize & Fullscreen Only (No Nav Bar) */}
        <div className="flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onOpenCustomize}
            className="min-h-[38px] px-3.5 rounded-xl border border-white/12 bg-[#141C25] hover:bg-white/10 text-slate-100 text-xs font-semibold inline-flex items-center gap-1.5 transition whitespace-nowrap"
            aria-label="Customize board and cards"
          >
            <Palette className="w-4 h-4 text-[#FDE047]" />
            <span>Customize</span>
          </button>
          <button
            type="button"
            onClick={onToggleFullscreen}
            className={`min-h-[38px] px-3.5 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 transition whitespace-nowrap ${
              isFullscreen
                ? 'bg-white text-slate-950'
                : 'border border-white/12 bg-[#141C25] hover:bg-white/10 text-slate-100'
            }`}
            aria-label={isFullscreen ? 'Exit fullscreen' : 'Enter landscape fullscreen'}
          >
            {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
            <span>{isFullscreen ? 'Exit' : 'Fullscreen'}</span>
          </button>
        </div>

        {/* Room Code & Visibility Banner */}
        <div className="rounded-2xl border border-white/10 bg-[#141C25] p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
              <span className="inline-flex items-center gap-1 font-semibold text-white">
                {state.settings.visibility === 'private' ? (
                  <>
                    <Lock className="w-3.5 h-3.5 text-amber-300" />
                    Private Room
                  </>
                ) : (
                  <>
                    <Globe className="w-3.5 h-3.5 text-[#4ADE80]" />
                    Public Room
                  </>
                )}
              </span>
              {state.settings.roomName && (
                <>
                  <span className="text-slate-600">·</span>
                  <span className="font-semibold text-slate-200">{state.settings.roomName}</span>
                </>
              )}
              <span className="text-slate-600">·</span>
              <span className="font-semibold text-[#FDE047]">{modeMeta.name}</span>
            </div>

            <div className="flex flex-wrap items-baseline gap-3">
              <span className="font-mono-tabular text-3xl sm:text-4xl font-bold tracking-[0.18em] text-white">
                {state.roomCode}
              </span>
              <span className="text-xs text-slate-400 font-mono-tabular">
                {state.players.length}/{maxPlayers} players · {state.spectators.length}/{maxSpectators} spectators
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => copyText(state.roomCode, 'code')}
              className="min-h-[42px] px-3.5 rounded-xl border border-white/12 bg-white/5 hover:bg-white/10 text-xs font-semibold text-white inline-flex items-center gap-2 transition whitespace-nowrap"
            >
              {copiedType === 'code' ? <Check className="w-4 h-4 text-[#4ADE80]" /> : <Copy className="w-4 h-4" />}
              {copiedType === 'code' ? 'Copied Code' : 'Copy Code'}
            </button>
            <button
              type="button"
              onClick={handleShareInvite}
              className="min-h-[42px] px-3.5 rounded-xl bg-[#0956BF] hover:bg-[#0B66E0] text-xs font-semibold text-white inline-flex items-center gap-2 transition whitespace-nowrap"
            >
              {copiedType === 'link' ? <Check className="w-4 h-4" /> : <Link2 className="w-4 h-4" />}
              {copiedType === 'link' ? 'Link Copied' : 'Share Link'}
            </button>
            <button
              type="button"
              onClick={onQuitRoom}
              className="min-h-[42px] px-3.5 rounded-xl border border-rose-500/30 bg-rose-500/10 hover:bg-rose-500/20 text-xs font-semibold text-rose-200 inline-flex items-center gap-1.5 transition whitespace-nowrap"
            >
              <LogOut className="w-4 h-4" />
              Quit
            </button>
          </div>
        </div>

        {/* Spectator Isolation Notice */}
        {isSpectator && (
          <div className="rounded-2xl border border-white/12 bg-[#111924] px-4 py-3 flex items-center gap-3 text-xs text-slate-300">
            <Eye className="w-4 h-4 text-sky-300 shrink-0" />
            <span>
              <strong className="text-white">Spectator Mode:</strong> You will watch the live match and hear game sound
              effects. Room chat, emoji reactions, and voice calls are restricted to seated players.
            </span>
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Seated Players & Spectators */}
          <section className="lg:col-span-6 rounded-2xl border border-white/10 bg-[#141C25] p-5 space-y-4">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <Users className="w-4 h-4 text-slate-400" />
                <h2 className="text-base font-semibold text-white">
                  Seated Players ({state.players.length}/{maxPlayers})
                </h2>
              </div>
              {isHost && state.players.length < maxPlayers && (
                <button
                  type="button"
                  onClick={onAddBot}
                  className="min-h-[38px] px-3 rounded-xl border border-white/12 bg-white/5 hover:bg-white/10 text-xs font-semibold text-slate-200 inline-flex items-center gap-1.5 transition"
                >
                  <Bot className="w-3.5 h-3.5" />
                  Add Bot
                </button>
              )}
            </div>

            <div className="divide-y divide-white/8">
              {state.players.map((p) => (
                <div key={p.id} className="py-3 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <div
                      style={{ backgroundColor: p.avatarColor }}
                      className="w-9 h-9 rounded-full flex items-center justify-center text-xs font-bold text-white shrink-0"
                    >
                      {p.name.slice(0, 2).toUpperCase()}
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-semibold text-white truncate">
                          {p.id === state.myId ? 'Me' : p.name}
                        </span>
                        {p.isHost && <Crown className="w-3.5 h-3.5 text-[#ECD407] shrink-0" />}
                      </div>
                      <p className="text-xs text-slate-400">
                        {p.isBot ? 'Automated seat' : 'Player'}
                        {!p.connected ? ' · Reconnecting...' : ''}
                        {!isSpectator && p.inVoice ? ' · In voice call' : ''}
                      </p>
                    </div>
                  </div>

                  {p.id === state.myId && !isSpectator && (
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={onOpenVoice}
                        className={`min-h-[36px] px-2.5 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 transition whitespace-nowrap ${
                          inVoice
                            ? voiceMuted
                              ? 'bg-rose-600/25 text-rose-200 border border-rose-500/40'
                              : 'bg-[#379711]/25 text-[#4ADE80] border border-[#379711]/55'
                            : 'border border-white/12 bg-white/6 hover:bg-white/12 text-slate-100'
                        }`}
                        aria-label="Open voice call"
                      >
                        {inVoice && voiceMuted ? <MicOff className="w-3.5 h-3.5" /> : <Mic className="w-3.5 h-3.5" />}
                        <span>
                          {inVoice ? (voiceMuted ? 'Muted' : 'Live') : 'Call'} ({voiceCount}/{maxPlayers})
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={onOpenChat}
                        className="relative min-h-[36px] min-w-[36px] px-2.5 rounded-xl border border-white/12 bg-white/6 hover:bg-white/12 text-slate-100 text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition"
                        aria-label="Open room chat"
                      >
                        <MessageSquare className="w-3.5 h-3.5" />
                        <span className="hidden sm:inline">Chat</span>
                        {unreadChat > 0 && (
                          <span className="absolute -top-1.5 -right-1.5 min-w-[18px] h-[18px] px-1 rounded-full bg-[#EF4444] ring-2 ring-[#141C25] text-[10px] font-mono-tabular font-bold text-white flex items-center justify-center shadow">
                            {unreadChat > 99 ? '99+' : unreadChat}
                          </span>
                        )}
                      </button>
                    </div>
                  )}

                  {isHost && p.id !== state.myId && (
                    <button
                      type="button"
                      onClick={() => (p.isBot ? onRemoveBot(p.id) : onKickPlayer(p.id))}
                      className="min-h-[36px] px-3 rounded-lg text-xs font-medium text-rose-300 hover:bg-rose-500/15 inline-flex items-center gap-1.5 transition"
                    >
                      <UserMinus className="w-3.5 h-3.5" />
                      {p.isBot ? 'Remove' : 'Kick'}
                    </button>
                  )}
                </div>
              ))}
            </div>

            {state.players.length < 2 && (
              <p className="text-xs text-slate-400 pt-1">
                Share the room code so friends can join, or add a bot to begin immediately.
              </p>
            )}

            {/* Spectators Section */}
            <div className="pt-3 border-t border-white/8 space-y-2">
              <div className="flex items-center justify-between text-xs text-slate-400">
                <span className="inline-flex items-center gap-1.5 font-medium text-slate-300">
                  <Eye className="w-3.5 h-3.5" />
                  Spectators ({state.spectators.length}/{maxSpectators})
                </span>
                <span>{maxSpectators === 0 ? 'Disabled' : 'View & game audio only'}</span>
              </div>
              {state.spectators.length > 0 && (
                <div className="flex flex-wrap gap-2">
                  {state.spectators.map((spec) => (
                    <span
                      key={spec.id}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/5 px-2.5 py-1 text-xs text-slate-200"
                    >
                      <span
                        className="w-2 h-2 rounded-full"
                        style={{ backgroundColor: spec.avatarColor }}
                      />
                      {spec.id === state.myId ? 'Me' : spec.name}
                    </span>
                  ))}
                </div>
              )}
            </div>
          </section>

          {/* Match Rules, Mode Selection & Start */}
          <section className="lg:col-span-6 rounded-2xl border border-white/10 bg-[#141C25] p-5 space-y-5">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <Sliders className="w-4 h-4 text-slate-400" />
                <h2 className="text-base font-semibold text-white">Room Settings</h2>
              </div>
              <button
                type="button"
                onClick={onOpenRules}
                className="min-h-[36px] px-3 rounded-xl bg-white text-slate-950 hover:bg-slate-200 text-xs font-semibold inline-flex items-center gap-1.5 transition shrink-0"
              >
                <HelpCircle className="w-3.5 h-3.5" />
                Game Rules
              </button>
            </div>

            {/* Game Mode Picker: Classic UNO / UNO No Mercy / UNO Flip! */}
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-slate-400">UNO Game Mode</span>
                <span className="font-semibold text-white">{modeMeta.name}</span>
              </div>
              <div className="grid grid-cols-3 gap-2">
                {GAME_MODES.map((m) => {
                  const active = gameMode === m.id;
                  const info = GAME_MODE_LABELS[m.id];
                  return (
                    <button
                      key={m.id}
                      type="button"
                      disabled={!isHost}
                      onClick={() => emitSettings({ gameMode: m.id })}
                      className={`min-h-[54px] px-2.5 py-2 rounded-xl border text-left transition flex flex-col justify-center gap-0.5 ${
                        active
                          ? m.accent
                          : 'border-white/10 bg-white/[0.03] text-slate-300 hover:bg-white/[0.06]'
                      } disabled:cursor-default`}
                    >
                      <span className="inline-flex items-center gap-1.5 text-xs font-bold">
                        {m.icon === 'classic' && <Sparkles className="w-3.5 h-3.5 text-sky-300 shrink-0" />}
                        {m.icon === 'no_mercy' && <Flame className="w-3.5 h-3.5 text-rose-400 shrink-0" />}
                        {m.icon === 'flip' && <RefreshCw className="w-3.5 h-3.5 text-fuchsia-300 shrink-0" />}
                        {info.short}
                      </span>
                      <span className="text-[10px] text-slate-400 leading-tight">
                        {m.id === 'classic' ? '108 cards' : m.id === 'no_mercy' ? '168 · +10 & KO' : 'Light & Dark'}
                      </span>
                    </button>
                  );
                })}
              </div>
              <p className="text-[11px] text-slate-400 leading-snug">{modeMeta.tagline}</p>
            </div>

            {/* Max Players & Max Spectators */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-slate-400">Max Players</span>
                  <span className="font-mono-tabular font-semibold text-white">{maxPlayers}</span>
                </div>
                <div className="grid grid-cols-5 gap-1 p-1 bg-white/5 rounded-xl">
                  {PLAYER_COUNT_OPTIONS.map((count) => {
                    const active = maxPlayers === count;
                    const tooSmall = count < state.players.length;
                    return (
                      <button
                        key={count}
                        type="button"
                        disabled={!isHost || tooSmall}
                        onClick={() => emitSettings({ maxPlayers: count })}
                        className={`min-h-[34px] rounded-lg text-xs font-mono-tabular font-bold transition ${
                          active ? 'bg-white text-slate-950' : 'text-slate-300 hover:text-white hover:bg-white/6'
                        } disabled:opacity-35 disabled:cursor-default`}
                      >
                        {count}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-slate-400">Max Spectators</span>
                  <span className="font-mono-tabular font-semibold text-white">
                    {maxSpectators === 0 ? 'None' : maxSpectators}
                  </span>
                </div>
                <div className="grid grid-cols-4 gap-1 p-1 bg-white/5 rounded-xl">
                  {SPECTATOR_COUNT_OPTIONS.map((count) => {
                    const active = maxSpectators === count;
                    const tooSmall = count < state.spectators.length;
                    return (
                      <button
                        key={count}
                        type="button"
                        disabled={!isHost || tooSmall}
                        onClick={() => emitSettings({ maxSpectators: count })}
                        className={`min-h-[34px] rounded-lg text-xs font-mono-tabular font-bold transition ${
                          active ? 'bg-white text-slate-950' : 'text-slate-300 hover:text-white hover:bg-white/6'
                        } disabled:opacity-35 disabled:cursor-default`}
                      >
                        {count}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Score Mode */}
            <div className="space-y-1.5">
              <p className="text-xs font-medium text-slate-400">Scoring Format</p>
              <div className="grid grid-cols-2 gap-1.5 p-1 bg-white/5 rounded-xl">
                <button
                  type="button"
                  disabled={!isHost}
                  onClick={() => emitSettings({ scoreMode: 'single' })}
                  className={`min-h-[38px] rounded-lg text-xs font-semibold transition ${
                    state.settings.scoreMode === 'single'
                      ? 'bg-white text-slate-950'
                      : 'text-slate-300 hover:text-white'
                  } disabled:cursor-default`}
                >
                  Single Round
                </button>
                <button
                  type="button"
                  disabled={!isHost}
                  onClick={() => emitSettings({ scoreMode: '500' })}
                  className={`min-h-[38px] rounded-lg text-xs font-semibold transition ${
                    state.settings.scoreMode === '500'
                      ? 'bg-white text-slate-950'
                      : 'text-slate-300 hover:text-white'
                  } disabled:cursor-default`}
                >
                  {gameMode === 'no_mercy' ? 'Official 1000 Pts' : 'Official 500 Pts'}
                </button>
              </div>
            </div>

            {/* Optional House Rules */}
            <div className="space-y-2">
              <p className="text-xs font-medium text-slate-400">
                {gameMode === 'no_mercy'
                  ? 'House Rules (Stacking, 7-0 Swap & Draw-Until-Playable built into No Mercy)'
                  : 'Optional House Rules'}
              </p>
              {HOUSE_RULE_ITEMS.map((item) => {
                const lockedOn = gameMode === 'no_mercy' && Boolean(item.forcedInNoMercy);
                const enabled = lockedOn || state.settings.houseRules[item.key];
                return (
                  <button
                    key={item.key}
                    type="button"
                    disabled={!isHost || lockedOn}
                    onClick={() =>
                      emitSettings({
                        houseRules: {
                          ...state.settings.houseRules,
                          [item.key]: !state.settings.houseRules[item.key],
                        },
                      })
                    }
                    className={`w-full text-left rounded-xl p-2.5 border transition flex items-center justify-between gap-3 ${
                      enabled
                        ? 'border-[#379711]/50 bg-[#379711]/12'
                        : 'border-white/8 bg-white/[0.02] hover:bg-white/[0.04]'
                    } disabled:cursor-default`}
                  >
                    <div>
                      <p className="text-xs font-semibold text-white">
                        {item.label}
                        {lockedOn ? ' (Active in No Mercy)' : ''}
                      </p>
                      <p className="text-[11px] text-slate-400 mt-0.5 leading-snug">{item.desc}</p>
                    </div>
                    <span
                      className={`w-9 h-5 rounded-full p-0.5 transition-colors shrink-0 flex items-center ${
                        enabled ? 'bg-[#379711] justify-end' : 'bg-white/15 justify-start'
                      }`}
                    >
                      <span className="w-4 h-4 rounded-full bg-white shadow" />
                    </span>
                  </button>
                );
              })}
            </div>

            {/* Start Match CTA */}
            {isHost ? (
              <button
                type="button"
                disabled={state.players.length < 2}
                onClick={onStartGame}
                className="w-full min-h-[48px] rounded-xl bg-[#D72600] hover:bg-[#B91F00] disabled:opacity-45 text-white font-semibold text-sm inline-flex items-center justify-center gap-2 shadow-lg transition active:scale-[0.98]"
              >
                <Play className="w-4 h-4 fill-current" />
                Start {modeMeta.name}
              </button>
            ) : (
              <div className="rounded-xl bg-white/5 border border-white/8 p-3 text-center text-xs text-slate-300">
                {isSpectator
                  ? `Waiting for host to start ${modeMeta.name}...`
                  : `Waiting for host to start ${modeMeta.name}...`}
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
};
