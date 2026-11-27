/**
 * Tower models look & feel (render only, the logic never reads these).
 * Models are built from Three.js primitives in `render/towerViews.ts`; this file holds
 * their colours, key heights and animation constants.
 */
export const TOWER_LOOK = {
  colors: {
    // Grey stone (crossbow and cannon)
    stone: 0x9a968e,
    stoneDark: 0x77736b,
    stoneLight: 0xb6b1a6,
    // Wood
    wood: 0x8a5a2b,
    woodDark: 0x5e3d1e,
    woodLight: 0xa8723d,
    crossbow: 0x5a3a1c,
    bowString: 0xd8d0c0,
    // Metal
    iron: 0x4a4a52,
    ironDark: 0x2c2c30,
    bore: 0x0c0c0e,
    gold: 0xd9a830,
    // Wizard tower
    wizardStone: 0x6d5f8c,
    wizardStoneDark: 0x54476f,
    wizardStoneLight: 0x8878ad,
    wizardRoof: 0x3b2a6a,
    wizardOrb: 0x9fd8ff,
    wizardOrbEmissive: 0x3a6a8a,
    windowGlow: 0xffd77a,
    windowEmissive: 0x9a7420,
    rune: 0x9fd8ff,
    runeEmissive: 0x2a6a9a,
    crystal: 0xd4f2ff,
    crystalEmissive: 0x3a7aa0,
    // Fire (incendiary cannon)
    pitch: 0x1a1612,
    ember: 0xff8a2a,
    emberEmissive: 0xc04000,
    // Upgrade paths: banners and pips (path A red, path B blue, like the tower panel)
    pathA: 0xe05a4a,
    pathAEmissive: 0x3a0a05,
    pathB: 0x4a8ae0,
    pathBEmissive: 0x05153a,
    // "Forgée ★"
    star: 0xffd34a,
    starEmissive: 0x8a6000,
    /** Added to the emissive of every material of a starred tower. */
    starTint: 0x2a1c00,
  },
  /** Heights above the tower cell top (world units). */
  heights: {
    /** Pivot of the crossbow (bolts leave at ENTITY_VIEW.boltLaunchHeight = 0.95). */
    crossbowHead: 0.9,
    /** Pivot of the cannon carriage. */
    cannonHead: 0.66,
    /** Wizard orb centre; must match the lightning origin in render/fx.ts (1.65). */
    wizardOrb: 1.65,
    /** "Forgée ★" star. */
    star: 2.05,
  },
  anim: {
    /** Aim turn speed (higher = snappier). */
    aimSharpness: 18,
    /** Recoil decay rate (1/s). */
    recoilDecay: 10,
    /** How far the crossbow / barrel slides back on a shot. */
    crossbowRecoil: 0.06,
    cannonRecoil: 0.1,
    /** Loaded bolt reappears once the recoil fell under this. */
    reloadShow: 0.35,
    orbBob: 0.06,
    orbBobSpeed: 2,
    orbSpin: 1.5,
    starSpin: 2,
    starBob: 0.05,
    starBobSpeed: 3,
    /** Floating crystals orbit speed (rad/s). */
    spinnerSpeed: 1.2,
    /** Banner sway amplitude (rad) and speed. */
    flagWave: 0.25,
    flagWaveSpeed: 2.2,
    /** Brazier flame flicker (relative scale) and speed. */
    flameFlicker: 0.25,
    flameSpeed: 11,
  },
} as const;
