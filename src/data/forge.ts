/** Bonus forge (ROADMAP 3.6, revised in Phase 4b). */

export type ForgeStat = 'damage' | 'fireRate' | 'crit' | 'range';

export const FORGE_STATS: readonly ForgeStat[] = ['damage', 'fireRate', 'crit', 'range'];

export type ForgeTier = 0 | 1 | 2 | 3 | 4;

export interface TierDef {
  readonly name: string;
  readonly color: string;
  /** Base draw weight (percent). */
  readonly weight: number;
  /** Lucky tiers get their weight multiplied by luck. */
  readonly lucky: boolean;
}

export const FORGE_TIERS: readonly TierDef[] = [
  { name: 'Commun', color: '#b8b8b8', weight: 50, lucky: false },
  { name: 'Peu commun', color: '#4ade80', weight: 28, lucky: false },
  { name: 'Rare', color: '#4a9ee0', weight: 15, lucky: true },
  { name: 'Épique', color: '#b56cff', weight: 6, lucky: true },
  { name: 'Légendaire', color: '#ffb020', weight: 1, lucky: true },
];

export interface StatDef {
  readonly name: string;
  readonly icon: string;
  /** Bonus per tier. damage/fireRate/range: +fraction; crit: chance (0..1). */
  readonly values: readonly [number, number, number, number, number];
}

export const FORGE_STAT_DEFS: Record<ForgeStat, StatDef> = {
  damage: { name: 'Dégâts', icon: ':swords:', values: [0.05, 0.1, 0.16, 0.24, 0.35] },
  fireRate: { name: 'Cadence', icon: ':wind:', values: [0.05, 0.08, 0.12, 0.18, 0.25] },
  crit: { name: 'Critique', icon: ':burst:', values: [0.03, 0.06, 0.1, 0.15, 0.2] },
  range: { name: 'Portée', icon: ':target:', values: [0.05, 0.1, 0.15, 0.2, 0.3] },
};

export const FORGE = {
  /** First roll on a slot costs this fraction of the tower price. */
  baseCostFactor: 0.3,
  /** Each further roll on the same slot costs this much more. */
  costGrowth: 1.5,
  /** Prices are rounded to a multiple of this. */
  costRounding: 5,
  /** Each luck point multiplies the weight of the lucky tiers by this. */
  luckMultiplier: 1.5,
  /** Towers within this distance (cells) of a forge altar get +1 luck. */
  altarRadius: 2,
  altarLuck: 1,
  /** After this many rolls without Rare or better on a tower, the next one is at least Rare. */
  pityAfter: 5,
  /** Tier guaranteed by pity and by a fortune stone. */
  guaranteedTier: 2 as ForgeTier,
  /** A critical hit deals this many times the damage. */
  critMultiplier: 2,
  /** Tier that makes a tower "Forgée ★". */
  starTier: 4 as ForgeTier,
} as const;

/** Duration of the roll animation (seconds): spinning tiers, then the result. */
export const FORGE_ROLL_ANIM = {
  spin: 1.0,
  /** Time of the verdict (the better tier is applied). */
  revealAt: 1.1,
  /** How long the verdict stays on screen before the popup closes by itself. */
  hold: 1.4,
} as const;
