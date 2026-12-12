import React from 'react';
import { CARD_BACK_THEMES, type CardBackTheme, type CardStyle } from '../shared/customization';
import type { ActiveColor, Card, CardColor, FlipSide } from '../shared/types';

export const UNO_COLORS: Record<
  CardColor,
  { bg: string; deep: string; ring: string; label: string; symbol: string; short: string; textOnBg: string; darkSide?: boolean }
> = {
  red: {
    bg: '#D72600',
    deep: '#9E1B00',
    ring: '#FF6B4A',
    label: 'Red',
    symbol: '▲',
    short: 'R',
    textOnBg: '#FFFFFF',
  },
  blue: {
    bg: '#0956BF',
    deep: '#063C87',
    ring: '#60A5FA',
    label: 'Blue',
    symbol: '■',
    short: 'B',
    textOnBg: '#FFFFFF',
  },
  green: {
    bg: '#2E8B0E',
    deep: '#1F6308',
    ring: '#4ADE80',
    label: 'Green',
    symbol: '●',
    short: 'G',
    textOnBg: '#FFFFFF',
  },
  yellow: {
    bg: '#EAB308',
    deep: '#B48300',
    ring: '#FDE047',
    label: 'Yellow',
    symbol: '◆',
    short: 'Y',
    textOnBg: '#111827',
  },
  pink: {
    bg: '#DB2777',
    deep: '#9D174D',
    ring: '#F472B6',
    label: 'Pink',
    symbol: '♥',
    short: 'PK',
    textOnBg: '#FFFFFF',
    darkSide: true,
  },
  teal: {
    bg: '#0D9488',
    deep: '#115E59',
    ring: '#2DD4BF',
    label: 'Teal',
    symbol: '◈',
    short: 'TL',
    textOnBg: '#FFFFFF',
    darkSide: true,
  },
  orange: {
    bg: '#EA580C',
    deep: '#9A3412',
    ring: '#FB923C',
    label: 'Orange',
    symbol: '★',
    short: 'OR',
    textOnBg: '#FFFFFF',
    darkSide: true,
  },
  purple: {
    bg: '#7C3AED',
    deep: '#4C1D95',
    ring: '#C084FC',
    label: 'Purple',
    symbol: '❖',
    short: 'PR',
    textOnBg: '#FFFFFF',
    darkSide: true,
  },
  wild: {
    bg: '#131822',
    deep: '#090C12',
    ring: '#F8FAFC',
    label: 'Wild',
    symbol: '✦',
    short: 'W',
    textOnBg: '#FFFFFF',
  },
};

export function getActiveColorHex(color: ActiveColor | null): string {
  if (!color) return '#475569';
  return UNO_COLORS[color]?.bg ?? '#475569';
}

interface UnoCardProps {
  card?: Card;
  faceDown?: boolean;
  flipSide?: FlipSide;
  cardStyle?: CardStyle;
  cardBack?: CardBackTheme;
  turnGlow?: boolean;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'deck' | 'table' | 'hand';
  playable?: boolean;
  jumpIn?: boolean;
  dimmed?: boolean;
  selected?: boolean;
  colorBlind?: boolean;
  onClick?: () => void;
  className?: string;
}

const SIZE_CLASSES: Record<NonNullable<UnoCardProps['size']>, string> = {
  xs: 'w-9 h-14 rounded-md text-xs',
  sm: 'w-14 h-[84px] rounded-lg text-sm',
  deck: 'w-[clamp(42px,11dvh,60px)] h-[clamp(63px,16.5dvh,90px)] rounded-[10px] text-xs',
  hand: 'w-[var(--hand-card-w,72px)] h-[calc(var(--hand-card-w,72px)*1.5)] rounded-[12px] text-base',
  table: 'w-[clamp(68px,19.5dvh,112px)] h-[clamp(102px,29.25dvh,168px)] rounded-[14px] text-base',
  md: 'w-[68px] h-[102px] sm:w-[80px] sm:h-[120px] lg:w-[86px] lg:h-[128px] rounded-[13px] text-base',
  lg: 'w-[84px] h-[126px] sm:w-[100px] sm:h-[150px] lg:w-[108px] lg:h-[160px] rounded-[15px] text-lg',
};

