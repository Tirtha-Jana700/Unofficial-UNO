import { randomHex, randomInt } from './crypto.ts';
import type { Card, CardFace, CardValue, DarkColor, GameMode, LightColor } from '../src/shared/types.ts';

const LIGHT_COLORS: LightColor[] = ['red', 'yellow', 'green', 'blue'];
const DARK_COLORS: DarkColor[] = ['pink', 'teal', 'orange', 'purple'];
const NUMBER_VALUES_1_9: CardValue[] = ['1', '2', '3', '4', '5', '6', '7', '8', '9'];
const CLASSIC_ACTIONS: CardValue[] = ['skip', 'reverse', 'draw2'];

function makeIdGenerator() {
  let seq = 0;
  return () => `c_${Date.now().toString(36)}_${(++seq).toString(36)}_${randomHex(2)}`;
}

/**
 * Official 108-card Classic UNO deck.
 */
export function createClassicDeck(): Card[] {
  const deck: Card[] = [];
  const nextId = makeIdGenerator();

  for (const color of LIGHT_COLORS) {
    deck.push({ id: nextId(), color, value: '0' });
    for (const val of NUMBER_VALUES_1_9) {
      deck.push({ id: nextId(), color, value: val });
      deck.push({ id: nextId(), color, value: val });
    }
    for (const action of CLASSIC_ACTIONS) {
      deck.push({ id: nextId(), color, value: action });
      deck.push({ id: nextId(), color, value: action });
    }
  }

  for (let i = 0; i < 4; i++) {
    deck.push({ id: nextId(), color: 'wild', value: 'wild' });
    deck.push({ id: nextId(), color: 'wild', value: 'wild4' });
  }

  return shuffleDeck(deck);
}

/**
 * UNO Show 'Em No Mercy deck (168 cards):
 * - 0-9 (two of each 0-9 per color = 80), Skip (3/color = 12), Reverse (3/color = 12),
 *   Draw 2 (3/color = 12), Discard All (3/color = 12), Draw 4 colored (2/color = 8),
 *   Skip Everyone (2/color = 8) => 144 colored cards
 * - Wilds (24): 8 Wild Reverse Draw 4, 4 Wild Draw 6, 4 Wild Draw 10, 8 Wild Color Roulette
 * - Total = 168 cards
 */
export function createNoMercyDeck(): Card[] {
  const deck: Card[] = [];
  const nextId = makeIdGenerator();

  for (const color of LIGHT_COLORS) {
    deck.push({ id: nextId(), color, value: '0' });
    deck.push({ id: nextId(), color, value: '0' });
    for (const val of NUMBER_VALUES_1_9) {
      deck.push({ id: nextId(), color, value: val });
      deck.push({ id: nextId(), color, value: val });
    }
    for (let i = 0; i < 2; i++) {
      deck.push({ id: nextId(), color, value: 'skip_all' });
      deck.push({ id: nextId(), color, value: 'draw4' });
    }
    for (let i = 0; i < 3; i++) {
      deck.push({ id: nextId(), color, value: 'skip' });
      deck.push({ id: nextId(), color, value: 'reverse' });
      deck.push({ id: nextId(), color, value: 'draw2' });
      deck.push({ id: nextId(), color, value: 'discard_all' });
    }
  }

  for (let i = 0; i < 8; i++) {
    deck.push({ id: nextId(), color: 'wild', value: 'wild_rev4' });
    deck.push({ id: nextId(), color: 'wild', value: 'wild_roulette' });
  }
  for (let i = 0; i < 4; i++) {
    deck.push({ id: nextId(), color: 'wild', value: 'wild6' });
    deck.push({ id: nextId(), color: 'wild', value: 'wild10' });
  }

  return shuffleDeck(deck);
}

/**
 * Official 112-card double-sided UNO Flip! deck:
 * - Light faces: 1-9 (2 each), Draw 1 (2), Skip (2), Reverse (2), Flip (2) per Light color + 4 Wild + 4 Wild Draw 2
 * - Dark faces: 1-9 (2 each), Draw 5 (2), Skip Everyone (2), Reverse (2), Flip (2) per Dark color + 4 Wild + 4 Wild Draw Color
 * Each Light face is randomly paired with a Dark face so flipping changes every card in hands & piles!
 */
