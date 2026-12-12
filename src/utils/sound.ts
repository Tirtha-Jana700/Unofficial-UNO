// Studio-grade Web Audio SFX synthesizer + Cheerful Voice Callout Engine
// Works offline with zero latency across desktop and mobile browsers.

export type VoiceStyle = 'uno' | 'action' | 'win' | 'ko' | 'cheer';

class SoundEffects {
  private ctx: AudioContext | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private muted = false;
  private preferredVoice: SpeechSynthesisVoice | null = null;
  private voicesLoaded = false;

  constructor() {
    try {
      this.muted = localStorage.getItem('uno_sfx_muted') === '1';
    } catch {
      this.muted = false;
    }

    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      const loadVoices = () => this.pickCheerfulVoice();
      loadVoices();
      window.speechSynthesis.addEventListener?.('voiceschanged', loadVoices);
    }
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public setMuted(m: boolean): void {
    this.muted = m;
    if (m && typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // Ignore
      }
    }
    try {
      localStorage.setItem('uno_sfx_muted', m ? '1' : '0');
    } catch {
      // Ignore storage errors
    }
  }

  public unlock(): void {
    this.getCtx();
    if (!this.voicesLoaded) {
      this.pickCheerfulVoice();
    }
  }

  private pickCheerfulVoice(): void {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    try {
      const voices = window.speechSynthesis.getVoices();
      if (!voices || voices.length === 0) return;
      this.voicesLoaded = true;
      const enVoices = voices.filter((v) => v.lang.toLowerCase().startsWith('en'));
      const pool = enVoices.length > 0 ? enVoices : voices;

      // Prefer warm, clear, expressive English voices across Chrome/Android/iOS/macOS/Windows
      const preferredPatterns = [
        /google us english/i,
        /samantha/i,
        /aria/i,
        /jenny/i,
        /zira/i,
        /karen/i,
        /moira/i,
        /google uk english female/i,
        /en-us/i,
      ];
      for (const pat of preferredPatterns) {
        const match = pool.find((v) => pat.test(v.name) || pat.test(v.lang));
        if (match) {
          this.preferredVoice = match;
          return;
        }
      }
      this.preferredVoice = pool[0] ?? null;
    } catch {
      // Ignore
    }
  }

  public speakCheerful(text: string, style: VoiceStyle = 'cheer'): void {
    if (this.muted || typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    try {
      const synth = window.speechSynthesis;
      if (!this.voicesLoaded) this.pickCheerfulVoice();

      // Cancel stale queued chatter so UNO! and action callouts trigger right on beat
      synth.cancel();

      const utter = new SpeechSynthesisUtterance(text);
      if (this.preferredVoice) {
        utter.voice = this.preferredVoice;
      }
      utter.lang = this.preferredVoice?.lang || 'en-US';

      switch (style) {
        case 'uno':
          utter.pitch = 1.35;
          utter.rate = 1.12;
          utter.volume = 1.0;
          break;
        case 'win':
          utter.pitch = 1.28;
          utter.rate = 1.08;
          utter.volume = 1.0;
          break;
        case 'ko':
          utter.pitch = 0.92;
          utter.rate = 1.06;
          utter.volume = 1.0;
          break;
        case 'action':
          utter.pitch = 1.22;
          utter.rate = 1.18;
          utter.volume = 0.92;
          break;
        default:
          utter.pitch = 1.24;
          utter.rate = 1.1;
          utter.volume = 0.95;
          break;
      }

      synth.speak(utter);
    } catch {
      // Ignore unsupported speech synthesis environments
    }
  }

  private getCtx(): AudioContext | null {
    if (this.muted || typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private getNoiseBuffer(ctx: AudioContext): AudioBuffer {
    if (this.noiseBuffer && this.noiseBuffer.sampleRate === ctx.sampleRate) {
      return this.noiseBuffer;
    }
    const length = ctx.sampleRate * 1.2;
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    this.noiseBuffer = buffer;
    return buffer;
  }

  private tone(
    freq: number,
    duration: number,
    type: OscillatorType = 'triangle',
    volume = 0.14,
    delay = 0,
    endFreq?: number
  ): void {
    const ctx = this.getCtx();
    if (!ctx) return;
    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(20, freq), now);
    if (endFreq && endFreq > 0) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), now + duration);
    }
    gain.gain.setValueAtTime(0.0008, now);
    gain.gain.exponentialRampToValueAtTime(volume, now + Math.min(0.018, duration * 0.25));
    gain.gain.exponentialRampToValueAtTime(0.0008, now + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.03);
  }

  private noiseBurst(
    duration: number,
    volume: number,
    delay = 0,
    filterType: BiquadFilterType = 'bandpass',
    freqStart = 1800,
    freqEnd?: number,
    q = 1.4
  ): void {
    const ctx = this.getCtx();
    if (!ctx) return;
    const now = ctx.currentTime + delay;
    const src = ctx.createBufferSource();
    src.buffer = this.getNoiseBuffer(ctx);
    const filter = ctx.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.setValueAtTime(freqStart, now);
    if (freqEnd) {
      filter.frequency.exponentialRampToValueAtTime(Math.max(40, freqEnd), now + duration);
    }
    filter.Q.setValueAtTime(q, now);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0008, now);
    gain.gain.exponentialRampToValueAtTime(volume, now + Math.min(0.014, duration * 0.2));
    gain.gain.exponentialRampToValueAtTime(0.0008, now + duration);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    src.start(now);
    src.stop(now + duration + 0.03);
  }

  /** Crisp tabletop card snap + warm percussive slap */
  public playCard(): void {
    this.noiseBurst(0.055, 0.14, 0, 'bandpass', 2400, 1100, 1.8);
    this.tone(190, 0.055, 'sine', 0.16, 0, 95);
    this.tone(540, 0.07, 'triangle', 0.1, 0.012, 720);
    haptic(16);
  }

  /** Tactile paper slide swoosh, staggered for multi-card draws */
  public playDraw(count = 1): void {
    const hits = Math.min(Math.max(1, count), 7);
    for (let i = 0; i < hits; i++) {
      const d = i * 0.105;
      const pitchBoost = i * 32;
      this.noiseBurst(0.075, 0.12, d, 'highpass', 1500 + pitchBoost * 3, 2900 + pitchBoost * 4, 0.9);
      this.tone(300 + pitchBoost, 0.075, 'triangle', 0.085, d + 0.01, 440 + pitchBoost);
    }
    haptic(hits > 2 ? [16, 35, 16, 35, 22] : 14);
  }

  /** Energetic game-show fanfare + cheerful voice shouting "UNO!" */
  public playUno(): void {
    // Bright brassy major chord flourish
    this.tone(523.25, 0.13, 'triangle', 0.17, 0);
    this.tone(659.25, 0.13, 'triangle', 0.17, 0.06);
    this.tone(783.99, 0.15, 'triangle', 0.19, 0.12);
    this.tone(1046.5, 0.34, 'sine', 0.2, 0.18);
    this.tone(1046.5, 0.32, 'triangle', 0.12, 0.18);
    this.tone(1318.5, 0.28, 'sine', 0.09, 0.22);
    this.speakCheerful('UNO!', 'uno');
    haptic([35, 35, 70]);
  }

  /** Distinct joyful/punchy SFX for every UNO action card */
  public playAction(cardValue: string, speakCallout = true): void {
    switch (cardValue) {
      case 'skip':
      case 'skip_all': {
        this.tone(620, 0.08, 'triangle', 0.16, 0, 320);
        this.tone(420, 0.13, 'sawtooth', 0.09, 0.07, 240);
        this.noiseBurst(0.09, 0.1, 0.02, 'bandpass', 1800, 600, 1.5);
        if (speakCallout) {
          this.speakCheerful(cardValue === 'skip_all' ? 'Skip everyone!' : 'Skip!', 'action');
        }
        haptic([25, 25, 35]);
        break;
      }
      case 'reverse': {
        this.tone(360, 0.16, 'sine', 0.15, 0, 820);
        this.tone(820, 0.16, 'triangle', 0.14, 0.13, 440);
        this.noiseBurst(0.22, 0.09, 0, 'bandpass', 700, 2600, 2.2);
        if (speakCallout) {
          this.speakCheerful('Reverse!', 'action');
        }
        haptic([20, 30, 20]);
        break;
      }
      case 'flip': {
        // Magical crystalline arpeggio sweep
        const notes = [440, 554.37, 659.25, 880, 1108.73, 1318.5];
        notes.forEach((f, i) => {
          this.tone(f, 0.18, 'sine', 0.13, i * 0.045);
          this.tone(f * 1.5, 0.12, 'triangle', 0.05, i * 0.045 + 0.015);
        });
        this.noiseBurst(0.28, 0.11, 0.02, 'bandpass', 1000, 4200, 1.6);
        if (speakCallout) {
          this.speakCheerful('Flip!', 'action');
        }
        haptic([25, 20, 45]);
        break;
      }
      case 'discard_all': {
        for (let i = 0; i < 5; i++) {
          this.noiseBurst(0.045, 0.14, i * 0.045, 'bandpass', 2200 + i * 260, 1200, 1.6);
          this.tone(420 + i * 95, 0.07, 'triangle', 0.12, i * 0.045);
        }
        if (speakCallout) {
          this.speakCheerful('Drop all!', 'action');
        }
        haptic([18, 22, 18, 22, 40]);
        break;
      }
      case 'wild': {
        const chord = [523.25, 659.25, 783.99, 987.77, 1174.66];
        chord.forEach((f, i) => this.tone(f, 0.24, 'sine', 0.11, i * 0.035));
        if (speakCallout) {
          this.speakCheerful('Wild!', 'action');
        }
        haptic(25);
        break;
      }
      case 'draw1':
      case 'draw2':
      case 'wild_draw2':
      case 'draw4':
      case 'draw5':
      case 'wild4':
      case 'wild_rev4':
      case 'wild6':
      case 'wild10':
      case 'wild_roulette':
      case 'wild_draw_color': {
        // Dramatic impact punch + power-up chord
        this.tone(150, 0.22, 'sine', 0.22, 0, 58);
        this.tone(330, 0.12, 'sawtooth', 0.09, 0.03, 495);
        this.tone(495, 0.14, 'triangle', 0.15, 0.09, 660);
        this.tone(740, 0.22, 'triangle', 0.16, 0.15);
        this.noiseBurst(0.14, 0.14, 0, 'lowpass', 1800, 260, 1.0);
        if (speakCallout) {
          const calloutMap: Record<string, string> = {
            draw1: 'Plus one!',
            draw2: 'Plus two!',
            wild_draw2: 'Plus two!',
            draw4: 'Plus four!',
            draw5: 'Plus five!',
            wild4: 'Wild plus four!',
            wild_rev4: 'Reverse plus four!',
            wild6: 'Plus six!',
            wild10: 'Plus ten! Oh no!',
            wild_roulette: 'Color roulette!',
            wild_draw_color: 'Draw color!',
          };
          this.speakCheerful(calloutMap[cardValue] ?? 'Power card!', 'action');
        }
        haptic([35, 30, 55]);
        break;
      }
      default: {
        // 7-0 Swap or other special action
        this.tone(480, 0.11, 'triangle', 0.13, 0, 720);
        this.tone(720, 0.14, 'sine', 0.13, 0.09, 540);
        haptic(22);
        break;
      }
    }
  }

  /** Dramatic elimination explosion + cracked glass shatter sound */
  public playBlast(isMeEliminated = false): void {
    // Deep sub-bass boom
    this.tone(145, 0.55, 'sine', 0.28, 0, 26);
    this.tone(92, 0.48, 'sawtooth', 0.12, 0.01, 22);
    // Explosion rumble burst
    this.noiseBurst(0.62, 0.26, 0, 'lowpass', 1400, 110, 0.8);
    this.noiseBurst(0.35, 0.18, 0.04, 'bandpass', 900, 220, 1.2);

    // Crisp glass crack & crystalline shatter pings
    const shardFreqs = [2400, 3150, 1980, 3780, 2740, 4200, 2210, 3490];
    shardFreqs.forEach((freq, idx) => {
      const delay = 0.05 + idx * 0.032;
      this.tone(freq, 0.11, 'sine', 0.07, delay, freq * 0.86);
    });
    this.noiseBurst(0.22, 0.16, 0.05, 'highpass', 3600, 1800, 1.4);

    if (isMeEliminated) {
      this.speakCheerful('Boom! Knocked out!', 'ko');
    } else {
      this.speakCheerful('Boom! Eliminated!', 'ko');
    }
    haptic([80, 35, 110, 40, 70]);
  }

  public playCatch(): void {
    this.tone(480, 0.12, 'triangle', 0.16, 0, 340);
    this.tone(330, 0.2, 'sawtooth', 0.1, 0.1, 210);
    this.speakCheerful('Caught! Plus two!', 'action');
    haptic([45, 30, 55]);
  }

  /** Warm pleasant marimba double-chime when your turn starts */
  public playYourTurn(): void {
    this.tone(659.25, 0.11, 'sine', 0.11, 0);
    this.tone(659.25, 0.08, 'triangle', 0.05, 0);
    this.tone(987.77, 0.17, 'sine', 0.12, 0.085);
    this.tone(987.77, 0.12, 'triangle', 0.05, 0.085);
  }

  /** Joyful victory celebration fanfare + shimmering chimes + cheerful voice */
  public playWin(winnerName?: string, isMe = false): void {
    // Bouncy triumphant major melody
    const melody = [
      { f: 523.25, d: 0.14, t: 0.0 },
      { f: 659.25, d: 0.14, t: 0.1 },
      { f: 783.99, d: 0.16, t: 0.2 },
      { f: 1046.5, d: 0.32, t: 0.31 },
      { f: 783.99, d: 0.12, t: 0.52 },
      { f: 1046.5, d: 0.55, t: 0.64 },
    ];
    melody.forEach((n) => {
      this.tone(n.f, n.d, 'triangle', 0.17, n.t);
      this.tone(n.f * 2, n.d * 0.75, 'sine', 0.06, n.t + 0.01);
    });
    // Warm supporting bass triad
    this.tone(261.63, 0.65, 'sine', 0.12, 0.31);
    this.tone(329.63, 0.65, 'sine', 0.09, 0.31);
    // Shimmering sprinkle bells
    [1318.5, 1567.98, 2093.0, 1760.0, 2093.0].forEach((f, idx) => {
      this.tone(f, 0.22, 'sine', 0.075, 0.58 + idx * 0.075);
    });
    // Soft cheering applause swell
    this.noiseBurst(0.9, 0.07, 0.35, 'bandpass', 1600, 2400, 0.7);

    if (isMe) {
      this.speakCheerful('Woohoo! You win!', 'win');
    } else if (winnerName) {
      this.speakCheerful(`Woohoo! ${winnerName} wins!`, 'win');
    } else {
      this.speakCheerful('Victory! Awesome game!', 'win');
    }
    haptic([40, 35, 40, 35, 95]);
  }

  public playError(): void {
    this.tone(220, 0.11, 'triangle', 0.1, 0, 170);
    haptic(25);
  }
}

export function haptic(pattern: number | number[]): void {
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(pattern);
    }
  } catch {
    // Ignore on unsupported browsers
  }
}

export const sfx = new SoundEffects();
