import type React from 'react';

export type BoardMaterial = 'felt' | 'wood' | 'iron' | 'marble' | 'carbon';
export type CardStyle = 'classic' | 'midnight' | 'gold' | 'neon';
export type CardBackTheme = 'classic_red' | 'royal_blue' | 'emerald' | 'obsidian_gold' | 'amethyst';

export interface TableCustomization {
  boardMaterial: BoardMaterial;
  boardColor: string;
  cardStyle: CardStyle;
  cardBack: CardBackTheme;
}

export const DEFAULT_CUSTOMIZATION: TableCustomization = {
  boardMaterial: 'felt',
  boardColor: '#0F2922',
  cardStyle: 'classic',
  cardBack: 'classic_red',
};

export const BOARD_MATERIALS: Array<{ id: BoardMaterial; label: string; desc: string }> = [
  { id: 'felt', label: 'Velvet Felt', desc: 'Classic casino cloth' },
  { id: 'wood', label: 'Hardwood', desc: 'Polished oak grain' },
  { id: 'iron', label: 'Brushed Iron', desc: 'Forged steel finish' },
  { id: 'marble', label: 'Stone Marble', desc: 'Veined luxury slate' },
  { id: 'carbon', label: 'Carbon Fiber', desc: 'Woven dark matte' },
];

export const BOARD_COLOR_SWATCHES: Array<{ name: string; hex: string }> = [
  { name: 'Casino Emerald', hex: '#0F2922' },
  { name: 'Midnight Navy', hex: '#0E1F38' },
  { name: 'Walnut Brown', hex: '#3B2314' },
  { name: 'Forged Iron', hex: '#262C36' },
  { name: 'Crimson Velvet', hex: '#381219' },
  { name: 'Royal Plum', hex: '#26143B' },
  { name: 'Deep Teal', hex: '#0D2D33' },
  { name: 'Obsidian Gold', hex: '#292214' },
];

export const CARD_STYLES: Array<{ id: CardStyle; label: string; desc: string }> = [
  { id: 'classic', label: 'Classic White', desc: 'Crisp official white frame' },
  { id: 'midnight', label: 'Midnight Trim', desc: 'Obsidian rim & silver edge' },
  { id: 'gold', label: 'Gold Foil', desc: 'Brushed luxury gold border' },
  { id: 'neon', label: 'Neon Pulse', desc: 'Bright luminous edge glow' },
];

export const CARD_BACK_THEMES: Record<
  CardBackTheme,
  {
    label: string;
    outerBg: string;
    border: string;
    ovalBg: string;
    ovalBorder: string;
    textColor: string;
    swatch: string;
  }
> = {
  classic_red: {
    label: 'Classic Red',
    outerBg: 'linear-gradient(145deg, #1C222D 0%, #111620 55%, #090C12 100%)',
    border: 'rgba(255,255,255,0.94)',
    ovalBg: 'linear-gradient(145deg, #E62E00 0%, #B31C00 100%)',
    ovalBorder: 'rgba(255,255,255,0.9)',
    textColor: '#FDE047',
    swatch: '#D72600',
  },
  royal_blue: {
    label: 'Royal Cobalt',
    outerBg: 'linear-gradient(145deg, #10213D 0%, #091326 60%, #050B16 100%)',
    border: 'rgba(191,219,254,0.92)',
    ovalBg: 'linear-gradient(145deg, #1D4ED8 0%, #0956BF 100%)',
    ovalBorder: 'rgba(219,234,254,0.9)',
    textColor: '#F8FAFC',
    swatch: '#1D4ED8',
  },
  emerald: {
    label: 'Emerald Gold',
    outerBg: 'linear-gradient(145deg, #0D291E 0%, #081A13 60%, #040E0A 100%)',
    border: 'rgba(253,224,71,0.88)',
    ovalBg: 'linear-gradient(145deg, #15803D 0%, #065F46 100%)',
    ovalBorder: 'rgba(253,224,71,0.85)',
    textColor: '#FDE047',
    swatch: '#15803D',
  },
  obsidian_gold: {
    label: 'Obsidian Gold',
    outerBg: 'linear-gradient(145deg, #18181B 0%, #09090B 65%, #000000 100%)',
    border: 'rgba(245,197,66,0.95)',
    ovalBg: 'linear-gradient(145deg, #B45309 0%, #78350F 100%)',
    ovalBorder: 'rgba(253,224,71,0.92)',
    textColor: '#FEF08A',
    swatch: '#D97706',
  },
  amethyst: {
    label: 'Amethyst Glow',
    outerBg: 'linear-gradient(145deg, #25133D 0%, #150B26 60%, #0B0516 100%)',
    border: 'rgba(233,213,255,0.9)',
    ovalBg: 'linear-gradient(145deg, #9333EA 0%, #DB2777 100%)',
    ovalBorder: 'rgba(255,255,255,0.88)',
    textColor: '#FFFFFF',
    swatch: '#9333EA',
  },
};

const STORAGE_KEY = 'uno_arena_customization_v1';

