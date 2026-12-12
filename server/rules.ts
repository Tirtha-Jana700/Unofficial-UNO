import type { ActiveColor, Card, CardValue, FlipSide, GameMode, HouseRules } from '../src/shared/types.ts';

const LIGHT_SET = new Set<string>(['red', 'yellow', 'green', 'blue']);
const DARK_SET = new Set<string>(['pink', 'teal', 'orange', 'purple']);

export function isValidColorForSide(color: unknown, flipSide: FlipSide): color is ActiveColor {
  if (typeof color !== 'string') return false;
  return flipSide === 'dark' ? DARK_SET.has(color) : LIGHT_SET.has(color);
}

export function isValidColor(color: unknown): color is ActiveColor {
  return typeof color === 'string' && (LIGHT_SET.has(color) || DARK_SET.has(color));
}

/**
 * Draw penalty value for stackable draw cards.
 */
export function getDrawCardMagnitude(value: CardValue): number {
  switch (value) {
    case 'draw1':
      return 1;
    case 'draw2':
    case 'wild_draw2':
      return 2;
    case 'draw4':
    case 'wild4':
    case 'wild_rev4':
      return 4;
    case 'draw5':
      return 5;
    case 'wild6':
      return 6;
    case 'wild10':
      return 10;
    default:
      return 0;
  }
}

/**
 * Checks whether a card can legally be played on the current turn across Classic, No Mercy, and Flip.
 */
export function canPlayCard(
  card: Card,
  topCard: Card | null,
  activeColor: ActiveColor | null,
  pendingDrawCount: number,
  houseRules: HouseRules,
  gameMode: GameMode = 'classic'
): boolean {
  if (!topCard || !activeColor) return true;

  // Active draw stack handling
  if (pendingDrawCount > 0) {
    if (gameMode === 'no_mercy') {
      // No Mercy rule: stack any draw card with equal or higher draw value (+2 <= +4 <= +6 <= +10)
      const topMag = getDrawCardMagnitude(topCard.value);
      const cardMag = getDrawCardMagnitude(card.value);
      return cardMag > 0 && cardMag >= topMag;
    }

    if (!houseRules.stacking) return false;
    const topMag = getDrawCardMagnitude(topCard.value);
    const cardMag = getDrawCardMagnitude(card.value);
    if (topMag > 0 && cardMag >= topMag) {
      return true;
    }
    return false;
  }

  // Wild cards are always playable on your turn
  if (card.color === 'wild') return true;

  // Match active color or symbol/number
  if (card.color === activeColor) return true;
  if (card.value === topCard.value) return true;

  return false;
}

/**
 * Jump-In house rule: an exact match (same non-wild color and same value) can be played out of turn.
 */
export function canJumpIn(
  card: Card,
  topCard: Card | null,
  pendingDrawCount: number,
  hasPendingChallenge: boolean,
  hasPendingSwap: boolean,
  hasPendingStartWild: boolean,
  houseRules: HouseRules
): boolean {
  if (!houseRules.jumpIn) return false;
  if (!topCard) return false;
  if (pendingDrawCount > 0 || hasPendingChallenge || hasPendingSwap || hasPendingStartWild) {
    return false;
  }
  if (card.color === 'wild' || topCard.color === 'wild') return false;
  return card.color === topCard.color && card.value === topCard.value;
}

/**
 * Checks whether a player holds any card matching the given active color (used for Wild Draw Four Challenge).
 */
export function handHasMatchingColor(hand: Card[], color: ActiveColor, excludeCardId?: string): boolean {
  return hand.some((c) => c.id !== excludeCardId && c.color === color);
}

/**
 * Computes next player index in the circular player ring (skipping inactive players who left or were eliminated).
 */
export function getNextIndex(
  currentIndex: number,
  direction: 1 | -1,
  totalPlayers: number,
  steps = 1,
  isInactive?: (idx: number) => boolean
): number {
  if (totalPlayers <= 0) return 0;
  let idx = currentIndex;
  let moved = 0;
  let guard = 0;
  const maxGuard = totalPlayers * (steps + 2);
  while (moved < steps && guard < maxGuard) {
    idx = (((idx + direction) % totalPlayers) + totalPlayers) % totalPlayers;
    if (!isInactive || !isInactive(idx)) {
      moved++;
    }
    guard++;
  }
  return idx;
}
