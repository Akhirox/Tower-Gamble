/** Visual tuning. Render-only values (the logic never reads these). */
import type { TowerId } from './towers';

export const WORLD = {
  /** World units per grid cell. */
  cellSize: 1,
  /** Height of a level-0 block (its top sits at y = baseHeight). */
  baseHeight: 0.4,
  /** Extra height per terrain level. */
  levelHeight: 0.35,
} as const;

export const COLORS = {
  background: 0x6b7f94,
  grass: 0x6dbb4f,
  path: 0xe0c88a,
  rock: 0x8d8f96,
  highlight: 0xffffff,
  castleWall: 0xb9b3a8,
  castleRoof: 0xb4483c,
  /** Uniform scale of the placeholder castle (1 = fits one cell). */
  castleScale: 1.5,
  /** Per-instance brightness jitter (+/-) to break up flat colour. */
  tintJitter: 0.06,
  valid: 0x4ade80,
  invalid: 0xf05252,
  goblin: 0x5fae3a,
  eyeWhite: 0xffffff,
  eyePupil: 0x1a1a1a,
  hpBack: 0x2a1a1a,
  hpHigh: 0x4ade80,
  hpLow: 0xf05252,
  towerStone: 0x9a968e,
  towerWood: 0x8a5a2b,
  crossbow: 0x5a3a1c,
  bowString: 0xd8d0c0,
  bolt: 0x3b2a1a,
  portalStone: 0x4a4550,
  portalGlow: 0xb23cff,
  wolf: 0x7d6a58,
  orc: 0x3f7a35,
  orcArmor: 0x6b6f78,
  tusk: 0xf2ead0,
  shamanRobe: 0x6a3d9a,
  shamanSkin: 0x5c9a3c,
  staff: 0x6b4423,
  shamanOrb: 0x7dff6a,
  troll: 0x6c8a9a,
  warlord: 0x2f5a28,
  warlordArmor: 0x2b2b30,
  horn: 0xd8c9a8,
  crown: 0xe2b53c,
  burn: 0xff7a1a,
  stun: 0xfff07a,
  /** Frozen solid (ice tower), slowed (frost tint), poisoned (green pulse). */
  freeze: 0x7fd8ff,
  frost: 0x4a8acc,
  poisoned: 0x5ad84a,
  /** Ice shard, fire bolt, poison cloud. */
  iceShard: 0xcff4ff,
  fireBolt: 0xff8a2a,
  poisonCloud: 0x7ad84a,
  enrage: 0xff2020,
  cannonBarrel: 0x2c2c30,
  cannonball: 0x1d1d22,
  wizardStone: 0x6d5f8c,
  wizardRoof: 0x3b2a6a,
  wizardOrb: 0x9fd8ff,
  lightning: 0xc8ecff,
  explosion: 0xff9a2a,
  pipA: 0xe05a4a,
  pipB: 0x4a8ae0,
  treeTrunk: 0x6b4a2b,
  treeLeaves: 0x2f7a3a,
  boulder: 0x7c7f86,
  grave: 0x9a9aa2,
  flowerColors: [0xf2d24b, 0xe86a8a, 0xffffff, 0xb07ae8] as readonly number[],
  dust: 0xc9b896,
  pathArrow: 0xff4fd8,
  treasurer: 0xd8b040,
  sack: 0x8a6a3a,
  chestWood: 0x7a4a22,
  chestBand: 0xe2b53c,
  // Swamp (ROADMAP 3.13)
  toad: 0x7a9a3a,
  toadBelly: 0xd8d08a,
  witchRobe: 0x2e4a3a,
  witchSkin: 0x9ab87a,
  witchOrb: 0xc77dff,
  swampTroll: 0x5a7a5a,
  moss: 0x3f5f2a,
  trollKing: 0x4a6a5a,
  bog: 0x3a3a24,
  islet: 0xb8a870,
  mist: 0xe8eef0,
  reeds: 0x7a8a3a,
  reedTip: 0x6a4a2a,
  /** Emissive tint of an enemy protected from magic by a Swamp Witch. */
  magicShield: 0x8a3cff,
  // Orc fortress (ROADMAP 3.13)
  shieldOrc: 0x4f7a3a,
  shield: 0x5a5f6a,
  shieldBoss: 0xb0b4bc,
  drum: 0x8a4a2a,
  drumSkin: 0xe0d0a8,
  ramWood: 0x6a4a2a,
  ramHead: 0x3a3a40,
  overlord: 0x2a4a22,
  cape: 0x9a1a1a,
  lava: 0xff5a1a,
  lavaCrust: 0x2a1a16,
  rampartWood: 0x7a5a32,
  orcForge: 0x3a3436,
  forgeGlow: 0xff3a10,
  /** Emissive tint of an enemy sped up by a War Drummer. */
  speedBuff: 0xff6a00,
} as const;

