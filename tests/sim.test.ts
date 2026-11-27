import { describe, expect, it } from 'vitest';
import { Run } from '../src/core/runState';
import { playRun } from '../src/sim/ai';

describe('simulator AI', () => {
  it('the gambler is deterministic and really gambles', () => {
    const play = () => {
      const run = new Run(3, { biome: 'plains' });
      const report = playRun(run, 'gambler');
      return {
        wave: run.wave,
        gold: run.gold,
        bets: run.betHistory.length,
        forges: run.stats.forges.rolls,
        spins: run.stats.slots.spins,
        virtual: report.virtualBets.length,
      };
    };
    const a = play();
    expect(a).toEqual(play());
    expect(a.bets).toBeGreaterThan(0);
    expect(a.forges).toBeGreaterThan(0);
    expect(a.spins).toBeGreaterThan(0);
    expect(a.virtual).toBeGreaterThan(0);
  });

  it('the cautious AI never risks gold', () => {
    const run = new Run(3, { biome: 'swamp' });
    playRun(run, 'cautious');
    expect(run.betHistory).toHaveLength(0);
    expect(run.stats.slots.spins).toBe(0);
  });
});
