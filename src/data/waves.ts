import type { EnemyId } from './enemies';

/** A group of identical enemies, spawned one every `interval` seconds. */
export interface WaveGroup {
  readonly enemy: EnemyId;
  readonly count: number;
  readonly interval: number;
  /** Pause before this group (seconds). Defaults to GROUP_GAP. */
  readonly gapBefore?: number;
}

export interface WaveDef {
  readonly groups: readonly WaveGroup[];
}

/** Wave generator settings (ROADMAP 3.3). */
export const WAVE_GEN = {
  /** Number of waves in a run. Surviving the last one wins. */
  totalWaves: 20,
  /**
   * Budget = base + perWave * wave + perWaveSquared * wave².
   * The squared term keeps the first waves light and makes the difficulty ramp up later.
   */
  budgetBase: 3,
  budgetPerWave: 3,
  budgetPerWaveSquared: 0.4,
  /** Budget multiplier per extra portal: 1 + extraPortalBonus * (portals - 1). */
  extraPortalBonus: 0.15,
  /** Group size range for normal enemies, and for heavy ones (cost >= heavyCost). */
  groupSize: { min: 3, max: 7 },
  heavyGroupSize: { min: 1, max: 2 },
  heavyCost: 10,
  /**
   * Seconds between two enemies of the same group: relaxed on wave 1,
   * tight on the last wave, blended linearly in between.
   */
  intervalFirstWave: { min: 1.5, max: 2.0 },
  intervalLastWave: { min: 0.6, max: 1.0 },
  /** Waves ending with the boss, which comes alone after the others. */
  bossWaves: [10, 20] as readonly number[],
  boss: 'warlord' as EnemyId,
  /** Pause (seconds) before the boss shows up. */
  bossDelay: 4,
} as const;

/**
 * Endless mode (Phase 13): after a victory the run may go on with waves 21, 22, ... made by
 * the same generator (its budget and the enemy HP keep growing), plus a gentle extra ramp.
 */
export const ENDLESS = {
  /** A boss (the biome's final boss) ends every wave that is a multiple of this. */
  bossEvery: 10,
  /** Extra wave budget per endless wave: x(1 + ramp * (wave - last normal wave)). */
  budgetRampPerWave: 0.03,
  /** Extra enemy HP per endless wave, same formula. */
  hpRampPerWave: 0.03,
} as const;

/** Pause (seconds) between the end of one group and the start of the next. */
export const GROUP_GAP = 2;
