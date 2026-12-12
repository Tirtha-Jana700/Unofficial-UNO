import { useCallback, useEffect, useRef, useState } from 'react';

interface PeerAudioState {
  pc: RTCPeerConnection;
  audioEl: HTMLAudioElement;
  analyser: AnalyserNode | null;
  source: MediaStreamAudioSourceNode | null;
  volume: number;
  localMuted: boolean;
  pendingIceCandidates: RTCIceCandidateInit[];
}

interface UseVoiceChatOptions {
  myId: string | null;
  sendWs: (event: string, payload?: Record<string, unknown>) => void;
  hostMuted: boolean;
}

const DEFAULT_ICE_SERVERS: RTCIceServer[] = [
  {
    urls: [
      'stun:stun.l.google.com:19302',
      'stun:stun1.l.google.com:19302',
      'stun:stun2.l.google.com:19302',
    ],
  },
];

export function useVoiceChat({ myId, sendWs, hostMuted }: UseVoiceChatOptions) {
  const [inVoice, setInVoice] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [pttEnabled, setPttEnabled] = useState(false);
  const [pttHolding, setPttHolding] = useState(false);
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const [speakingMap, setSpeakingMap] = useState<Record<string, boolean>>({});
  const [peerControls, setPeerControls] = useState<Record<string, { volume: number; localMuted: boolean }>>({});

  const inVoiceRef = useRef(false);
  const localStreamRef = useRef<MediaStream | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const localAnalyserRef = useRef<AnalyserNode | null>(null);
  const peersRef = useRef<Map<string, PeerAudioState>>(new Map());
  const earlyIceRef = useRef<Map<string, RTCIceCandidateInit[]>>(new Map());
  const iceServersRef = useRef<RTCIceServer[]>(DEFAULT_ICE_SERVERS);
  const rafRef = useRef<number | null>(null);

  const ensureAudioContext = useCallback(() => {
    if (!audioCtxRef.current) {
      const Ctx =
        window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (Ctx) audioCtxRef.current = new Ctx();
    }
    if (audioCtxRef.current && audioCtxRef.current.state === 'suspended') {
      audioCtxRef.current.resume().catch(() => {});
    }
    return audioCtxRef.current;
  }, []);

  const unlockRemoteAudioPlayback = useCallback(() => {
    ensureAudioContext();
    peersRef.current.forEach((peer) => {
      if (peer.audioEl.paused && peer.audioEl.srcObject) {
        peer.audioEl.play().catch(() => {});
      }
    });
  }, [ensureAudioContext]);

  const syncLocalTrackEnabled = useCallback(
    (muted: boolean, ptt: boolean, holding: boolean, forcedHostMute: boolean) => {
      const stream = localStreamRef.current;
      if (!stream) return;
      const shouldEnable = !forcedHostMute && (ptt ? holding : !muted);
      for (const track of stream.getAudioTracks()) {
        track.enabled = shouldEnable;
      }
      sendWs('voice_mute_state', { muted: !shouldEnable });
    },
    [sendWs]
  );

  useEffect(() => {
    if (inVoice) {
      syncLocalTrackEnabled(isMuted, pttEnabled, pttHolding, hostMuted);
    }
  }, [inVoice, isMuted, pttEnabled, pttHolding, hostMuted, syncLocalTrackEnabled]);

  const closePeer = useCallback((peerId: string) => {
    const peer = peersRef.current.get(peerId);
    if (!peer) return;
    try {
      peer.pc.onicecandidate = null;
      peer.pc.ontrack = null;
      peer.pc.oniceconnectionstatechange = null;
      peer.pc.close();
      peer.audioEl.pause();
      peer.audioEl.srcObject = null;
      peer.audioEl.remove();
      peer.source?.disconnect();
    } catch {
      // Ignore cleanup errors
    }
    peersRef.current.delete(peerId);
    earlyIceRef.current.delete(peerId);
    setPeerControls((prev) => {
      const next = { ...prev };
      delete next[peerId];
      return next;
    });
    setSpeakingMap((prev) => {
      if (!prev[peerId]) return prev;
      const next = { ...prev };
      delete next[peerId];
      return next;
    });
  }, []);

  const flushPendingIceCandidates = useCallback(async (peer: PeerAudioState) => {
    if (!peer.pc.remoteDescription || peer.pendingIceCandidates.length === 0) return;
    const queued = peer.pendingIceCandidates.splice(0, peer.pendingIceCandidates.length);
    for (const candidateInit of queued) {
      try {
        await peer.pc.addIceCandidate(new RTCIceCandidate(candidateInit));
      } catch {
        // Ignore stale candidate
      }
    }
  }, []);

  const createPeerConnection = useCallback(
    (peerId: string, initiateOffer: boolean) => {
      if (peersRef.current.has(peerId)) {
        closePeer(peerId);
      }

      const pc = new RTCPeerConnection({ iceServers: iceServersRef.current });
      const audioEl = document.createElement('audio');
      audioEl.autoplay = true;
      audioEl.muted = false;
      audioEl.setAttribute('playsinline', 'true');
      (audioEl as HTMLAudioElement & { playsInline?: boolean }).playsInline = true;
      audioEl.style.display = 'none';
      audioEl.volume = 1;
      document.body.appendChild(audioEl);

      const preQueuedIce = earlyIceRef.current.get(peerId) ?? [];
      earlyIceRef.current.delete(peerId);

      const peerState: PeerAudioState = {
        pc,
        audioEl,
        analyser: null,
        source: null,
        volume: 1,
        localMuted: false,
        pendingIceCandidates: [...preQueuedIce],
      };
      peersRef.current.set(peerId, peerState);
      setPeerControls((prev) => ({
        ...prev,
        [peerId]: { volume: 1, localMuted: false },
      }));

      if (localStreamRef.current) {
        for (const track of localStreamRef.current.getTracks()) {
          pc.addTrack(track, localStreamRef.current);
        }
      }

      pc.onicecandidate = (e) => {
        if (e.candidate) {
          sendWs('voice_signal', { to: peerId, type: 'ice', data: e.candidate.toJSON() });
        }
      };

      pc.ontrack = (e) => {
        const remoteStream = e.streams[0] ?? new MediaStream([e.track]);
        audioEl.srcObject = remoteStream;
        audioEl.play().catch(() => {});

        const ctx = ensureAudioContext();
        if (ctx) {
          try {
            peerState.source?.disconnect();
            const source = ctx.createMediaStreamSource(remoteStream);
            const analyser = ctx.createAnalyser();
            analyser.fftSize = 256;
            source.connect(analyser);
            peerState.source = source;
            peerState.analyser = analyser;
          } catch {
            // Speaking detection optional if browser blocks AudioContext
          }
        }
      };

      pc.oniceconnectionstatechange = () => {
        if (pc.iceConnectionState === 'failed' || pc.iceConnectionState === 'disconnected') {
          try {
            pc.restartIce();
          } catch {
            // Fallback handled by reconnect
          }
        }
      };

      if (initiateOffer) {
        pc.createOffer()
          .then((offer) => pc.setLocalDescription(offer).then(() => offer))
          .then((offer) => {
            sendWs('voice_signal', { to: peerId, type: 'offer', data: offer });
          })
          .catch(() => {});
      }

      return peerState;
    },
    [closePeer, ensureAudioContext, sendWs]
  );

  // Speaking level polling via Web Audio API AnalyserNode
  useEffect(() => {
    if (!inVoice) {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      setSpeakingMap({});
      return;
    }

    const buf = new Uint8Array(128);
    let lastTick = 0;

    const tick = (ts: number) => {
      if (ts - lastTick > 110) {
        lastTick = ts;
        const nextSpeaking: Record<string, boolean> = {};

        if (myId && localAnalyserRef.current && localStreamRef.current?.getAudioTracks()[0]?.enabled) {
          localAnalyserRef.current.getByteTimeDomainData(buf);
          let peak = 0;
          for (let i = 0; i < buf.length; i++) {
            const diff = Math.abs(buf[i] - 128);
            if (diff > peak) peak = diff;
          }
          nextSpeaking[myId] = peak > 10;
        }

        peersRef.current.forEach((peer, peerId) => {
          if (peer.analyser && !peer.localMuted) {
            peer.analyser.getByteTimeDomainData(buf);
            let peak = 0;
            for (let i = 0; i < buf.length; i++) {
              const diff = Math.abs(buf[i] - 128);
              if (diff > peak) peak = diff;
            }
            nextSpeaking[peerId] = peak > 9;
          }
        });

        setSpeakingMap((prev) => {
          const prevKeys = Object.keys(prev);
          const nextKeys = Object.keys(nextSpeaking);
          if (prevKeys.length === nextKeys.length && nextKeys.every((k) => prev[k] === nextSpeaking[k])) {
            return prev;
          }
          return nextSpeaking;
        });
      }
      rafRef.current = requestAnimationFrame(tick);
    };

    rafRef.current = requestAnimationFrame(tick);
    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
    };
  }, [inVoice, myId]);

  const joinVoice = useCallback(async () => {
    setVoiceError(null);
    try {
      const res = await fetch('/api/turn-config');
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data.iceServers) && data.iceServers.length > 0) {
          iceServersRef.current = data.iceServers;
        }
      }
    } catch {
      iceServersRef.current = DEFAULT_ICE_SERVERS;
    }

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setVoiceError('Microphone API is unavailable in this browser. Open the site over HTTPS to use voice chat.');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
        video: false,
      });
      localStreamRef.current = stream;

      const ctx = ensureAudioContext();
      if (ctx) {
        try {
          const source = ctx.createMediaStreamSource(stream);
          const analyser = ctx.createAnalyser();
          analyser.fftSize = 256;
          source.connect(analyser);
          localAnalyserRef.current = analyser;
        } catch {
          // Optional level meter
        }
      }

      inVoiceRef.current = true;
      setInVoice(true);
      setIsMuted(false);
      sendWs('voice_join');
    } catch (err) {
      const domErr = err as { name?: string };
      if (domErr?.name === 'NotAllowedError' || domErr?.name === 'PermissionDeniedError') {
        setVoiceError('Microphone permission denied. Allow microphone access in your browser settings to join voice.');
      } else if (domErr?.name === 'NotFoundError') {
        setVoiceError('No microphone detected on this device.');
      } else {
        setVoiceError('Could not access microphone. Check audio device permissions and retry.');
      }
    }
  }, [ensureAudioContext, sendWs]);

  const leaveVoice = useCallback(() => {
    inVoiceRef.current = false;
    sendWs('voice_leave');
    Array.from(peersRef.current.keys()).forEach((id) => closePeer(id));
    earlyIceRef.current.clear();
    if (localStreamRef.current) {
      localStreamRef.current.getTracks().forEach((t) => t.stop());
      localStreamRef.current = null;
    }
    localAnalyserRef.current = null;
    setInVoice(false);
    setPttHolding(false);
    setSpeakingMap({});
  }, [closePeer, sendWs]);

  // Handle incoming signaling messages from WebSocket
  const handleVoiceEvent = useCallback(
    async (event: string, payload: Record<string, unknown>) => {
      if (event === 'voice_joined') {
        if (!inVoiceRef.current) return;
        const peers = Array.isArray(payload.peers) ? (payload.peers as string[]) : [];
        for (const peerId of peers) {
          if (peerId && peerId !== myId) {
            createPeerConnection(peerId, true);
          }
        }
      } else if (event === 'voice_peer_left') {
        const peerId = String(payload.playerId ?? '');
        if (peerId) closePeer(peerId);
      } else if (event === 'voice_signal') {
        const from = String(payload.from ?? '');
        const type = payload.type;
        if (!from || !inVoiceRef.current) return;

        if (type === 'offer') {
          const peer = createPeerConnection(from, false);
          try {
            await peer.pc.setRemoteDescription(new RTCSessionDescription(payload.data as RTCSessionDescriptionInit));
            await flushPendingIceCandidates(peer);
            const answer = await peer.pc.createAnswer();
            await peer.pc.setLocalDescription(answer);
            sendWs('voice_signal', { to: from, type: 'answer', data: answer });
          } catch {
            // Ignore negotiation race
          }
        } else if (type === 'answer') {
          const peer = peersRef.current.get(from);
          if (peer) {
            try {
              await peer.pc.setRemoteDescription(new RTCSessionDescription(payload.data as RTCSessionDescriptionInit));
              await flushPendingIceCandidates(peer);
            } catch {
              // Ignore negotiation race
            }
          }
        } else if (type === 'ice') {
          const peer = peersRef.current.get(from);
          const candidateData = payload.data as RTCIceCandidateInit | undefined;
          if (candidateData) {
            if (!peer) {
              const queue = earlyIceRef.current.get(from) ?? [];
              queue.push(candidateData);
              earlyIceRef.current.set(from, queue);
            } else if (!peer.pc.remoteDescription) {
              peer.pendingIceCandidates.push(candidateData);
            } else {
              try {
                await peer.pc.addIceCandidate(new RTCIceCandidate(candidateData));
              } catch {
                // Ignore stale ICE candidate
              }
            }
          }
        }
      } else if (event === 'voice_host_muted') {
        if (payload.muted) {
          setIsMuted(true);
        }
      }
    },
    [closePeer, createPeerConnection, flushPendingIceCandidates, myId, sendWs]
  );

  const setPeerVolume = useCallback(
    (peerId: string, volume: number) => {
      unlockRemoteAudioPlayback();
      const clamped = Math.max(0, Math.min(1, volume));
      const peer = peersRef.current.get(peerId);
      if (peer) {
        peer.volume = clamped;
        peer.audioEl.volume = peer.localMuted ? 0 : clamped;
      }
      setPeerControls((prev) => ({
        ...prev,
        [peerId]: { volume: clamped, localMuted: prev[peerId]?.localMuted ?? false },
      }));
    },
    [unlockRemoteAudioPlayback]
  );

  const togglePeerLocalMute = useCallback(
    (peerId: string) => {
      unlockRemoteAudioPlayback();
      const peer = peersRef.current.get(peerId);
      let nextMuted = false;
      if (peer) {
        peer.localMuted = !peer.localMuted;
        peer.audioEl.volume = peer.localMuted ? 0 : peer.volume;
        nextMuted = peer.localMuted;
      }
      setPeerControls((prev) => ({
        ...prev,
        [peerId]: { volume: prev[peerId]?.volume ?? 1, localMuted: nextMuted },
      }));
    },
    [unlockRemoteAudioPlayback]
  );

  // Spacebar Push-to-Talk shortcut when PTT enabled and not typing in an input
  useEffect(() => {
    if (!inVoice || !pttEnabled) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        e.code === 'Space' &&
        document.activeElement?.tagName !== 'INPUT' &&
        document.activeElement?.tagName !== 'TEXTAREA'
      ) {
        e.preventDefault();
        setPttHolding(true);
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space') {
        setPttHolding(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [inVoice, pttEnabled]);

  useEffect(() => {
    return () => {
      inVoiceRef.current = false;
      Array.from(peersRef.current.keys()).forEach((id) => closePeer(id));
      if (localStreamRef.current) {
        localStreamRef.current.getTracks().forEach((t) => t.stop());
      }
    };
  }, [closePeer]);

  return {
    inVoice,
    isMuted: hostMuted || isMuted,
    pttEnabled,
    pttHolding,
    voiceError,
    speakingMap,
    peerControls,
    joinVoice,
    leaveVoice,
    toggleMute: () => {
      unlockRemoteAudioPlayback();
      if (!hostMuted) setIsMuted((m) => !m);
    },
    setPttEnabled,
    setPttHolding: (holding: boolean) => {
      if (holding) unlockRemoteAudioPlayback();
      setPttHolding(holding);
    },
    setPeerVolume,
    togglePeerLocalMute,
    clearVoiceError: () => setVoiceError(null),
    handleVoiceEvent,
  };
}