function renderCornerGlyph(value: Card['value']): string {
  switch (value) {
    case 'skip':
      return '⊘';
    case 'skip_all':
      return '⊘⊘';
    case 'reverse':
      return '⇄';
    case 'draw1':
      return '+1';
    case 'draw2':
      return '+2';
    case 'draw4':
      return '+4';
    case 'draw5':
      return '+5';
    case 'discard_all':
      return 'ALL';
    case 'flip':
      return 'FLP';
    case 'wild':
      return 'W';
    case 'wild_draw2':
      return '+2';
    case 'wild4':
      return '+4';
    case 'wild_rev4':
      return '⇄4';
    case 'wild6':
      return '+6';
    case 'wild10':
      return '+10';
    case 'wild_roulette':
      return 'W?';
    case 'wild_draw_color':
      return '+C';
    default:
      return value;
  }
}

function getCardSpokenValue(value: Card['value']): string {
  switch (value) {
    case 'skip':
      return 'Skip';
    case 'skip_all':
      return 'Skip Everyone';
    case 'reverse':
      return 'Reverse';
    case 'draw1':
      return 'Draw One';
    case 'draw2':
      return 'Draw Two';
    case 'draw4':
      return 'Draw Four';
    case 'draw5':
      return 'Draw Five';
    case 'discard_all':
      return 'Discard All';
    case 'flip':
      return 'Flip';
    case 'wild':
      return 'Wild';
    case 'wild_draw2':
      return 'Wild Draw Two';
    case 'wild4':
      return 'Wild Draw Four';
    case 'wild_rev4':
      return 'Wild Reverse Draw Four';
    case 'wild6':
      return 'Wild Draw Six';
    case 'wild10':
      return 'Wild Draw Ten';
    case 'wild_roulette':
      return 'Wild Color Roulette';
    case 'wild_draw_color':
      return 'Wild Draw Color';
    default:
      return value;
  }
}

