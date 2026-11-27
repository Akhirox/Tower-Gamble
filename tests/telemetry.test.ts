import { describe, expect, it } from 'vitest';
import { Run } from '../src/core/runState';
import { buildRunReport } from '../src/telemetry/runReport';
import { playGreedy } from './support/greedyAi';

describe('playtest statistics', () => {
  it('one flat row per run, with the facts needed to balance the game', () => {
    const run = new Run(3, { biome: 'swamp', threat: 1 });
    playGreedy(run);
    const row = buildRunReport(run, {
      result: run.phase,
      realSeconds: 600,
      fastSeconds: 150,
      skullsEarned: 30,
      campPerks: 'warChest:1',
      playerId: 'p1',
      sessionId: 's1',
      version: 'test',
    });
    expect(row).toMatchObject({
      biome: 'swamp',
      threat: 1,
      seed: run.seed,
      result: run.phase,
      wave: run.wave,
      minutes: 10,
      fast_share: 25,
      skulls: 30,
      player: 'p1',
    });
    expect(row.towers).toBe(run.towers.length);
    for (const v of Object.values(row)) {
      expect(['string', 'number', 'boolean']).toContain(typeof v);
    }
  });
});
