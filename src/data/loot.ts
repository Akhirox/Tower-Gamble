/** Goblin Treasurer and chest loot (ROADMAP 3.7). */

export const TREASURER = {
  /** First wave where it may appear. */
  fromWave: 2,
  /** Chance per wave (x2 with the Clover relic). */
  chance: 0.08,
} as const;

export type LootKind = 'gold' | 'tokens' | 'stone' | 'relic' | 'jackpot';

export interface LootDef {
  readonly name: string;
  readonly icon: string;
  /** Percent. */
  readonly weight: number;
}

export const LOOT_TABLE: Record<LootKind, LootDef> = {
  gold: { name: 'Or', icon: ':coin:', weight: 45 },
  tokens: { name: '2 Jetons de forge', icon: ':hammer:', weight: 25 },
  stone: { name: 'Pierre de fortune', icon: ':gem:', weight: 12 },
  relic: { name: 'Relique', icon: ':urn:', weight: 15 },
  jackpot: { name: 'JACKPOT', icon: ':crown:', weight: 3 },
};

export const LOOT_ORDER: readonly LootKind[] = ['gold', 'tokens', 'stone', 'relic', 'jackpot'];

export const LOOT_RULES = {
  /** Gold reward: base + perWave * wave. */
  goldBase: 100,
  goldPerWave: 20,
  tokens: 2,
  /** Jackpot: gold x this, plus a relic. */
  jackpotGoldMult: 5,
  /** When every relic is already owned, a relic reward becomes gold x this instead. */
  noRelicGoldMult: 2,
} as const;

/** Duration of the chest roulette (seconds). */
export const CHEST_ANIM = {
  spin: 1.3,
  revealAt: 1.4,
  /** Closes by itself after this time. */
  duration: 3.4,
} as const;
