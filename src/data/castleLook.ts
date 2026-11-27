/** Look of the castle, the orc portals and the flowers (render-only values). */

export const CASTLE_LOOK = {
  stone: 0xc9c2b4,
  stoneDark: 0x948c80,
  roof: 0xb4483c,
  roofDark: 0x8a2e26,
  wood: 0x7a4a24,
  iron: 0x3a3a40,
  gold: 0xe2b53c,
  window: 0xffd27a,
  banner: 0x3a6ad8,
  bannerTrim: 0xe2b53c,
  /** Half-size of the curtain wall square, in castle units (before COLORS.castleScale). */
  wallHalf: 0.34,
  wallHeight: 0.34,
  towerRadius: 0.12,
  towerHeight: 0.56,
  keepSize: 0.36,
  keepHeight: 0.78,
  /** Flag waving: speed (rad/s) and amplitude (rad). */
  flagSpeed: 2.6,
  flagSwing: 0.35,
} as const;

export const PORTAL_LOOK = {
  stone: 0x4a4550,
  stoneLight: 0x6a6472,
  bone: 0xe6dcc0,
  iron: 0x2e2c34,
  rune: 0xff4fd8,
  glow: 0xb23cff,
  glowCore: 0xf0c8ff,
  fire: 0xff8a1a,
  /** Inner opening (world units). */
  innerWidth: 0.72,
  innerHeight: 0.95,
  /** Vortex spin speeds of the two layers (rad/s). */
  spinA: 1.4,
  spinB: -2.3,
} as const;

export const FLOWER_LOOK = {
  stem: 0x3f8a3a,
  leaf: 0x4fa040,
  heart: 0xffe066,
  /** Flowers per decorated cell. */
  count: 5,
} as const;
