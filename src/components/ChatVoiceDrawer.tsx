import {
  AlertCircle,
  LogOut,
  MessageSquare,
  Mic,
  MicOff,
  PhoneOff,
  Radio,
  ScrollText,
  Send,
  ShieldAlert,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import React, { useEffect, useRef, useState } from 'react';
import type { ChatMessage, GameLogEntry, PlayerPublic } from '../shared/types';
import { getActiveColorHex } from './UnoCard';

const REACTION_EMOJIS = ['🔥', '😂', '😱', '👏', '💀', '❤️', '😤', '🎉'];

interface ChatVoiceDrawerProps {
  open: boolean;
  initialTab: 'chat' | 'voice' | 'log';
  onTabChange?: (tab: 'chat' | 'voice' | 'log') => void;
  onQuitRoom?: () => void;
  onClose: () => void;
  myId: string;
  isHost: boolean;
  maxPlayers: number;
  players: PlayerPublic[];
  chat: ChatMessage[];
  gameLog: GameLogEntry[];
  onSendChat: (text: string) => void;
  onSendReaction: (emoji: string) => void;
  voice: {
    inVoice: boolean;
    isMuted: boolean;
    pttEnabled: boolean;
    pttHolding: boolean;
    voiceError: string | null;
    speakingMap: Record<string, boolean>;
    peerControls: Record<string, { volume: number; localMuted: boolean }>;
    joinVoice: () => void;
    leaveVoice: () => void;
    toggleMute: () => void;
    setPttEnabled: (v: boolean) => void;
    setPttHolding: (v: boolean) => void;
    setPeerVolume: (peerId: string, vol: number) => void;
    togglePeerLocalMute: (peerId: string) => void;
    clearVoiceError: () => void;
  };
  onHostMutePeer: (targetId: string, muted: boolean) => void;
}

export const ChatVoiceDrawer: React.FC<ChatVoiceDrawerProps> = ({
  open,
  initialTab,
  onTabChange,
  onQuitRoom,
  onClose,
  myId,
  isHost,
  maxPlayers,
  players,
  chat,
  gameLog,
  onSendChat,
  onSendReaction,
  voice,
  onHostMutePeer,
}) => {
  const [tab, setTab] = useState<'chat' | 'voice' | 'log'>(initialTab);
  const [draft, setDraft] = useState('');
  const chatEndRef = useRef<HTMLDivElement | null>(null);

  const selectTab = (nextTab: 'chat' | 'voice' | 'log') => {
    setTab(nextTab);
    onTabChange?.(nextTab);
  };

  useEffect(() => {
    setTab(initialTab);
  }, [initialTab, open]);

  useEffect(() => {
    if (open && tab === 'chat') {
      chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [chat.length, open, tab]);

  if (!open) return null;

  const seatedMembers = players.filter((p) => !p.isSpectator && !p.hasLeft && !p.isBot);
  const voiceMembers = seatedMembers.filter((m) => m.inVoice);
  const me = seatedMembers.find((m) => m.id === myId);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const text = draft.trim();
    if (!text) return;
    onSendChat(text);
    setDraft('');
  };

  const formatTime = (ts: number) => {
    const d = new Date(ts);
    return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  };

  return (
    <div className="fixed inset-0 z-40 flex justify-end bg-black/55 backdrop-blur-[2px]" onClick={onClose}>
      <aside
        className="w-full sm:w-[390px] h-full bg-[#131A23] border-l border-white/10 flex flex-col shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header & Tabs */}
        <div className="flex items-center justify-between px-4 py-3 border-b border-white/10">
          <div className="flex items-center gap-1 bg-white/5 p-1 rounded-xl">
            <button
              type="button"
              onClick={() => selectTab('chat')}
              className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg transition whitespace-nowrap ${
                tab === 'chat' ? 'bg-white text-slate-950' : 'text-slate-300 hover:text-white'
              }`}
            >
              <MessageSquare className="w-3.5 h-3.5" />
              Chat
            </button>
            <button
              type="button"
              onClick={() => selectTab('voice')}
              className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg transition whitespace-nowrap ${
                tab === 'voice' ? 'bg-white text-slate-950' : 'text-slate-300 hover:text-white'
              }`}
            >
              <Mic className="w-3.5 h-3.5" />
              Voice ({voiceMembers.length}/{maxPlayers})
            </button>
            <button
              type="button"
              onClick={() => selectTab('log')}
              className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg transition whitespace-nowrap ${
                tab === 'log' ? 'bg-white text-slate-950' : 'text-slate-300 hover:text-white'
              }`}
            >
              <ScrollText className="w-3.5 h-3.5" />
              Log
            </button>
          </div>
          <div className="flex items-center gap-1">
            {onQuitRoom && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onQuitRoom();
                }}
                className="min-h-[38px] px-2.5 rounded-xl text-rose-300 hover:text-white hover:bg-rose-500/20 text-xs font-semibold inline-flex items-center gap-1 transition"
                title="Quit or Play Again"
              >
                <LogOut className="w-3.5 h-3.5" />
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-slate-400 hover:text-white hover:bg-white/10 transition"
              aria-label="Close panel"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* CHAT TAB */}
        {tab === 'chat' && (
          <div className="flex-1 flex flex-col min-h-0">
            {/* Quick Emoji Reactions */}
            <div className="px-4 py-2.5 border-b border-white/8 flex items-center justify-between gap-1">
              {REACTION_EMOJIS.map((emoji) => (
                <button
                  key={emoji}
                  type="button"
                  onClick={() => onSendReaction(emoji)}
                  className="w-9 h-9 rounded-lg hover:bg-white/10 active:scale-90 transition flex items-center justify-center text-lg"
                  title={`Send ${emoji} reaction`}
                >
                  {emoji}
                </button>
              ))}
            </div>

            {/* Messages */}
            <div className="flex-1 overflow-y-auto thin-scroll p-4 space-y-3">
              {chat.length === 0 ? (
                <p className="text-center text-xs text-slate-500 mt-10">No messages yet. Say hello to the table.</p>
              ) : (
                chat.map((msg) =>
                  msg.type === 'system' ? (
                    <div key={msg.id} className="text-center text-xs text-slate-400 py-1">
                      <span>{msg.text}</span>
                      <span className="ml-1.5 text-slate-500 font-mono-tabular text-[10px]">
                        {formatTime(msg.timestamp)}
                      </span>
                    </div>
                  ) : (
                    <div key={msg.id} className="space-y-0.5">
                      <div className="flex items-baseline gap-2 text-xs">
                        <span className="font-semibold" style={{ color: msg.senderColor }}>
                          {msg.senderName}
                        </span>
                        <span className="text-[10px] text-slate-500 font-mono-tabular">
                          {formatTime(msg.timestamp)}
                        </span>
                      </div>
                      <p className="text-sm text-slate-200 break-words leading-snug">{msg.text}</p>
                    </div>
                  )
                )
              )}
              <div ref={chatEndRef} />
            </div>

            {/* Composer */}
            <form onSubmit={handleSubmit} className="p-3 border-t border-white/10 bg-[#0F151D]">
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={draft}
                  onChange={(e) => setDraft(e.target.value.slice(0, 300))}
                  placeholder="Type a message..."
                  maxLength={300}
                  className="flex-1 bg-white/5 border border-white/10 rounded-xl px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-white/30"
                />
                <button
                  type="submit"
                  disabled={!draft.trim()}
                  className="min-h-[44px] min-w-[44px] rounded-xl bg-[#0956BF] text-white flex items-center justify-center hover:bg-[#0B66E0] disabled:opacity-40 transition"
                  aria-label="Send message"
                >
                  <Send className="w-4 h-4" />
                </button>
              </div>
              <div className="mt-1.5 flex items-center justify-between text-[11px] text-slate-500 px-1">
                <span>Filtered &amp; escaped</span>
                <span className="font-mono-tabular">{draft.length}/300</span>
              </div>
            </form>
          </div>
        )}

        {/* VOICE TAB */}
        {tab === 'voice' && (
          <div className="flex-1 overflow-y-auto thin-scroll p-4 space-y-5">
            {voice.voiceError && (
              <div className="rounded-xl border border-rose-500/40 bg-rose-950/50 p-3.5 text-xs text-rose-200 flex items-start gap-2.5">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-400" />
                <div className="flex-1">
                  <p className="font-semibold text-rose-100">Microphone Error</p>
                  <p className="mt-0.5 leading-relaxed">{voice.voiceError}</p>
                </div>
                <button
                  type="button"
                  onClick={voice.clearVoiceError}
                  className="text-rose-300 hover:text-white"
                  aria-label="Dismiss voice error"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            )}

            {/* Join / Controls */}
            {!voice.inVoice ? (
              <div className="rounded-2xl border border-white/10 bg-[#18212C] p-5 text-center space-y-3">
                <div className="w-12 h-12 rounded-2xl bg-[#379711]/20 text-[#4ADE80] mx-auto flex items-center justify-center">
                  <Mic className="w-6 h-6" />
                </div>
                <h3 className="text-base font-semibold text-white">Live Voice Table</h3>
                <p className="text-xs text-slate-400 leading-relaxed">
                  Peer-to-peer WebRTC audio for all {maxPlayers} seated players in this room. Spectators are excluded
                  from chat and voice. Echo cancellation and noise suppression are enabled automatically.
                </p>
                <button
                  type="button"
                  onClick={voice.joinVoice}
                  className="w-full min-h-[46px] rounded-xl bg-[#379711] hover:bg-[#2F820E] text-white font-semibold text-sm transition active:scale-[0.98]"
                >
                  Join Voice Chat
                </button>
              </div>
            ) : (
              <div className="rounded-2xl border border-white/10 bg-[#18212C] p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-sm font-semibold text-white">Connected to Voice</p>
                    <p className="text-xs text-slate-400">
                      {me?.hostMuted
                        ? 'Muted by room host'
                        : voice.pttEnabled
                        ? 'Push-to-Talk active (hold button or Space)'
                        : voice.isMuted
                        ? 'Microphone muted'
                        : 'Microphone live'}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={voice.leaveVoice}
                    className="min-h-[40px] px-3 rounded-xl bg-rose-600/20 text-rose-300 hover:bg-rose-600/30 text-xs font-semibold inline-flex items-center gap-1.5 transition"
                  >
                    <PhoneOff className="w-3.5 h-3.5" />
                    Leave
                  </button>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    disabled={Boolean(me?.hostMuted) || voice.pttEnabled}
                    onClick={voice.toggleMute}
                    className={`min-h-[44px] rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-2 transition ${
                      voice.isMuted
                        ? 'bg-rose-600 text-white'
                        : 'bg-white/10 text-white hover:bg-white/15'
                    } disabled:opacity-45`}
                  >
                    {voice.isMuted ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
                    {voice.isMuted ? 'Unmute' : 'Mute'}
                  </button>

                  <button
                    type="button"
                    onClick={() => voice.setPttEnabled(!voice.pttEnabled)}
                    className={`min-h-[44px] rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-2 transition ${
                      voice.pttEnabled
                        ? 'bg-[#0956BF] text-white'
                        : 'bg-white/10 text-slate-200 hover:bg-white/15'
                    }`}
                  >
                    <Radio className="w-4 h-4" />
                    {voice.pttEnabled ? 'PTT On' : 'PTT Off'}
                  </button>
                </div>

                {voice.pttEnabled && (
                  <button
                    type="button"
                    disabled={Boolean(me?.hostMuted)}
                    onPointerDown={() => voice.setPttHolding(true)}
                    onPointerUp={() => voice.setPttHolding(false)}
                    onPointerLeave={() => voice.setPttHolding(false)}
                    onPointerCancel={() => voice.setPttHolding(false)}
                    className={`w-full min-h-[52px] rounded-xl font-semibold text-sm select-none transition ${
                      voice.pttHolding
                        ? 'bg-[#379711] text-white shadow-[0_0_24px_rgba(55,151,17,0.45)]'
                        : 'bg-white/8 text-slate-200 border border-white/15'
                    }`}
                  >
                    {voice.pttHolding ? 'Speaking — Release to Mute' : 'Hold to Talk'}
                  </button>
                )}
              </div>
            )}

            {/* Active Voice Participants */}
            <div>
              <h4 className="text-xs font-semibold text-slate-400 mb-3">
                In Voice Channel · {voiceMembers.length} of {maxPlayers}
              </h4>
              {voiceMembers.length === 0 ? (
                <p className="text-xs text-slate-500">Nobody is in voice yet.</p>
              ) : (
                <div className="space-y-3">
                  {voiceMembers.map((peer) => {
                    const isMe = peer.id === myId;
                    const speaking = Boolean(voice.speakingMap[peer.id]);
                    const ctrl = voice.peerControls[peer.id] ?? { volume: 1, localMuted: false };

                    return (
                      <div
                        key={peer.id}
                        className="rounded-xl border border-white/8 bg-[#18212C] p-3 space-y-2.5"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2.5 min-w-0">
                            <div
                              style={{ backgroundColor: peer.avatarColor }}
                              className={`w-9 h-9 rounded-full flex items-center justify-center text-xs font-bold text-white shrink-0 transition-shadow ${
                                speaking ? 'ring-2 ring-[#4ADE80] shadow-[0_0_14px_rgba(74,222,128,0.65)]' : ''
                              }`}
                            >
                              {peer.name.slice(0, 2).toUpperCase()}
                            </div>
                            <div className="min-w-0">
                              <p className="text-sm font-medium text-white truncate">
                                {isMe ? 'Me' : peer.name}
                              </p>
                              <p className="text-[11px] text-slate-400">
                                {peer.hostMuted
                                  ? 'Host muted'
                                  : peer.voiceMuted
                                  ? 'Muted'
                                  : speaking
                                  ? 'Speaking'
                                  : 'Listening'}
                              </p>
                            </div>
                          </div>

                          {!isMe && (
                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => voice.togglePeerLocalMute(peer.id)}
                                className={`min-h-[36px] min-w-[36px] rounded-lg flex items-center justify-center transition ${
                                  ctrl.localMuted
                                    ? 'bg-rose-500/20 text-rose-300'
                                    : 'bg-white/8 text-slate-300 hover:text-white'
                                }`}
                                title={ctrl.localMuted ? 'Unmute locally' : 'Mute locally'}
                              >
                                {ctrl.localMuted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
                              </button>

                              {isHost && (
                                <button
                                  type="button"
                                  onClick={() => onHostMutePeer(peer.id, !peer.hostMuted)}
                                  className={`min-h-[36px] px-2.5 rounded-lg text-[11px] font-semibold inline-flex items-center gap-1 transition ${
                                    peer.hostMuted
                                      ? 'bg-amber-500/25 text-amber-300'
                                      : 'bg-white/8 text-slate-300 hover:text-white'
                                  }`}
                                  title="Host mute for entire room"
                                >
                                  <ShieldAlert className="w-3.5 h-3.5" />
                                  {peer.hostMuted ? 'Unmute' : 'Host Mute'}
                                </button>
                              )}
                            </div>
                          )}
                        </div>

                        {!isMe && voice.inVoice && (
                          <div className="flex items-center gap-2.5">
                            <span className="text-[11px] text-slate-400 w-10 font-mono-tabular">
                              {Math.round((ctrl.localMuted ? 0 : ctrl.volume) * 100)}%
                            </span>
                            <input
                              type="range"
                              min={0}
                              max={1}
                              step={0.05}
                              value={ctrl.localMuted ? 0 : ctrl.volume}
                              onChange={(e) => voice.setPeerVolume(peer.id, parseFloat(e.target.value))}
                              className="flex-1 accent-[#379711]"
                              aria-label={`Volume for ${peer.name}`}
                            />
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}

        {/* GAME LOG TAB */}
        {tab === 'log' && (
          <div className="flex-1 overflow-y-auto thin-scroll p-4 space-y-2.5">
            {gameLog.length === 0 ? (
              <p className="text-center text-xs text-slate-500 mt-10">Game actions will appear here once play starts.</p>
            ) : (
              [...gameLog].reverse().map((entry) => (
                <div
                  key={entry.id}
                  className="flex items-start gap-2.5 py-2 border-b border-white/6 text-xs text-slate-300"
                >
                  <span
                    className="mt-1 w-2 h-2 rounded-full shrink-0"
                    style={{ backgroundColor: getActiveColorHex(entry.color ?? null) }}
                  />
                  <div className="flex-1 leading-relaxed">{entry.text}</div>
                  <span className="text-[10px] text-slate-500 font-mono-tabular shrink-0">
                    {formatTime(entry.timestamp)}
                  </span>
                </div>
              ))
            )}
          </div>
        )}
      </aside>
    </div>
  );
};
