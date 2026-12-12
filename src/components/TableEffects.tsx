import {
  ArrowRightLeft,
  Ban,
  Flame,
  Layers,
  Moon,
  RotateCcw,
  Skull,
  Sparkles,
  Sun,
  Zap,
} from 'lucide-react';
import React, { useEffect, useRef, useState } from 'react';
import type { CardBackTheme, CardStyle } from '../shared/customization';
import type { CardActionEvent, CardsDrawnEvent, EliminationBlastEvent, FlipSide } from '../shared/types';
import { UNO_COLORS, UnoCard } from './UnoCard';

/**
 * Smoothly steps an integer counter from its previous value to the new value
 * with a subtle pop pulse so card draws/plays are immediately readable.
 */
export const AnimatedCounter: React.FC<{
  value: number;
  className?: string;
}> = ({ value, className = '' }) => {
  const [shown, setShown] = useState(value);
  const [pulseKey, setPulseKey] = useState(0);
  const [trend, setTrend] = useState<'up' | 'down' | null>(null);
  const currentRef = useRef(value);

  useEffect(() => {
    const startVal = currentRef.current;
    if (startVal === value) return;

    const diff = value - startVal;
    setTrend(diff > 0 ? 'up' : 'down');
    setPulseKey((k) => k + 1);

    const steps = Math.min(Math.abs(diff), 18);
    const totalMs = Math.min(780, Math.max(220, steps * 75));
    const startTime = performance.now();
    let rafId = 0;

    const tick = (now: number) => {
      const progress = Math.min(1, (now - startTime) / totalMs);
      const eased = 1 - Math.pow(1 - progress, 3);
      const nextVal = Math.round(startVal + diff * eased);
      if (nextVal !== currentRef.current) {
        currentRef.current = nextVal;
        setShown(nextVal);
      }
      if (progress < 1) {
        rafId = requestAnimationFrame(tick);
      } else {
        currentRef.current = value;
        setShown(value);
      }
    };

    rafId = requestAnimationFrame(tick);
    const clearTrend = window.setTimeout(() => setTrend(null), totalMs + 220);

    return () => {
      cancelAnimationFrame(rafId);
      window.clearTimeout(clearTrend);
    };
  }, [value]);

  return (
    <span
      key={pulseKey}
      className={`inline-block font-mono-tabular transition-colors ${
        pulseKey > 0 ? 'animate-counter-pop' : ''
      } ${trend === 'up' ? 'text-[#FDE047]' : trend === 'down' ? 'text-[#4ADE80]' : ''} ${className}`}
    >
      {shown}
    </span>
  );
};

export interface ActiveDrawFlight {
  event: CardsDrawnEvent;
  fromX: number;
  fromY: number;
  toX: number;
  toY: number;
  isMe: boolean;
}

/**
 * Animates staggered face-down cards flying from the draw stack into the receiving player's hand
 * along with a clear "+N Cards Taken" screen badge.
 */
