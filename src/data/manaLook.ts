/** Look of mana sources, extractors and mines (render only, Phases 11 and 12). */
export const MANA_LOOK = {
  /** Mana source: a stone basin full of glowing blue liquid, with drops rising from it. */
  rock: 0x5a5e6e,
  liquid: 0x3aa0ff,
  liquidGlow: 0x0a46c0,
  /** Drops floating above the basin: angle around the centre, distance, height. */
  drops: [
    { angle: 0.6, dist: 0.08, y: 0.32 },
    { angle: 3.3, dist: 0.12, y: 0.48 },
  ],
  /** Extractor: stone base, wooden frame, glowing orb that pulses. */
  extractorStone: 0x6a6470,
  extractorWood: 0x6a4424,
  orb: 0x6ab8ff,
  orbEmissive: 0x1a5ad0,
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