/** Colours of each biome (terrain, sky, trees). */
export interface BiomeLook {
  readonly background: number;
  readonly grass: number;
  readonly path: number;
  readonly rock: number;
  readonly treeLeaves: number;
}

export const BIOME_LOOK: Record<'plains' | 'swamp' | 'fortress', BiomeLook> = {
  plains: {
    background: COLORS.background,
    grass: COLORS.grass,
    path: COLORS.path,
    rock: COLORS.rock,
    treeLeaves: COLORS.treeLeaves,
  },
  swamp: {
    background: 0x4f6058,
    grass: 0x4f6b3a,
    path: 0x8a7a55,
    rock: 0x5b6058,
    treeLeaves: 0x46663a,
  },
  fortress: {
    background: 0x4a3a3a,
    grass: 0x5a5048,
    path: 0x9a8670,
    rock: 0x3a3a40,
    treeLeaves: 0x3a4a2a,
  },
};

/** New-tile animation: cubes rise from below in a wave. */
export const TILE_ANIM = {
  duration: 0.6,
  /** Extra delay per cell of distance from the tile centre (seconds). */
  delayPerCell: 0.035,
  /** How deep the cubes start below their final position (world units). */
  depth: 2.2,
  /** easeOutBack overshoot. */
  overshoot: 1.6,
  dustPuffs: 10,
  dustDuration: 0.8,
} as const;

/** Entity look & feel (world units unless noted). */
export const ENTITY_VIEW = {
  goblinSize: 0.42,
  hpBarWidth: 0.6,
  hpBarHeight: 0.08,
  hpBarOffsetY: 0.75,
  /** Height above the tower cell where bolts leave the crossbow. */
  boltLaunchHeight: 0.95,
  /** Height (above ground) where bolts hit goblins. */
  boltHitHeight: 0.25,
  /** Ghost tower opacity while placing. */
  ghostOpacity: 0.55,
  /** Visual scale per enemy type (the model is built at scale 1). */
  enemyScale: {
    goblin: 1,
    wolf: 1,
    orc: 1,
    shaman: 1,
    troll: 1.15,
    warlord: 1.5,
    treasurer: 1.15,
    toad: 1,
    witch: 1,
    swampTroll: 1.1,
    trollKing: 1.6,
    shieldOrc: 1.05,
    drummer: 1,
    ram: 1.2,
    overlord: 1.65,
  },
  /** Height of the health bar above the ground, per enemy type (before scale). */
  hpBarHeightByType: {
    goblin: 0.75,
    wolf: 0.7,
    orc: 0.95,
    shaman: 1.0,
    troll: 1.25,
    warlord: 1.45,
    treasurer: 0.95,
    toad: 0.6,
    witch: 1.05,
    swampTroll: 1.25,
    trollKing: 1.35,
    shieldOrc: 0.95,
    drummer: 0.95,
    ram: 0.8,
    overlord: 1.5,
  },
  /** Height of a leap (toads), world units. */
  jumpHeight: 0.55,
  /** Max height of the cannonball arc above the straight line. */
  /** Height of the cannonball's lob (world units): a real mortar arc. */
  cannonArc: 2.4,
  /** Circle of fire (cannon upgrade): flicker speed (per second) and peak opacity. */
  fireFieldFlicker: 14,
  fireFieldOpacity: 0.55,
  explosionDuration: 0.35,
  /** Ice tower frost wave: expanding ring on the ground (seconds). */
  frostNovaDuration: 0.55,
  /** Ice shard burst / frost flash on a freeze (seconds). */
  frostBurstDuration: 0.45,
  lightningDuration: 0.18,
  /** Random sideways offset of lightning segments (world units). */
  lightningJitter: 0.18,
} as const;

/** Live 3D preview of the next wave (src/render/wavePreview.ts). */
export const WAVE_PREVIEW = {
  fov: 30,
  /** Distance between two models (world units) and canvas width per enemy type (CSS px). */
  spacing: 0.75,
  pxPerEnemy: 78,
  minWidth: 160,
  height: 92,
  /** World height framed and where the camera looks. */
  frameHeight: 0.62,
  lookHeight: 0.3,
  margin: 1.05,
  /** Models turned toward the viewer (radians), walk cycle speed (rad/s). */
  facing: 0.55,
  walkSpeed: 7,
  /** Bosses look bigger than their mates. */
  bossScale: 1.15,
} as const;

/** Range circle colour of each tower type in the top-down view. */
export const RANGE_COLORS: Record<TowerId, number> = {
  crossbow: 0xf2d27a,
  cannon: 0xff8a3a,
  wizard: 0xc07cff,
  ice: 0x8fe0ff,
  fire: 0xff5a3a,
  poison: 0x7ed957,
  barracks: 0x6aa0ff,
};