function CenterSymbol({
  card,
  size,
  isDarkSide,
}: {
  card: Card;
  size: NonNullable<UnoCardProps['size']>;
  isDarkSide: boolean;
}) {
  const isLarge = size === 'lg' || size === 'md' || size === 'table' || size === 'hand';
  const quadColors = isDarkSide
    ? ['#DB2777', '#0D9488', '#EA580C', '#7C3AED']
    : ['#D72600', '#0956BF', '#EAB308', '#2E8B0E'];

  if (card.value === 'wild') {
    return (
      <svg viewBox="0 0 64 90" className={isLarge ? 'w-11 h-15' : 'w-8 h-11'} aria-hidden="true">
        <g transform="rotate(-24 32 45)">
          <clipPath id={`wild-clip-${card.id}`}>
            <ellipse cx="32" cy="45" rx="22" ry="34" />
          </clipPath>
          <g clipPath={`url(#wild-clip-${card.id})`}>
            <rect x="0" y="0" width="32" height="45" fill={quadColors[0]} />
            <rect x="32" y="0" width="32" height="45" fill={quadColors[1]} />
            <rect x="0" y="45" width="32" height="45" fill={quadColors[2]} />
            <rect x="32" y="45" width="32" height="45" fill={quadColors[3]} />
          </g>
          <ellipse cx="32" cy="45" rx="22" ry="34" fill="none" stroke="#FFFFFF" strokeWidth="3.2" />
        </g>
      </svg>
    );
  }

  if (
    card.value === 'wild4' ||
    card.value === 'wild_draw2' ||
    card.value === 'wild_rev4' ||
    card.value === 'wild6' ||
    card.value === 'wild10'
  ) {
    const label =
      card.value === 'wild_draw2'
        ? '+2'
        : card.value === 'wild4'
        ? '+4'
        : card.value === 'wild_rev4'
        ? '⇄+4'
        : card.value === 'wild6'
        ? '+6'
        : '+10';
    return (
      <div className="flex flex-col items-center justify-center gap-0.5">
        <svg viewBox="0 0 76 58" className={isLarge ? 'w-12 h-9' : 'w-8 h-6'} aria-hidden="true">
          <rect x="6" y="18" width="20" height="30" rx="4" fill={quadColors[3]} stroke="#FFFFFF" strokeWidth="2.2" />
          <rect x="19" y="10" width="20" height="30" rx="4" fill={quadColors[1]} stroke="#FFFFFF" strokeWidth="2.2" />
          <rect x="32" y="16" width="20" height="30" rx="4" fill={quadColors[0]} stroke="#FFFFFF" strokeWidth="2.2" />
          <rect x="45" y="6" width="20" height="30" rx="4" fill={quadColors[2]} stroke="#FFFFFF" strokeWidth="2.2" />
        </svg>
        <span
          className={`font-display font-extrabold leading-none text-white drop-shadow-[0_2px_2px_rgba(0,0,0,0.6)] ${
            size === 'lg' ? 'text-xl' : size === 'md' ? 'text-lg' : 'text-xs'
          }`}
        >
          {label}
        </span>
      </div>
    );
  }

  if (card.value === 'wild_roulette' || card.value === 'wild_draw_color') {
    const label = card.value === 'wild_roulette' ? 'ROULETTE' : '+COLOR';
    return (
      <div className="flex flex-col items-center justify-center gap-1">
        <svg viewBox="0 0 56 56" className={isLarge ? 'w-10 h-10' : 'w-7 h-7'} aria-hidden="true">
          <circle cx="28" cy="28" r="22" fill="#0B1117" stroke="#FFFFFF" strokeWidth="3" />
          <path d="M28 28 L28 6 A22 22 0 0 1 50 28 Z" fill={quadColors[0]} />
          <path d="M28 28 L50 28 A22 22 0 0 1 28 50 Z" fill={quadColors[1]} />
          <path d="M28 28 L28 50 A22 22 0 0 1 6 28 Z" fill={quadColors[2]} />
          <path d="M28 28 L6 28 A22 22 0 0 1 28 6 Z" fill={quadColors[3]} />
          <circle cx="28" cy="28" r="7" fill="#0F172A" stroke="#FFFFFF" strokeWidth="2.5" />
        </svg>
        <span className="font-display font-extrabold text-[10px] tracking-wider text-white bg-black/65 px-1.5 py-0.5 rounded">
          {label}
        </span>
      </div>
    );
  }

  if (card.value === 'draw1' || card.value === 'draw2' || card.value === 'draw4' || card.value === 'draw5') {
    const fill = UNO_COLORS[card.color].bg;
    const badge =
      card.value === 'draw1' ? '+1' : card.value === 'draw2' ? '+2' : card.value === 'draw4' ? '+4' : '+5';
    return (
      <div className="flex flex-col items-center justify-center">
        <svg viewBox="0 0 64 56" className={isLarge ? 'w-11 h-9' : 'w-7 h-6'} aria-hidden="true">
          <rect x="12" y="16" width="22" height="32" rx="4" fill={fill} stroke="#FFFFFF" strokeWidth="2.8" />
          <rect x="28" y="8" width="22" height="32" rx="4" fill={fill} stroke="#FFFFFF" strokeWidth="2.8" />
        </svg>
        <span
          className={`font-display font-extrabold leading-none drop-shadow-[0_2px_2px_rgba(0,0,0,0.45)] ${
            size === 'lg' ? 'text-2xl' : size === 'md' ? 'text-lg' : 'text-xs'
          }`}
        >
          {badge}
        </span>
      </div>
    );
  }

  if (card.value === 'skip') {
    return (
      <svg viewBox="0 0 48 48" className={isLarge ? 'w-10 h-10' : 'w-6 h-6'} aria-hidden="true">
        <circle cx="24" cy="24" r="15" fill="none" stroke="currentColor" strokeWidth="5.2" />
        <line x1="13" y1="35" x2="35" y2="13" stroke="currentColor" strokeWidth="5.2" strokeLinecap="round" />
      </svg>
    );
  }

  if (card.value === 'skip_all') {
    return (
      <div className="flex flex-col items-center justify-center gap-0.5">
        <svg viewBox="0 0 56 44" className={isLarge ? 'w-11 h-8' : 'w-7 h-5'} aria-hidden="true">
          <circle cx="20" cy="22" r="12" fill="none" stroke="currentColor" strokeWidth="4.2" />
          <line x1="12" y1="30" x2="28" y2="14" stroke="currentColor" strokeWidth="4.2" strokeLinecap="round" />
          <circle cx="36" cy="22" r="12" fill="none" stroke="currentColor" strokeWidth="4.2" />
          <line x1="28" y1="30" x2="44" y2="14" stroke="currentColor" strokeWidth="4.2" strokeLinecap="round" />
        </svg>
        <span className="font-display font-extrabold text-[10px] tracking-wider uppercase leading-none">ALL</span>
      </div>
    );
  }

  if (card.value === 'discard_all') {
    return (
      <div className="flex flex-col items-center justify-center gap-0.5">
        <svg viewBox="0 0 60 52" className={isLarge ? 'w-11 h-9' : 'w-7 h-6'} aria-hidden="true">
          <rect x="6" y="16" width="19" height="28" rx="3.5" fill="currentColor" opacity="0.55" />
          <rect x="20" y="10" width="19" height="28" rx="3.5" fill="currentColor" opacity="0.8" />
          <rect x="34" y="4" width="19" height="28" rx="3.5" fill="currentColor" />
        </svg>
        <span className="font-display font-extrabold text-[10px] tracking-wider uppercase leading-none">DROP ALL</span>
      </div>
    );
  }

  if (card.value === 'flip') {
    return (
      <div className="flex flex-col items-center justify-center gap-0.5">
        <svg viewBox="0 0 52 52" className={isLarge ? 'w-10 h-10' : 'w-6 h-6'} aria-hidden="true">
          <path
            d="M11 24 A15 15 0 0 1 39 16"
            fill="none"
            stroke="currentColor"
            strokeWidth="4.5"
            strokeLinecap="round"
          />
          <polygon points="41,9 43,21 31,18" fill="currentColor" />
          <path
            d="M41 28 A15 15 0 0 1 13 36"
            fill="none"
            stroke="currentColor"
            strokeWidth="4.5"
            strokeLinecap="round"
          />
          <polygon points="11,43 9,31 21,34" fill="currentColor" />
        </svg>
        <span className="font-display font-extrabold text-[10px] tracking-widest uppercase leading-none">FLIP</span>
      </div>
    );
  }

  if (card.value === 'reverse') {
    return (
      <svg viewBox="0 0 48 48" className={isLarge ? 'w-10 h-10' : 'w-6 h-6'} aria-hidden="true">
        <path
          d="M14 20 L27 7 L27 14 C34 14 38 19 37 26 C34 22 30 20 27 20 L27 27 Z"
          fill="currentColor"
        />
        <path
          d="M34 28 L21 41 L21 34 C14 34 10 29 11 22 C14 26 18 28 21 28 L21 21 Z"
          fill="currentColor"
        />
      </svg>
    );
  }

  const needsUnderline = card.value === '6' || card.value === '9';

  return (
    <span
      className={`font-display font-extrabold leading-none select-none drop-shadow-[0_2px_2px_rgba(0,0,0,0.45)] ${
        size === 'lg'
          ? 'text-5xl sm:text-6xl'
          : size === 'table'
          ? 'text-[clamp(2.1rem,8dvh,3.75rem)]'
          : size === 'hand'
          ? 'text-[clamp(1.75rem,6.2dvh,3rem)]'
          : size === 'md'
          ? 'text-4xl sm:text-5xl'
          : 'text-2xl'
      } ${needsUnderline ? 'underline decoration-2 underline-offset-2' : ''}`}
    >
      {card.value}
    </span>
  );
}

