/**
 * Soldiers of the Barracks (Phase 14). A barracks keeps its soldiers on a rally point (a
 * path cell within its range). They walk up the path toward the portals to meet the enemies,
 * at most `leash` cells (along the path) from the rally point, and fight in melee.
 *
 * - A soldier in contact with an enemy BLOCKS it: the enemy stops walking and hits back.
 *   One soldier blocks one enemy; extra enemies walk past (a free soldier may help a
 *   comrade's fight without blocking anything).
 * - Leaping toads keep leaping: a leap carries them out of the fight (they jump over).
 * - Some enemies can only be held a few seconds (bosses) or not at all (the Ram): see
 *   EnemyDef.maxBlock. After breaking free they can't be blocked again for `breakFreeImmunity`.
 * - A dead soldier never comes back (Tower.fallen). Between two waves the survivors are
 *   back at full health.
 *
 * No randomness here, except the forge crit of a soldier's hit (combat stream).
 */
export const SOLDIERS = {
  /** Walking speed (cells per second). */
  speed: 1.6,
  /** Distance (cells) at which a soldier and an enemy are in contact. */
  reach: 0.45,
  /** How far up the path (toward the portals) soldiers go from their rally point (cells). */
  leash: 2,
  /** How far an enemy may be past the rally point (toward the castle) and still be chased. */
  chaseBehind: 0.6,
  /**
   * Standing spots around the rally point, one per soldier (cells, grid axes). A barracks
   * never has more soldiers than spots.
   */
  posts: [
    { dx: 0, dz: 0 },
    { dx: 0.32, dz: 0.24 },
    { dx: -0.32, dz: 0.24 },
    { dx: 0, dz: -0.34 },
    { dx: 0.34, dz: -0.3 },
  ] as readonly { readonly dx: number; readonly dz: number }[],
  /** Seconds an enemy that broke free (boss) can't be blocked again. */
  breakFreeImmunity: 4,
  /** Enemy melee damage grows with the waves like this: x (1 + perWave * (wave - 1)). */
  enemyMeleePerWave: 0.04,
  /** Seconds between two melee hits of an enemy when its data does not say. */
  enemyMeleeEvery: 1,
  /** Seconds of the sword swing animation (render only, kept here with the timings). */
  swingSeconds: 0.35,
} as const;
