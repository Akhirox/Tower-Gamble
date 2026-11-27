import { SLOT_SYMBOL_DEFS, SLOT_SYMBOLS, SLOTS, type SlotSymbol } from '../data/slots';
import type { RandomStream } from './rng';

export type SlotOutcomeKind =
  | 'tripleCoin'
  | 'tripleHammer'
  | 'tripleBolt'
  | 'tripleGem'
  | 'tripleSkull'
  | 'pairHammer'
  | 'pairGold'
  | 'nothing';

/** What a spin pays. Gold is the total given back (including the stake when relevant). */
export interface SlotOutcome {
  readonly kind: SlotOutcomeKind;
  readonly gold: number;
  readonly tokens: number;
  readonly relic: boolean;
  readonly fireRateBuff: boolean;
  readonly curse: boolean;
}

export function rollSymbol(rng: RandomStream): SlotSymbol {
  return rng.weighted(SLOT_SYMBOLS.map((s) => ({ item: s, weight: SLOT_SYMBOL_DEFS[s].weight })));
}

export function spinCost(nextWave: number): number {
  return SLOTS.costBase + SLOTS.costPerWave * nextWave;
}

const NOTHING = { gold: 0, tokens: 0, relic: false, fireRateBuff: false, curse: false };

/** Pays a combination (ROADMAP 3.9). */
export function evaluateSpin(reels: readonly SlotSymbol[], stake: number): SlotOutcome {
  const [a, b, c] = reels;
  if (a === b && b === c) {
    switch (a) {
      case 'coin':
        return { ...NOTHING, kind: 'tripleCoin', gold: Math.round(stake * SLOTS.tripleCoinMult) };
      case 'hammer':
        return { ...NOTHING, kind: 'tripleHammer', tokens: SLOTS.tripleHammerTokens };
      case 'bolt':
        return { ...NOTHING, kind: 'tripleBolt', fireRateBuff: true };
      case 'gem':
        return { ...NOTHING, kind: 'tripleGem', gold: stake, relic: true };
      case 'skull':
        return { ...NOTHING, kind: 'tripleSkull', curse: true };
    }
  }
  const pair = a === b || a === c ? a : b === c ? b : undefined;
  if (pair && pair !== 'skull') {
    if (pair === 'hammer')
      return { ...NOTHING, kind: 'pairHammer', tokens: SLOTS.pairHammerTokens };
    return { ...NOTHING, kind: 'pairGold', gold: Math.round(stake * SLOTS.pairGoldMult) };
  }
  return { ...NOTHING, kind: 'nothing' };
}

/**
 * Exact expected gold return per gold staked (e.g. 0.85 = -15 %), by enumerating the
 * 5 x 5 x 5 combinations with their probabilities.
 */
export function expectedGoldReturn(): number {
  const total = SLOT_SYMBOLS.reduce((s, x) => s + SLOT_SYMBOL_DEFS[x].weight, 0);
  const p = (s: SlotSymbol) => SLOT_SYMBOL_DEFS[s].weight / total;
  let ev = 0;
  for (const a of SLOT_SYMBOLS) {
    for (const b of SLOT_SYMBOLS) {
      for (const c of SLOT_SYMBOLS) {
        ev += p(a) * p(b) * p(c) * evaluateSpin([a, b, c], 1000).gold;
      }
    }
  }
  return ev / 1000;
}
