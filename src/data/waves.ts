import type { EnemyId } from './enemies';

/** A group of identical enemies, spawned one every `interval` seconds. */
export interface WaveGroup {
  readonly enemy: EnemyId;
  readonly count: number;
  readonly interval: number;
}

export interface WaveDef {
  readonly groups: readonly WaveGroup[];
}

/** Pause (seconds) between the end of one group and the start of the next. */
export const GROUP_GAP = 2;

/** Phase 1: 5 hand-made waves of goblins (the budget generator comes in Phase 2). */
export const WAVES: readonly WaveDef[] = [
  { groups: [{ enemy: 'goblin', count: 6, interval: 1.5 }] },
  { groups: [{ enemy: 'goblin', count: 10, interval: 1.2 }] },
  {
    groups: [
      { enemy: 'goblin', count: 8, interval: 1.0 },
      { enemy: 'goblin', count: 6, interval: 0.8 },
    ],
  },
  {
    groups: [
      { enemy: 'goblin', count: 10, interval: 0.9 },
      { enemy: 'goblin', count: 8, interval: 0.7 },
    ],
  },
  {
    groups: [
      { enemy: 'goblin', count: 12, interval: 0.8 },
      { enemy: 'goblin', count: 15, interval: 0.6 },
    ],
  },
];
