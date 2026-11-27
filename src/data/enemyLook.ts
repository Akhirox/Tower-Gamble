import type { EnemyId } from './enemies';

/**
 * Visual tuning of the articulated enemy models (render/enemyModels.ts) and their walk
 * animation (render/enemyViews.ts). Pure data: no gameplay value lives here.
 */

/** Extra colours used by the enemy models (the skin colours stay in render.ts COLORS). */
export const ENEMY_COLORS = {
  goblinTunic: 0x7a5530,
  goblinPants: 0x4a3a28,
  leather: 0x5a3a20,
  buckle: 0xc9a640,
  blade: 0xc8ccd4,
  bladeDark: 0x8a8e96,
  nose: 0x4c8f2e,
  wolfBelly: 0xb3a08a,
  wolfDark: 0x4f4236,
  wolfNose: 0x1e1a18,
  boot: 0x3a2a1e,
  orcPants: 0x4a3c2c,
  hair: 0x1f1a16,
  witchHair: 0x3a2f3f,
  trollBelly: 0x8aa3ae,
  trollLoin: 0x6b5235,
  bone: 0xe8dcc0,
  toadSpots: 0x5a7a2a,
  toadMouth: 0x3a2a1a,
  rope: 0xa08a5a,
  iron: 0x55555c,
  coin: 0xf2c94c,
  mouth: 0x2a1410,
  sash: 0xb03a2a,
} as const;

/** Emissive glow of the magic orbs and the golden crowns. */
export const ENEMY_GLOW = {
  shamanOrb: 0x2a7a20,
  witchOrb: 0x5a1a9a,
  crown: 0x4a3500,
  coin: 0x6a4a00,
} as const;

/** How limbs move for one kind of body (angles in radians, lengths in model units). */
export interface Gait {
  /** Leg swing amplitude around the hip. */
  readonly legSwing: number;
  /** Arm swing amplitude around the shoulder. */
  readonly armSwing: number;
  /** Vertical body bob at each step. */
  readonly bob: number;
  /** Side-to-side body roll while walking. */
  readonly sway: number;
  /** Forward lean while walking. */
  readonly lean: number;
}

export const GAITS = {
  light: { legSwing: 0.75, armSwing: 0.7, bob: 0.025, sway: 0.06, lean: 0.12 },
  run: { legSwing: 0.95, armSwing: 0.9, bob: 0.035, sway: 0.05, lean: 0.25 },
  medium: { legSwing: 0.6, armSwing: 0.5, bob: 0.025, sway: 0.07, lean: 0.08 },
  heavy: { legSwing: 0.45, armSwing: 0.35, bob: 0.035, sway: 0.1, lean: 0.06 },
  boss: { legSwing: 0.4, armSwing: 0.3, bob: 0.04, sway: 0.08, lean: 0.05 },
  robe: { legSwing: 0, armSwing: 0.35, bob: 0.015, sway: 0.08, lean: 0.06 },
  quad: { legSwing: 0.7, armSwing: 0, bob: 0.03, sway: 0.02, lean: 0 },
  toad: { legSwing: 0.4, armSwing: 0.35, bob: 0.01, sway: 0.05, lean: 0 },
} as const satisfies Record<string, Gait>;

export const ENEMY_ANIM = {
  /** Full walk cycles (two steps) per grid cell travelled. Bigger = shorter strides. */
  cyclesPerCell: {
    goblin: 1.5,
    wolf: 1.1,
    orc: 1.6,
    shaman: 1.6,
    troll: 1.6,
    warlord: 1.7,
    treasurer: 1.0,
    toad: 1.5,
    witch: 1.6,
    swampTroll: 1.7,
    trollKing: 1.8,
    shieldOrc: 1.6,
    drummer: 1.6,
    ram: 0.8,
    overlord: 1.8,
  } satisfies Record<EnemyId, number>,
  /** How fast the walk pose blends in / out (per second). */
  moveBlendRate: 8,
  /** Below this speed (cells per second) the enemy is considered standing still. */
  idleSpeed: 0.05,
  /** Ignore jumps of more than this many cells between two frames (pool reuse, teleport). */
  maxFrameTravel: 1,
  /** Idle breathing frequency (Hz) and chest scale amplitude. */
  breathHz: 0.9,
  breathAmount: 0.035,
  /** How fast the model turns toward its walking direction (per second). */
  turnRate: 12,
  /** Wolf tail wag frequency (Hz) and amplitude (radians). */
  tailWagHz: 3,
  tailWag: 0.45,
  /** War drummer beats per second (alternating sticks) and stick lift (radians). */
  drumBeatHz: 2.2,
  drumLift: 0.7,
  /** Toad: seconds of crouch before a leap, throat puff frequency (Hz). */
  toadCrouchTime: 0.35,
  toadThroatHz: 1.6,
  /** Robe sway amplitude (radians) for the shaman and the witch. */
  robeSway: 0.06,
  /** Cape flutter amplitude (radians) for the Overlord. */
  capeFlutter: 0.12,
  /** Battering ram: log swing amplitude (radians). */
  ramSwing: 0.06,
} as const;
