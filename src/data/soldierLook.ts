/**
 * Look of the Barracks soldiers (render/enemyModels.ts createSoldierModel, render/soldierViews.ts)
 * and of the rally flag. Render only: the logic never reads these. Heraldic blue and gold, so
 * they read at a glance as "ours" next to the green / brown enemies.
 */
export const SOLDIER_LOOK = {
  colors: {
    skin: 0xe8b890,
    tabard: 0x2f5fb8,
    tabardDark: 0x1f3f80,
    trim: 0xe6b93a,
    mail: 0x9aa0a8,
    steel: 0xc4cad2,
    steelDark: 0x7a808a,
    pants: 0x3a3f4a,
    boot: 0x4a3524,
    leather: 0x6a4626,
    shield: 0x2f5fb8,
    shieldRim: 0xc4cad2,
    plume: 0xd83a3a,
    /** Rally flag: pole, cloth, ground ring. */
    pole: 0x5e3d1e,
    flag: 0x2f5fb8,
    flagEmblem: 0xe6b93a,
    rallyRing: 0x6fa8ff,
  },
  /** Model scale (1 = goblin size) and height of the HP bar above the ground (model units). */
  scale: 0.95,
  hpBarHeight: 0.92,
  hpBarWidth: 0.42,
  /** Walk cycles per cell travelled. */
  cyclesPerCell: 1.5,
  /** Sword arm angles (radians): raised before a blow, and at the end of the blow. */
  swingRaised: -2.5,
  swingStruck: 0.35,
  /** Idle guard: sword arm angle, shield arm angle. */
  guardSword: -0.55,
  guardShield: -0.85,
  /** Death: seconds of the fall-and-fade, respawn: seconds of the pop-in. */
  deathSeconds: 0.6,
  spawnSeconds: 0.35,
  /** Height smoothing when walking over terrain steps (per second). */
  heightBlend: 10,
  /** Rally flag: pole height, cloth size (world units), ring radius (cells), sway. */
  flag: { pole: 0.75, clothW: 0.32, clothH: 0.2, ring: 0.42, sway: 0.25, swaySpeed: 2.4 },
} as const;
