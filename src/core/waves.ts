import type { EnemyId } from '../data/enemies';
import { GROUP_GAP, type WaveDef } from '../data/waves';

export interface SpawnEntry {
  /** Seconds after the wave start. */
  readonly time: number;
  readonly enemy: EnemyId;
  /** Index of the spawn point (portal) used. */
  readonly spawnIndex: number;
}

/**
 * Turns a wave definition into a timed spawn list. Enemies are dealt round-robin
 * across the open portals.
 */
export function buildSpawnSchedule(wave: WaveDef, spawnCount: number): SpawnEntry[] {
  if (spawnCount < 1) throw new Error('A wave needs at least one spawn point');
  const out: SpawnEntry[] = [];
  let t = 0;
  let n = 0;
  wave.groups.forEach((group, gi) => {
    if (gi > 0) t += GROUP_GAP;
    for (let i = 0; i < group.count; i++) {
      out.push({ time: t, enemy: group.enemy, spawnIndex: n % spawnCount });
      n++;
      if (i < group.count - 1) t += group.interval;
    }
  });
  return out;
}