export const DrawFlightOverlay: React.FC<{
  flights: ActiveDrawFlight[];
  flipSide: FlipSide;
  cardStyle: CardStyle;
  cardBack: CardBackTheme;
}> = ({ flights, flipSide, cardStyle, cardBack }) => {
  if (flights.length === 0) return null;

  return (
    <div className="pointer-events-none absolute inset-0 z-40 overflow-hidden">
      {flights.map((flight) => {
        const { event, fromX, fromY, toX, toY, isMe } = flight;
        const cardCopies = Math.min(Math.max(1, event.count), 8);
        const dx = toX - fromX;
        const dy = toY - fromY;
        const badgeX = isMe ? '50%' : `${Math.min(82, Math.max(18, (toX / Math.max(1, window.innerWidth)) * 100))}%`;
        const badgeY = isMe ? '60%' : '20%';

        return (
          <React.Fragment key={event.id}>
            {Array.from({ length: cardCopies }).map((_, idx) => {
              const spreadX = (idx - (cardCopies - 1) / 2) * 8;
              const rot = (idx % 2 === 0 ? 1 : -1) * (10 + idx * 5);
              return (
                <div
                  key={`${event.id}-c-${idx}`}
                  className="absolute animate-fly-draw-card"
                  style={
                    {
                      left: `${fromX - 24}px`,
                      top: `${fromY - 36}px`,
                      animationDelay: `${idx * 95}ms`,
                      '--fly-dx': `${dx + spreadX}px`,
                      '--fly-dy': `${dy}px`,
                      '--fly-rot': `${rot}deg`,
                    } as React.CSSProperties
                  }
                >
                  <UnoCard
                    faceDown
                    flipSide={flipSide}
                    size="deck"
                    cardStyle={cardStyle}
                    cardBack={cardBack}
                  />
                </div>
              );
            })}

            {/* Clear "+N Cards Taken" Callout Pill on Screen */}
            <div
              className="absolute animate-draw-count-pop"
              style={
                {
                  left: badgeX,
                  top: badgeY,
                  '--badge-dur': `${Math.max(1150, event.animMs)}ms`,
                } as React.CSSProperties
              }
            >
              <div
                className={`rounded-2xl border px-3.5 py-1.5 shadow-[0_12px_36px_rgba(0,0,0,0.65)] backdrop-blur-md flex items-center gap-2 whitespace-nowrap ${
                  event.count >= 4
                    ? 'border-[#FDE047]/80 bg-gradient-to-r from-[#B91C00]/95 to-[#D97706]/95 text-white'
                    : 'border-white/30 bg-[#0E1726]/95 text-white'
                }`}
              >
                <span className="font-display font-extrabold text-xl sm:text-2xl text-[#FDE047] font-mono-tabular leading-none">
                  +{event.count}
                </span>
                <span className="text-xs sm:text-sm font-bold leading-tight">
                  {isMe ? 'You took' : `${event.name} took`} {event.count === 1 ? '1 card' : `${event.count} cards`}
                </span>
              </div>
            </div>
          </React.Fragment>
        );
      })}
    </div>
  );
};

/**
 * Punchy center-table animation whenever any Action Card (Skip, Reverse, +2/+4/+6/+10,
 * Discard All, Flip, Wild, 7-0 Swap) is played.
 */
export const ActionCardOverlay: React.FC<{
  effect: CardActionEvent | null;
}> = ({ effect }) => {
  if (!effect) return null;

  const colorMeta = UNO_COLORS[effect.activeColor] ?? UNO_COLORS.red;
  const val = effect.cardValue;

  const renderIcon = () => {
    if (val === 'skip' || val === 'skip_all') return <Ban className="w-8 h-8 sm:w-10 sm:h-10" />;
    if (val === 'reverse' || val === 'wild_rev4') return <RotateCcw className="w-8 h-8 sm:w-10 sm:h-10 animate-spin" />;
    if (val === 'flip') {
      return effect.label.includes('DARK') ? (
        <Moon className="w-8 h-8 sm:w-10 sm:h-10" />
      ) : (
        <Sun className="w-8 h-8 sm:w-10 sm:h-10" />
      );
    }
    if (val === 'discard_all') return <Layers className="w-8 h-8 sm:w-10 sm:h-10" />;
    if (val === '0' || val === '7') return <ArrowRightLeft className="w-8 h-8 sm:w-10 sm:h-10" />;
    if (val === 'wild') return <Sparkles className="w-8 h-8 sm:w-10 sm:h-10" />;
    if (val === 'wild10' || val === 'wild6' || val === 'wild_roulette') {
      return <Flame className="w-8 h-8 sm:w-10 sm:h-10" />;
    }
    return <Zap className="w-8 h-8 sm:w-10 sm:h-10" />;
  };

  return (
    <div
      key={effect.id}
      className="pointer-events-none absolute inset-0 z-[42] flex items-center justify-center overflow-hidden"
    >
      {/* Expanding color shockwave ring */}
      <div
        className="absolute w-36 h-36 sm:w-44 sm:h-44 rounded-full border-4 animate-shockwave"
        style={{
          borderColor: colorMeta.bg,
          boxShadow: `0 0 36px ${colorMeta.bg}`,
        }}
      />

      {/* Full-table subtle luminous flash for Flip! */}
      {val === 'flip' && (
        <div
          className="absolute inset-0 animate-action-burst"
          style={
            {
              background: `radial-gradient(circle at 50% 50%, ${colorMeta.bg}55 0%, transparent 72%)`,
              '--action-dur': `${effect.animMs}ms`,
            } as React.CSSProperties
          }
        />
      )}

      {/* Center Action Burst Badge */}
      <div
        className="relative flex flex-col items-center gap-1 rounded-3xl border-2 px-6 py-3.5 shadow-[0_20px_60px_rgba(0,0,0,0.75)] backdrop-blur-md animate-action-burst"
        style={
          {
            borderColor: colorMeta.ring,
            background: `linear-gradient(145deg, ${colorMeta.bg}F0 0%, ${colorMeta.deep}F5 100%)`,
            color: colorMeta.textOnBg,
            '--action-dur': `${effect.animMs}ms`,
          } as React.CSSProperties
        }
      >
        <div className="flex items-center gap-2.5">
          {renderIcon()}
          <span className="font-display font-extrabold text-3xl sm:text-4xl tracking-wide drop-shadow">
            {effect.label}
          </span>
        </div>
        {effect.subtitle && (
          <span className="text-xs sm:text-sm font-bold opacity-95 drop-shadow-sm">{effect.subtitle}</span>
        )}
      </div>
    </div>
  );
};