export const CAMERA = {
  fov: 40,
  /** Pitch from the horizontal, in degrees. */
  pitchDeg: 50,
  /** Top-down view (X key / « Vue » button): almost straight down, to read the ranges. */
  topDownPitchDeg: 88,
  /** Initial yaw (degrees). A / E turn by 90 degrees, a right-button drag turns freely. */
  initialYawDeg: 45,
  minDistance: 8,
  maxDistance: 45,
  initialDistance: 26,
  /** Multiplicative zoom per wheel notch. */
  zoomStep: 1.12,
  /** Keyboard pan speed, in world units per second per unit of camera distance. */
  panSpeedPerDistance: 0.9,
  /** Exponential smoothing rate (higher = snappier). */
  smoothing: 10,
  /** Camera rotation per pixel of right-button drag (degrees). */
  rotateDegPerPixel: 0.35,
  /** Pixels the pointer must travel before a press becomes a drag. */
  dragThresholdPx: 5,
  /** Home zoom: camera distance per world unit of map size, to fit the whole map. */
  fitDistancePerCell: 1.25,
  /** Extra margin (world units) the target may go beyond the map bounds. */
  boundsMargin: 4,
} as const;

export const LIGHTS = {
  hemiSky: 0xdfefff,
  hemiGround: 0x4a5a3a,
  hemiIntensity: 1.1,
  sunColor: 0xfff2d6,
  sunIntensity: 2.8,
  /** Sun direction offset from the camera target (world units). */
  sunOffset: [12, 22, 8] as const,
  shadowMapSize: 2048,
  /** Shadow frustum half-size = camera distance * this factor. */
  shadowExtentPerDistance: 0.85,
} as const;

/** Combat juice: death bursts, damage numbers, camera shake, slow motion. */
export const JUICE = {
  /** Seconds the « Nouvelle relique » card stays in the middle of the screen. */
  relicRevealSeconds: 4,
  /** Small cubes an enemy bursts into (more for big enemies). */
  burstCubes: 8,
  burstCubesBoss: 30,
  burstCubeSize: 0.11,
  burstSpeed: 2.6,
  burstUpSpeed: 3.2,
  burstGravity: 9,
  burstLife: 0.7,
  /** Max cubes alive at once (pool size). */
  maxCubes: 600,
  /** Main colour of each enemy's burst. */
  burstColor: {
    goblin: 0x5fae3a,
    wolf: 0x7d6a58,
    orc: 0x3f7a35,
    shaman: 0x6a3d9a,
    troll: 0x6c8a9a,
    warlord: 0x2f5a28,
    treasurer: 0xe2b53c,
    toad: 0x7a9a3a,
    witch: 0x2e4a3a,
    swampTroll: 0x5a7a5a,
    trollKing: 0x4a6a5a,
    shieldOrc: 0x5a5f6a,
    drummer: 0x8a4a2a,
    ram: 0x6a4a2a,
    overlord: 0x9a1a1a,
  },
  /** Floating damage numbers. */
  numberLife: 0.8,
  numberRise: 38,
  /** Above this many numbers on screen, normal hits are skipped (crits always show). */
  maxNumbers: 45,
  /** Camera shake (world units) and how fast it fades (per second). */
  shakeExplosion: 0.03,
  shakeBoss: 0.45,
  shakeDecay: 2.5,
  shakeMax: 0.6,
  /** Slow motion on big moments: duration (real seconds) and time scale. */
  slowMoDuration: 0.3,
  slowMoScale: 0.25,
  /** Fog: starts and ends at these multiples of the camera distance. */
  fogNear: 1.35,
  fogFar: 3.2,
  /** Tree sway: amplitude (world units at the top of the leaves) and speed. */
  swayAmplitude: 0.05,
  swaySpeed: 1.6,
  /** How fast the gold counter rolls up to the real value (per second). */
  goldRollRate: 6,
  /** Coin rain on big gains: coins per gold, min/max coins, flight time (s). */
  coinsPerGold: 0.12,
  minCoins: 5,
  maxCoins: 18,
  coinFlight: 0.75,
} as const;

/** Grimoire portraits of the 3D models. */
export const PORTRAIT = {
  /** Picture size in pixels (square). */
  size: 192,
  fov: 30,
  /** Extra room around the model (1 = touching the edges). */
  margin: 1.15,
  /** Live preview above a build-bar card: size (CSS px) and turning speed (rad/s). */
  previewSize: 150,
  previewSpin: 1.1,
  /** Camera distance factor of the preview (lower = closer). */
  previewZoom: 0.78,
  /** Same for the Mine and the Extractor (wider, lower models). */
  previewZoomStructure: 1.05,
} as const;

/** Tree-felling effect. */
export const TREE_FELL = {
  /** Seconds for the tree to tip over (accelerating). */
  fallDuration: 0.7,
  /** Seconds to sink and fade once on the ground. */
  fadeDuration: 0.5,
  /** Wood chips flying off the stump. */
  chips: 8,
} as const;
