/** Risky forge (ROADMAP 3.6). */
export const FORGE = {
  /** Forge price = this fraction of the normal upgrade price. */
  costFactor: 0.5,
  /** Base success chance for the level being forged (1, 2, 3). */
  successByLevel: [0.8, 0.6, 0.4] as readonly number[],
  /** Share of ALL attempts that are critical successes (part of the success chance). */
  critChance: 0.05,
  /** Each failure on a tower adds this to its next attempt (reset on success). */
  pityPerFail: 0.1,
  /** Damage bonus of a "Forgée ★" tower (once per tower). */
  starDamageBonus: 0.15,
  /** Towers within this distance (cells) of a forge altar get the altar bonus. */
  altarRadius: 2,
  altarBonus: 0.1,
  /** The success chance can't go above this. */
  maxChance: 1,
} as const;

/** Duration of the anvil animation, in seconds (3 hammer hits, then the result). */
export const ANVIL = {
  hits: [0.22, 0.52, 0.82] as readonly number[],
  resultAt: 1.05,
  /** Total time on screen. */
  duration: 1.9,
} as const;
