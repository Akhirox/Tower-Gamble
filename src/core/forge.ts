import {
  FORGE,
  FORGE_STAT_DEFS,
  FORGE_STATS,
  FORGE_TIERS,
  type ForgeStat,
  type ForgeTier,
} from '../data/forge';
import type { RandomStream } from './rng';

/** One bonus slot of a tower: current tier (null = never kept) and rolls done so far. */
export interface ForgeSlot {
  tier: ForgeTier | null;
  /** Paid rolls on this slot (drives the price). */
  rolls: number;
}

export type ForgeSlots = Record<ForgeStat, ForgeSlot>;

export function emptyForgeSlots(): ForgeSlots {
  return {
    damage: { tier: null, rolls: 0 },
    fireRate: { tier: null, rolls: 0 },
    crit: { tier: null, rolls: 0 },
    range: { tier: null, rolls: 0 },
  };
}

/** Bonus value of a slot at a tier (0 when empty). */
export function statValue(stat: ForgeStat, tier: ForgeTier | null): number {
  return tier === null ? 0 : FORGE_STAT_DEFS[stat].values[tier];
}

/** Total bonuses of a tower's slots. */
export function forgeBonuses(slots: ForgeSlots): Record<ForgeStat, number> {
  const out = { damage: 0, fireRate: 0, crit: 0, range: 0 } as Record<ForgeStat, number>;
  for (const stat of FORGE_STATS) out[stat] = statValue(stat, slots[stat].tier);
  return out;
}

/** Price of the next paid roll on a slot. */
export function rollCost(towerPrice: number, rolls: number): number {
  const raw = towerPrice * FORGE.baseCostFactor * Math.pow(FORGE.costGrowth, rolls);
  return Math.max(FORGE.costRounding, Math.round(raw / FORGE.costRounding) * FORGE.costRounding);
}

/** What changes the odds of a roll. */
export interface RollContext {
  /** Luck points (altar nearby, relic…). */
  readonly luck: number;
  /** Lowest tier this roll can give (pity, fortune stone, relic). */
  readonly minTier: ForgeTier;
}

/** Probability of each tier (sums to 1), with luck and the minimum tier applied. */
export function tierOdds(ctx: RollContext): number[] {
  const weights = FORGE_TIERS.map((t, i) => {
    if (i < ctx.minTier) return 0;
    return t.weight * (t.lucky ? Math.pow(FORGE.luckMultiplier, ctx.luck) : 1);
  });
  const total = weights.reduce((a, b) => a + b, 0);
  return weights.map((w) => w / total);
}

export function rollTier(ctx: RollContext, rng: RandomStream): ForgeTier {
  const odds = tierOdds(ctx);
  return rng.weighted(odds.map((weight, i) => ({ item: i as ForgeTier, weight })));
}