export const UnoCard: React.FC<UnoCardProps> = ({
  card,
  faceDown = false,
  flipSide = 'light',
  cardStyle = 'classic',
  cardBack = 'classic_red',
  turnGlow = false,
  size = 'md',
  playable = false,
  jumpIn = false,
  dimmed = false,
  selected = false,
  colorBlind = false,
  onClick,
  className = '',
}) => {
  const sizeCls = SIZE_CLASSES[size];
  const interactive = Boolean(onClick);
  const isDarkFace = flipSide === 'dark' || Boolean(card && UNO_COLORS[card.color]?.darkSide);

  if (faceDown || !card) {
    const Wrapper = interactive ? 'button' : 'div';
    const backTheme = CARD_BACK_THEMES[cardBack] ?? CARD_BACK_THEMES.classic_red;
    return (
      <Wrapper
        type={interactive ? 'button' : undefined}
        onClick={onClick}
        aria-label={interactive ? 'Draw card from deck' : 'UNO card back'}
        style={
          isDarkFace
            ? undefined
            : {
                background: backTheme.outerBg,
                borderColor: backTheme.border,
              }
        }
        className={`relative select-none overflow-hidden border-[3px] ${
          isDarkFace
            ? 'border-[#C084FC]/90 bg-gradient-to-br from-[#2E1065] via-[#1E1B4B] to-[#0B0F1A]'
            : ''
        } shadow-[0_10px_26px_rgba(0,0,0,0.58)] flex items-center justify-center transition-all duration-150 ${sizeCls} ${
          interactive
            ? 'cursor-pointer hover:-translate-y-1.5 active:scale-95 focus-visible:outline-2 focus-visible:outline-white'
            : ''
        } ${className}`}
      >
        <div
          style={
            isDarkFace
              ? undefined
              : {
                  background: backTheme.ovalBg,
                  borderColor: backTheme.ovalBorder,
                }
          }
          className={`w-[82%] h-[78%] rounded-full -rotate-[26deg] flex items-center justify-center border-2 shadow-inner ${
            isDarkFace ? 'bg-gradient-to-br from-[#DB2777] to-[#7C3AED] border-[#E9D5FF]/90' : ''
          }`}
        >
          <span
            style={isDarkFace ? undefined : { color: backTheme.textColor }}
            className={`font-display font-extrabold tracking-tight rotate-[16deg] drop-shadow-[0_2px_0_#0B1117] ${
              isDarkFace ? 'text-white' : ''
            } ${size === 'xs' ? 'text-[10px]' : size === 'sm' || size === 'deck' ? 'text-xs sm:text-sm' : 'text-xl sm:text-2xl'}`}
          >
            {isDarkFace ? 'FLIP' : 'UNO'}
          </span>
        </div>
      </Wrapper>
    );
  }

  const palette = UNO_COLORS[card.color] ?? UNO_COLORS.wild;
  const corner = renderCornerGlyph(card.value);
  const Wrapper = interactive ? 'button' : 'div';
  const cardLabel = `${palette.label} ${getCardSpokenValue(card.value)}`;

  const borderClasses = isDarkFace
    ? 'border-[#1E293B] ring-1 ring-inset ring-white/55'
    : cardStyle === 'midnight'
    ? 'border-[#0F172A] ring-1 ring-inset ring-slate-200/75'
    : cardStyle === 'gold'
    ? 'border-[#F5C542] ring-1 ring-inset ring-[#FEF08A]/85'
    : cardStyle === 'neon'
    ? 'border-white ring-1 ring-inset ring-white'
    : 'border-white/95';

  const glowColor = palette.ring === '#F8FAFC' ? '#FDE047' : palette.ring;

  return (
    <div className="relative inline-flex">
      {/* Backside Turn Glow Halo (radiates smoothly from behind the card on your turn) */}
      {turnGlow && (
        <span
          aria-hidden="true"
          style={{
            background: `radial-gradient(circle, ${glowColor} 0%, ${palette.bg} 48%, transparent 76%)`,
            opacity: playable || jumpIn ? 0.85 : 0.42,
          }}
          className={`pointer-events-none absolute -inset-2 -z-10 rounded-[18px] blur-md transition-opacity duration-300 ${
            playable || jumpIn ? 'animate-pulse' : ''
          }`}
        />
      )}

      <Wrapper
        type={interactive ? 'button' : undefined}
        onClick={onClick}
        aria-label={cardLabel}
        style={{
          background: `linear-gradient(145deg, ${palette.bg} 0%, ${palette.deep} 100%)`,
          color: palette.textOnBg,
          boxShadow:
            turnGlow && (playable || jumpIn)
              ? `0 0 22px ${glowColor}AA, 0 12px 26px rgba(0,0,0,0.58)`
              : cardStyle === 'neon'
              ? `0 0 16px ${glowColor}80, 0 10px 24px rgba(0,0,0,0.52)`
              : undefined,
        }}
        className={`relative select-none overflow-hidden border-[3px] ${borderClasses} shadow-[0_12px_28px_rgba(0,0,0,0.52)] flex items-center justify-center transition-all duration-150 ${sizeCls} ${
          playable
            ? size === 'hand'
              ? 'cursor-pointer -translate-y-2 hover:-translate-y-3.5 ring-2 ring-white active:scale-95'
              : 'cursor-pointer -translate-y-3 hover:-translate-y-5 ring-2 ring-white active:scale-95'
            : ''
        } ${
          jumpIn
            ? size === 'hand'
              ? 'cursor-pointer -translate-y-2 hover:-translate-y-3.5 ring-2 ring-amber-400'
              : 'cursor-pointer -translate-y-3 hover:-translate-y-5 ring-2 ring-amber-400'
            : ''
        } ${selected ? '-translate-y-4 ring-2 ring-white' : ''} ${
          dimmed ? 'opacity-55 saturate-75 cursor-not-allowed' : ''
        } ${interactive && !playable && !jumpIn && !dimmed ? 'cursor-pointer' : ''} ${className}`}
      >
        {/* Subtle studio top sheen */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-gradient-to-br from-white/22 via-transparent to-black/28"
        />

        {/* Tilted inner UNO oval */}
        {card.value !== 'wild' && (
          <div
            aria-hidden="true"
            className={`pointer-events-none absolute w-[78%] h-[78%] rounded-[50%] border-[2.5px] -rotate-[26deg] ${
              isDarkFace
                ? 'border-white/75 bg-black/26'
                : cardStyle === 'gold'
                ? 'border-[#FEF08A]/90 bg-black/18'
                : 'border-white/90 bg-black/14'
            }`}
          />
        )}

        {/* Top-left corner index */}
        <div className="absolute top-1 left-1.5 flex flex-col items-center leading-none font-display font-bold drop-shadow-[0_1px_1px_rgba(0,0,0,0.45)]">
          <span
            className={
              corner.length >= 3
                ? 'text-[9px] sm:text-[11px] tracking-tight'
                : size === 'lg' || size === 'table'
                ? 'text-sm sm:text-base'
                : size === 'md' || size === 'hand'
                ? 'text-xs sm:text-sm'
                : 'text-[11px]'
            }
          >
            {corner}
          </span>
          {colorBlind && <span className="text-[10px] font-mono font-bold mt-0.5 leading-none">{palette.symbol}</span>}
        </div>

        {/* Center glyph */}
        <div className="relative z-10 flex items-center justify-center">
          <CenterSymbol card={card} size={size} isDarkSide={isDarkFace} />
        </div>

        {/* Bottom-right corner index */}
        <div className="absolute bottom-1 right-1.5 flex flex-col items-center leading-none font-display font-bold rotate-180 drop-shadow-[0_1px_1px_rgba(0,0,0,0.45)]">
          <span
            className={
              corner.length >= 3
                ? 'text-[9px] sm:text-[11px] tracking-tight'
                : size === 'lg' || size === 'table'
                ? 'text-sm sm:text-base'
                : size === 'md' || size === 'hand'
                ? 'text-xs sm:text-sm'
                : 'text-[11px]'
            }
          >
            {corner}
          </span>
          {colorBlind && <span className="text-[10px] font-mono font-bold mt-0.5 leading-none">{palette.symbol}</span>}
        </div>

        {/* Color-blind explicit color mark */}
        {colorBlind && size !== 'xs' && size !== 'sm' && size !== 'deck' && (
          <div className="absolute bottom-1 left-1.5 px-1 py-0.5 rounded bg-black/75 text-white text-[9px] font-mono font-bold tracking-tight">
            {palette.short}
          </div>
        )}
      </Wrapper>
    </div>
  );
};