/**
 * Cheerful golden "UNO!" comic burst banner whenever any player shouts UNO!
 */
export const UnoShoutOverlay: React.FC<{
  shout: { id: string; name: string } | null;
}> = ({ shout }) => {
  if (!shout) return null;

  return (
    <div
      key={shout.id}
      className="pointer-events-none absolute inset-0 z-[44] flex items-center justify-center overflow-hidden"
    >
      <div
        className="absolute w-40 h-40 rounded-full border-4 border-[#FDE047] animate-shockwave"
        style={{ boxShadow: '0 0 40px rgba(253,224,71,0.85)' }}
      />
      <div className="animate-uno-shout flex flex-col items-center">
        <div className="rounded-3xl border-4 border-[#FDE047] bg-gradient-to-b from-[#EF3208] to-[#991B1B] px-8 py-3 shadow-[0_18px_60px_rgba(239,50,8,0.8)]">
          <span className="block font-display font-extrabold text-5xl sm:text-6xl tracking-wider text-[#FDE047] drop-shadow-[0_4px_0_rgba(0,0,0,0.55)]">
            UNO!
          </span>
        </div>
        <span className="mt-1.5 rounded-full bg-[#0A0F18]/90 border border-[#FDE047]/60 px-3.5 py-0.5 text-xs sm:text-sm font-bold text-white shadow-lg">
          {shout.name} has 1 card left!
        </span>
      </div>
    </div>
  );
};

const BLAST_SPARKS = Array.from({ length: 16 }).map((_, idx) => {
  const angle = (idx / 16) * Math.PI * 2 + (idx % 2) * 0.12;
  const dist = 85 + (idx % 3) * 42;
  const colors = ['#FDE047', '#FB923C', '#EF4444', '#FFFFFF', '#F59E0B'];
  return {
    id: idx,
    x: Math.round(Math.cos(angle) * dist),
    y: Math.round(Math.sin(angle) * dist),
    color: colors[idx % colors.length],
    size: 8 + (idx % 3) * 4,
  };
});

/**
 * Fiery explosion shockwave + ember blast whenever a player is eliminated (Mercy KO).
 */