export function loadCustomization(): TableCustomization {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_CUSTOMIZATION };
    const parsed = JSON.parse(raw) as Partial<TableCustomization>;
    const validMaterial = BOARD_MATERIALS.some((m) => m.id === parsed.boardMaterial)
      ? (parsed.boardMaterial as BoardMaterial)
      : DEFAULT_CUSTOMIZATION.boardMaterial;
    const validStyle = CARD_STYLES.some((s) => s.id === parsed.cardStyle)
      ? (parsed.cardStyle as CardStyle)
      : DEFAULT_CUSTOMIZATION.cardStyle;
    const validBack =
      parsed.cardBack && parsed.cardBack in CARD_BACK_THEMES
        ? (parsed.cardBack as CardBackTheme)
        : DEFAULT_CUSTOMIZATION.cardBack;
    const validColor =
      typeof parsed.boardColor === 'string' && /^#[0-9A-Fa-f]{6}$/.test(parsed.boardColor)
        ? parsed.boardColor
        : DEFAULT_CUSTOMIZATION.boardColor;
    return {
      boardMaterial: validMaterial,
      boardColor: validColor,
      cardStyle: validStyle,
      cardBack: validBack,
    };
  } catch {
    return { ...DEFAULT_CUSTOMIZATION };
  }
}

export function saveCustomization(value: TableCustomization): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(value));
  } catch {
    // Ignore storage quota errors
  }
}

/**
 * Generates rich layered CSS surface textures for Felt, Wood, Iron, Marble, and Carbon
 * combined smoothly with the user's chosen board color.
 */
export function getBoardSurfaceStyle(
  material: BoardMaterial,
  boardColor: string,
  isDarkSide = false
): React.CSSProperties {
  const baseColor = isDarkSide ? '#180E2E' : boardColor;

  switch (material) {
    case 'wood':
      return {
        backgroundColor: baseColor,
        backgroundImage: [
          'radial-gradient(ellipse at 50% 45%, rgba(255,255,255,0.12) 0%, rgba(0,0,0,0.45) 70%, rgba(0,0,0,0.82) 100%)',
          'repeating-linear-gradient(90deg, rgba(255,255,255,0.035) 0px, rgba(255,255,255,0.035) 2px, transparent 2px, transparent 18px)',
          'repeating-linear-gradient(2deg, rgba(0,0,0,0.18) 0px, rgba(0,0,0,0.18) 3px, rgba(255,220,175,0.04) 3px, rgba(255,220,175,0.04) 9px, transparent 9px, transparent 24px)',
          'repeating-linear-gradient(-1deg, rgba(0,0,0,0.12) 0px, transparent 6px, rgba(255,255,255,0.025) 14px, transparent 28px)',
        ].join(', '),
      };
    case 'iron':
      return {
        backgroundColor: baseColor,
        backgroundImage: [
          'radial-gradient(circle at 50% 35%, rgba(255,255,255,0.2) 0%, rgba(15,23,42,0.45) 55%, rgba(3,7,18,0.88) 100%)',
          'linear-gradient(135deg, rgba(255,255,255,0.14) 0%, transparent 32%, rgba(255,255,255,0.08) 54%, transparent 72%, rgba(0,0,0,0.35) 100%)',
          'repeating-linear-gradient(0deg, rgba(255,255,255,0.04) 0px, rgba(255,255,255,0.04) 1px, rgba(0,0,0,0.1) 1px, rgba(0,0,0,0.1) 3px)',
        ].join(', '),
      };
    case 'marble':
      return {
        backgroundColor: baseColor,
        backgroundImage: [
          'radial-gradient(ellipse at 50% 45%, rgba(255,255,255,0.14) 0%, rgba(0,0,0,0.42) 65%, rgba(0,0,0,0.84) 100%)',
          'linear-gradient(118deg, transparent 20%, rgba(255,255,255,0.12) 22%, transparent 25%, transparent 62%, rgba(255,255,255,0.08) 64%, transparent 67%)',
          'linear-gradient(42deg, transparent 35%, rgba(255,255,255,0.09) 37%, transparent 40%, transparent 75%, rgba(0,0,0,0.28) 78%, transparent 82%)',
          'radial-gradient(circle at 22% 28%, rgba(255,255,255,0.09) 0%, transparent 45%)',
        ].join(', '),
      };
    case 'carbon':
      return {
        backgroundColor: baseColor,
        backgroundImage: [
          'radial-gradient(circle at 50% 45%, rgba(255,255,255,0.1) 0%, rgba(0,0,0,0.45) 60%, rgba(0,0,0,0.88) 100%)',
          'repeating-linear-gradient(45deg, rgba(255,255,255,0.05) 0px, rgba(255,255,255,0.05) 4px, transparent 4px, transparent 8px)',
          'repeating-linear-gradient(-45deg, rgba(0,0,0,0.28) 0px, rgba(0,0,0,0.28) 4px, transparent 4px, transparent 8px)',
        ].join(', '),
      };
    case 'felt':
    default:
      return {
        backgroundColor: baseColor,
        backgroundImage: [
          'radial-gradient(circle at 50% 44%, rgba(255,255,255,0.14) 0%, rgba(0,0,0,0.42) 58%, rgba(0,0,0,0.86) 100%)',
          'repeating-radial-gradient(circle at 0 0, rgba(255,255,255,0.025) 0, rgba(0,0,0,0.04) 2px, transparent 4px)',
        ].join(', '),
      };
  }
}
