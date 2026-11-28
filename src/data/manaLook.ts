/** Look of mana sources, extractors and mines (render only, Phases 11 and 12). */
export const MANA_LOOK = {
  rock: 0x4a4460,
  crystal: 0x8a7aff,
  crystalGlow: 0x3a20b0,
  /** Crystals of a mana source: angle around the cell centre, distance, height offset. */
  crystals: [
    { angle: 0.3, dist: 0.05, y: 0.02 },
    { angle: 2.4, dist: 0.2, y: -0.06 },
    { angle: 4.3, dist: 0.18, y: -0.08 },
  ],
  /** Extractor: stone base, wooden frame, glowing orb that pulses. */
  extractorStone: 0x6a6470,
  extractorWood: 0x6a4424,
  orb: 0xa08cff,
  orbEmissive: 0x5a3ad0,
  /** Pulse of the orb (speed in rad/s, bob height in world units). */
  orbPulseSpeed: 2.4,
  orbBob: 0.06,
  /** Point light above each extractor. */
  lightIntensity: 1.6,
  lightDistance: 3,
  /** Orb glow scale while the magic towers are starved of mana (the orb flickers). */
  starvedFlicker: 0.35,
} as const;

/** Look of the gold mine levels (index = level - 1). */
export const MINE_LOOK = {
  /** Hut size multiplier per level. */
  scale: [1, 1.15, 1.3] as readonly number[],
  /** Gold carts next to the hut per level. */
  carts: [0, 1, 2] as readonly number[],
  /** Gold piles per level. */
  piles: [1, 2, 3] as readonly number[],
  /** Unstable vein: cracks glow red and the hut shakes a little. */
  unstableColor: 0xff4a2a,
  unstableShake: 0.015,
} as const;