export const EliminationBlastOverlay: React.FC<{
  blast: { event: EliminationBlastEvent; xPct: number; yPct: number; isMe: boolean } | null;
}> = ({ blast }) => {
  if (!blast) return null;

  return (
    <div
      key={blast.event.id}
      className="pointer-events-none absolute inset-0 z-[46] overflow-hidden"
    >
      {/* Fiery blast origin at the eliminated player's seat or screen center */}
      <div
        className="absolute -translate-x-1/2 -translate-y-1/2"
        style={{ left: `${blast.xPct}%`, top: `${blast.yPct}%` }}
      >
        <div
          className="w-36 h-36 rounded-full border-4 border-[#FB923C] bg-radial from-[#FDE047]/80 via-[#EF4444]/55 to-transparent animate-shockwave"
          style={{ boxShadow: '0 0 60px rgba(239,68,68,0.95)' }}
        />
        <div
          className="absolute inset-0 w-36 h-36 rounded-full border-4 border-[#FDE047] animate-shockwave"
          style={{ animationDelay: '120ms' }}
        />
        {BLAST_SPARKS.map((s) => (
          <span
            key={s.id}
            className="absolute left-1/2 top-1/2 rounded-sm animate-blast-spark"
            style={
              {
                width: `${s.size}px`,
                height: `${s.size}px`,
                backgroundColor: s.color,
                boxShadow: `0 0 12px ${s.color}`,
                '--spark-x': `${s.x}px`,
                '--spark-y': `${s.y}px`,
              } as React.CSSProperties
            }
          />
        ))}
      </div>

      {/* Impact Knockout Banner */}
      <div className="absolute inset-0 flex items-center justify-center">
        <div
          className="animate-action-burst rounded-3xl border-2 border-rose-400 bg-gradient-to-b from-[#7F1D1D]/96 to-[#2B0B0E]/96 px-7 py-4 text-center shadow-[0_24px_70px_rgba(220,38,38,0.7)] backdrop-blur-md"
          style={{ '--action-dur': `${blast.event.animMs}ms` } as React.CSSProperties}
        >
          <div className="flex items-center justify-center gap-2.5 text-[#FDE047]">
            <Skull className="w-8 h-8" />
            <span className="font-display font-extrabold text-3xl sm:text-4xl tracking-wide">
              {blast.isMe ? 'YOU WERE ELIMINATED!' : `${blast.event.name} BLASTED OUT!`}
            </span>
          </div>
          <p className="mt-1 text-xs sm:text-sm font-semibold text-rose-100">
            Hit {blast.event.cardsCount} cards (Mercy KO) · Cards returned to deck
          </p>
        </div>
      </div>
    </div>
  );
};

/**
 * Procedural SVG Cracked / Shattered Screen Glass Overlay when a player is eliminated.
 */
export const CrackedScreenOverlay: React.FC<{
  active: boolean;
  intense?: boolean;
}> = ({ active, intense = false }) => {
  if (!active) return null;

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-[45] overflow-hidden animate-glass-crack"
    >
      {/* Subtle crimson impact vignette */}
      <div
        className="absolute inset-0"
        style={{
          background: intense
            ? 'radial-gradient(circle at 50% 50%, rgba(239,68,68,0.12) 25%, rgba(127,29,29,0.52) 100%)'
            : 'radial-gradient(circle at 50% 50%, transparent 45%, rgba(127,29,29,0.34) 100%)',
        }}
      />

      {/* Crisp spiderweb glass cracks radiating from center impact point */}
      <svg
        viewBox="0 0 1200 700"
        preserveAspectRatio="none"
        className="w-full h-full opacity-90"
      >
        {/* Outer dark fracture shadow */}
        <g stroke="rgba(10,15,24,0.72)" strokeWidth="4.5" fill="none" strokeLinecap="round" strokeLinejoin="round">
          <path d="M600 350 L490 250 L360 190 L180 80 L0 10" />
          <path d="M600 350 L545 215 L520 95 L480 0" />
          <path d="M600 350 L685 240 L790 130 L940 30 L1080 0" />
          <path d="M600 350 L740 315 L910 275 L1080 215 L1200 165" />
          <path d="M600 350 L730 420 L895 495 L1065 600 L1200 680" />
          <path d="M600 350 L640 480 L675 610 L710 700" />
          <path d="M600 350 L470 435 L335 530 L180 640 L60 700" />
          <path d="M600 350 L435 365 L270 390 L110 425 L0 455" />
          {/* Secondary branch spiderwebs */}
          <path d="M490 250 L545 215 L685 240 L740 315 L730 420 L640 480 L470 435 L435 365 Z" />
          <path d="M360 190 L520 95 L790 130 L910 275 L895 495 L675 610 L335 530 L270 390 Z" />
          <path d="M490 250 L420 295" />
          <path d="M685 240 L765 215" />
          <path d="M730 420 L815 410" />
          <path d="M470 435 L455 515" />
        </g>

        {/* Bright crystalline specular crack highlights */}
        <g stroke="rgba(255,255,255,0.82)" strokeWidth="2" fill="none" strokeLinecap="round" strokeLinejoin="round">
          <path d="M600 350 L490 250 L360 190 L180 80 L0 10" />
          <path d="M600 350 L545 215 L520 95 L480 0" />
          <path d="M600 350 L685 240 L790 130 L940 30 L1080 0" />
          <path d="M600 350 L740 315 L910 275 L1080 215 L1200 165" />
          <path d="M600 350 L730 420 L895 495 L1065 600 L1200 680" />
          <path d="M600 350 L640 480 L675 610 L710 700" />
          <path d="M600 350 L470 435 L335 530 L180 640 L60 700" />
          <path d="M600 350 L435 365 L270 390 L110 425 L0 455" />
          <path d="M490 250 L545 215 L685 240 L740 315 L730 420 L640 480 L470 435 L435 365 Z" />
          <path d="M360 190 L520 95 L790 130 L910 275 L895 495 L675 610 L335 530 L270 390 Z" />
          <path d="M490 250 L420 295" />
          <path d="M685 240 L765 215" />
          <path d="M730 420 L815 410" />
          <path d="M470 435 L455 515" />
        </g>

        {/* Center impact shatter core */}
        <circle cx="600" cy="350" r="10" fill="rgba(255,255,255,0.55)" />
        <circle cx="600" cy="350" r="24" fill="none" stroke="rgba(255,255,255,0.5)" strokeWidth="1.8" />
      </svg>
    </div>
  );
};

