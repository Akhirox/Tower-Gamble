/** Slot machine of the Casino (ROADMAP 3.9, formerly the "Roue du Chaman"). Entirely optional. */

export type SlotSymbol = 'coin' | 'hammer' | 'bolt' | 'gem' | 'skull';

export const SLOT_SYMBOLS: readonly SlotSymbol[] = ['coin', 'hammer', 'bolt', 'gem', 'skull'];

export const SLOT_SYMBOL_DEFS: Record<SlotSymbol, { icon: string; name: string; weight: number }> =
  {
    coin: { icon: ':coin:', name: 'Pièce', weight: 35 },
    hammer: { icon: ':hammer:', name: 'Marteau', weight: 25 },
    bolt: { icon: ':bolt:', name: 'Éclair', weight: 15 },
    gem: { icon: ':gem:', name: 'Gemme', weight: 10 },
    skull: { icon: ':skull:', name: 'Crâne', weight: 15 },
  };

export const SLOTS = {
  /** Spin price: base + perWave * (next wave number). */
  costBase: 40,
  costPerWave: 10,
  /** Spins allowed per preparation. */
  maxSpinsPerPrep: 2,
  /**
   * Payouts. Tuned so the expected gold return is about -15 % of the stake (the roadmap's
   * x4 / x1.2 gave -44 %), the rest of the value coming from tokens, buffs and relics.
   */
  tripleCoinMult: 7,
  tripleHammerTokens: 3,
  pairHammerTokens: 1,
  /** Two identical symbols (not skulls, not hammers): stake back x this. */
  pairGoldMult: 1.7,
  /** Three lightning bolts: every tower gets this fire-rate multiplier next wave. */
  boltFireRateMult: 1.25,
  /** Three skulls: next wave has this many more enemies, and their gold is doubled. */
  curseEnemyMult: 1.3,
  curseGoldMult: 2,
} as const;

/** Reel animation (seconds). */
export const SLOT_ANIM = {
  /** Each reel stops this long after the previous one. */
  stopEvery: 0.55,
  /** Extra time for the third reel when the first two match (near miss suspense). */
  nearMissExtra: 0.9,
  firstStop: 0.6,
} as const;
