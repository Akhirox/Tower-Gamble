import { MANA } from '../data/mana';
import { MINE } from '../data/tiles';
import type { TowerId } from '../data/towers';

/** Mana and gold mine rules (Phases 11 and 12). Pure functions, no state. */

/** A mine built on a gold vein. */
export interface Mine {
  readonly x: number;
  readonly z: number;
  /** 1..MINE max level. */
  level: number;
  /** « Filon instable »: more gold, may collapse after each wave. */
  unstable: boolean;
}

/** Highest mine level. */
export const MINE_MAX_LEVEL = 1 + MINE.upgrades.length;

/** Gold a mine pays at the end of a wave (unstable vein included). */
export function mineIncome(level: number, unstable = false): number {
  const base = level <= 1 ? MINE.goldPerWave : (MINE.upgrades[level - 2]?.goldPerWave ?? 0);
  return unstable ? Math.round(base * MINE.unstable.goldMult) : base;
}

/** Price to bring a mine from `level` to the next one (Infinity at the top). */
export function mineUpgradeCost(level: number): number {
  return MINE.upgrades[level - 1]?.cost ?? Infinity;
}

/** Mana consumed per second of wave by a tower (0 = not a magic tower). */
export function manaUpkeep(type: TowerId): number {
  return MANA.upkeep[type];
}

export function isMagicTower(type: TowerId): boolean {
  return manaUpkeep(type) > 0;
}

/**
 * Share of their fire rate the magic towers keep: supply / demand, never above 1 and never
 * below MANA.minEfficiency. No demand = full efficiency.
 */
export function manaEfficiency(supply: number, demand: number): number {
  if (demand <= 0) return 1;
  return Math.min(1, Math.max(MANA.minEfficiency, supply / demand));
}

/**
 * One step of the mana pool: the reserve plus this step's production pays the towers'
 * consumption. Returns the efficiency of the step and the reserve left (capped).
 */
export function stepMana(
  reserve: number,
  production: number,
  demand: number,
  dt: number,
  cap: number = MANA.reserve,
): { efficiency: number; reserve: number } {
  const available = reserve + production * dt;
  const need = demand * dt;
  if (available >= need) return { efficiency: 1, reserve: Math.min(cap, available - need) };
  return { efficiency: manaEfficiency(available, need), reserve: 0 };
}