interface SprinkleParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  w: number;
  h: number;
  rot: number;
  vRot: number;
  color: string;
  shape: 'sprinkle' | 'confetti' | 'dot';
  swayPhase: number;
}

const VICTORY_COLORS = ['#EF4444', '#FDE047', '#22C55E', '#3B82F6', '#EC4899', '#14B8A6', '#F97316', '#FFFFFF'];

/**
 * Lightweight 60fps Victory Sprinkles & Confetti rain over the entire screen when a player wins.
 */
export const VictorySprinklesCanvas: React.FC<{ active: boolean }> = ({ active }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    if (!active) return;
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;
    if (reduced) return;

    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let width = (canvas.width = window.innerWidth);
    let height = (canvas.height = window.innerHeight);

    const onResize = () => {
      width = canvas.width = window.innerWidth;
      height = canvas.height = window.innerHeight;
    };
    window.addEventListener('resize', onResize);

    // Cap particles at 85 for silky performance even on low-end mobile phones
    const count = width < 640 ? 60 : 85;
    const particles: SprinkleParticle[] = Array.from({ length: count }).map((_, i) => ({
      x: Math.random() * width,
      y: -Math.random() * height * 1.15 - 10,
      vx: (Math.random() - 0.5) * 1.6,
      vy: 1.9 + Math.random() * 2.8,
      w: i % 3 === 0 ? 4.5 : 8 + Math.random() * 6,
      h: i % 3 === 0 ? 14 : 4.5 + Math.random() * 4,
      rot: Math.random() * Math.PI * 2,
      vRot: (Math.random() - 0.5) * 0.16,
      color: VICTORY_COLORS[i % VICTORY_COLORS.length],
      shape: i % 5 === 0 ? 'dot' : i % 2 === 0 ? 'sprinkle' : 'confetti',
      swayPhase: Math.random() * Math.PI * 2,
    }));

    let rafId = 0;
    let frame = 0;

    const render = () => {
      frame++;
      ctx.clearRect(0, 0, width, height);

      for (const p of particles) {
        p.swayPhase += 0.045;
        p.x += p.vx + Math.sin(p.swayPhase) * 0.75;
        p.y += p.vy;
        p.rot += p.vRot;

        if (p.y > height + 24) {
          p.y = -20 - Math.random() * 60;
          p.x = Math.random() * width;
        }
        if (p.x < -30) p.x = width + 20;
        if (p.x > width + 30) p.x = -20;

        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.fillStyle = p.color;
        ctx.globalAlpha = 0.92;

        if (p.shape === 'dot') {
          ctx.beginPath();
          ctx.arc(0, 0, 3.6, 0, Math.PI * 2);
          ctx.fill();
        } else if (p.shape === 'sprinkle') {
          const r = 2.4;
          const x = -p.w / 2;
          const y = -p.h / 2;
          ctx.beginPath();
          ctx.roundRect(x, y, p.w, p.h, r);
          ctx.fill();
        } else {
          const flutter = 0.45 + 0.55 * Math.abs(Math.cos(frame * 0.07 + p.swayPhase));
          ctx.fillRect(-p.w / 2, (-p.h * flutter) / 2, p.w, p.h * flutter);
        }
        ctx.restore();
      }

      rafId = requestAnimationFrame(render);
    };

    rafId = requestAnimationFrame(render);

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', onResize);
    };
  }, [active]);

  if (!active) return null;

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-[55]"
    />
  );
};