export function createFlipDeck(): Card[] {
  const lightFaces: CardFace[] = [];
  const darkFaces: CardFace[] = [];

  for (const color of LIGHT_COLORS) {
    for (const val of NUMBER_VALUES_1_9) {
      lightFaces.push({ color, value: val }, { color, value: val });
    }
    for (let i = 0; i < 2; i++) {
      lightFaces.push(
        { color, value: 'draw1' },
        { color, value: 'skip' },
        { color, value: 'reverse' },
        { color, value: 'flip' }
      );
    }
  }
  for (let i = 0; i < 4; i++) {
    lightFaces.push({ color: 'wild', value: 'wild' });
    lightFaces.push({ color: 'wild', value: 'wild_draw2' });
  }

  for (const color of DARK_COLORS) {
    for (const val of NUMBER_VALUES_1_9) {
      darkFaces.push({ color, value: val }, { color, value: val });
    }
    for (let i = 0; i < 2; i++) {
      darkFaces.push(
        { color, value: 'draw5' },
        { color, value: 'skip_all' },
        { color, value: 'reverse' },
        { color, value: 'flip' }
      );
    }
  }
  for (let i = 0; i < 4; i++) {
    darkFaces.push({ color: 'wild', value: 'wild' });
    darkFaces.push({ color: 'wild', value: 'wild_draw_color' });
  }

  const shuffledDark = shuffleDeck(darkFaces);
  const nextId = makeIdGenerator();
  const deck: Card[] = lightFaces.map((light, idx) => {
    const dark = shuffledDark[idx];
    return {
      id: nextId(),
      color: light.color,
      value: light.value,
      backColor: dark.color,
      backValue: dark.value,
    };
  });

  return shuffleDeck(deck);
}

export function createDeckForMode(mode: GameMode): Card[] {
  if (mode === 'no_mercy') return createNoMercyDeck();
  if (mode === 'flip') return createFlipDeck();
  return createClassicDeck();
}

export function createOfficialDeck(): Card[] {
  return createClassicDeck();
}

/**
 * Flips a double-sided card between Light and Dark faces.
 */
export function flipCardFace(card: Card): Card {
  if (!card.backColor || !card.backValue) return card;
  return {
    id: card.id,
    color: card.backColor,
    value: card.backValue,
    backColor: card.color,
    backValue: card.value,
  };
}

/**
 * Cryptographically unbiased Fisher-Yates shuffle.
 */
export function shuffleDeck<T>(items: T[]): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = randomInt(0, i + 1);
    const tmp = arr[i];
    arr[i] = arr[j];
    arr[j] = tmp;
  }
  return arr;
}

/**
 * Official Mattel UNO card point values per game mode:
 * - Classic UNO (42003): 0–9 face, Skip/Reverse/Draw Two = 20, Wild/Wild+4 = 50
 * - UNO No Mercy (HVW18): 0–9 face, Skip/Reverse/Draw 2/Draw 4/Discard All/Skip Everyone = 20, all Wilds = 50 (+250 Mercy KO bonus handled in room scoring)
 * - UNO Flip! (GDR44): 1–9 face, Draw One = 10, Draw Five/Reverse/Skip/Flip = 20, Skip Everyone = 30, Wild = 40, Wild Draw Two = 50, Wild Draw Color = 60
 */
export function getCardPoints(card: Card, mode: GameMode = 'classic'): number {
  if (mode === 'flip') {
    switch (card.value) {
      case 'draw1':
        return 10;
      case 'draw5':
      case 'reverse':
      case 'skip':
      case 'flip':
        return 20;
      case 'skip_all':
        return 30;
      case 'wild':
        return 40;
      case 'wild_draw2':
        return 50;
      case 'wild_draw_color':
        return 60;
      default:
        return parseInt(card.value, 10) || 0;
    }
  }

  if (mode === 'no_mercy') {
    switch (card.value) {
      case 'skip':
      case 'reverse':
      case 'draw2':
      case 'draw4':
      case 'discard_all':
      case 'skip_all':
        return 20;
      case 'wild':
      case 'wild_rev4':
      case 'wild6':
      case 'wild10':
      case 'wild_roulette':
        return 50;
      default:
        return parseInt(card.value, 10) || 0;
    }
  }

  // Classic UNO
  switch (card.value) {
    case 'wild':
    case 'wild4':
      return 50;
    case 'skip':
    case 'reverse':
    case 'draw2':
      return 20;
    default:
      return parseInt(card.value, 10) || 0;
  }
}

export function sumHandPoints(hand: Card[], mode: GameMode = 'classic'): number {
  return hand.reduce((total, c) => total + getCardPoints(c, mode), 0);
}
