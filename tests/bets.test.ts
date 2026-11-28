import { describe, expect, it } from 'vitest';
import {
  availableBets,
  drawBets,
  evaluateBet,
  newWaveTracker,
  trackKill,
  type BetContext,
  type BetOffer,
} from '../src/core/bets';
import { RandomStream } from '../src/core/rng';
import { Run } from '../src/core/runState';
import { BET_RULES, BETS, type BetId } from '../src/data/bets';
import type { WaveDef } from '../src/data/waves';
import { bestCells, runWave } from './support/greedyAi';

const offer = (id: BetId, blitzSeconds?: number): BetOffer => ({
  id,
  odds: BETS[id].odds,
  ...(blitzSeconds !== undefined ? { blitzSeconds } : {}),
});

const ctx = (over: Partial<BetContext> = {}): BetContext => ({
  unlocked: new Set(['crossbow']),
  heavyEnemy: false,
  treasurer: false,
  blitzSeconds: 30,
  oddsBonus: 0,
  ...over,
});

describe('each bet can be won and lost', () => {
  it('Sans fuite', () => {
    const t = newWaveTracker();
    expect(evaluateBet(offer('noLeak'), t, 10, false)).toBe('pending');
    expect(evaluateBet(offer('noLeak'), t, 10, true)).toBe('won');
    t.leaks = 1;
    expect(evaluateBet(offer('noLeak'), t, 10, false)).toBe('lost');
  });

  it('Blitz', () => {
    const t = newWaveTracker();
    expect(evaluateBet(offer('blitz', 30), t, 29, true)).toBe('won');
    expect(evaluateBet(offer('blitz', 30), t, 31, false)).toBe('lost');
  });

  it('challenge bets (Horde, Peau dure, Sprint) are won without any leak', () => {
    for (const id of ['horde', 'tough', 'swift'] as const) {
      const t = newWaveTracker();
      expect(evaluateBet(offer(id), t, 5, false)).toBe('pending');
      expect(evaluateBet(offer(id), t, 5, true)).toBe('won');
      t.leaks = 1;
      expect(evaluateBet(offer(id), t, 5, false)).toBe('lost');
    }
  });

  it('Artilleur (strictly more than 50 % of kills by Cannons)', () => {
    const t = newWaveTracker();
    trackKill(t, 'goblin', 'cannon');
    trackKill(t, 'goblin', 'crossbow');
    expect(evaluateBet(offer('artillery'), t, 5, true)).toBe('lost');
    trackKill(t, 'goblin', 'cannon');
    expect(evaluateBet(offer('artillery'), t, 5, false)).toBe('pending');
    expect(evaluateBet(offer('artillery'), t, 5, true)).toBe('won');
  });

  it('Coup de grâce (Troll or boss finished by a Wizard)', () => {
    const t = newWaveTracker();
    trackKill(t, 'troll', 'crossbow');
    trackKill(t, 'goblin', 'wizard');
    expect(evaluateBet(offer('coupDeGrace'), t, 5, true)).toBe('lost');
    trackKill(t, 'warlord', 'wizard');
    expect(evaluateBet(offer('coupDeGrace'), t, 5, false)).toBe('won');
  });

  it('Chasseur de primes (refunded if the Treasurer never comes)', () => {
    const t = newWaveTracker();
    expect(evaluateBet(offer('bounty'), t, 5, true)).toBe('refunded');
    t.treasurerSpawned = true;
    expect(evaluateBet(offer('bounty'), t, 5, true)).toBe('lost');
    t.treasurerKilled = true;
    expect(evaluateBet(offer('bounty'), t, 5, false)).toBe('won');
  });
});

describe('bet pool', () => {
  it('only offers bets whose requirements are met', () => {
    expect(availableBets(ctx())).toEqual(['noLeak', 'blitz', 'horde', 'tough', 'swift']);
    const all = availableBets(
      ctx({ unlocked: new Set(['crossbow', 'cannon', 'wizard']), heavyEnemy: true }),
    );
    expect(all).toContain('artillery');
    expect(all).toContain('coupDeGrace');
    expect(all).not.toContain('bounty'); // the Treasurer comes in Phase 6
  });

  it('draws 3 distinct bets with their odds and the Blitz limit', () => {
    for (let seed = 1; seed <= 50; seed++) {
      const bets = drawBets(ctx({ blitzSeconds: 42 }), new RandomStream(seed));
      expect(bets).toHaveLength(BET_RULES.offers);
      expect(new Set(bets.map((b) => b.id)).size).toBe(3);
      for (const b of bets) {
        expect(b.odds).toBe(BETS[b.id].odds);
        if (b.id === 'blitz') expect(b.blitzSeconds).toBe(42);
      }
    }
  });
});

const easyWaves = (n: number): WaveDef[] =>
  Array.from({ length: n }, () => ({ groups: [{ enemy: 'goblin', count: 3, interval: 1 }] }));

/** A run with strong crossbows, already in the preparation of wave 3 (bets open). */
function runAtWave3(): Run {
  const run = new Run(1, { waves: easyWaves(6), expansion: 'none', cards: false });
  run.gold = 10_000;
  for (const c of bestCells(run).slice(0, 4)) run.placeTower('crossbow', c.x, c.z);
  for (let i = 0; i < 2; i++) {
    run.startWave();
    runWave(run);
  }
  run.gold = 400;
  return run;
}

describe('bets in a run', () => {
  it('no bets before wave 3, then 3 offers during the preparation', () => {
    const run = new Run(1, { waves: easyWaves(6), expansion: 'none', cards: false });
    expect(run.betOffers).toBeNull();
    const ready = runAtWave3();
    expect(ready.wave).toBe(2);
    expect(ready.betOffers).toHaveLength(3);
  });

  it('the stake is locked: it leaves the gold and cannot be spent', () => {
    const run = runAtWave3();
    expect(run.placeBet(0, 1)).toBeNull(); // all-in
    expect(run.gold).toBe(0);
    expect(run.lockedGold).toBe(400);
    const spot = bestCells(run).find(
      (c) => run.checkPlacement('crossbow', c.x, c.z) !== 'occupied',
    )!;
    expect(run.placeTower('crossbow', spot.x, spot.z)).toBe('gold');
  });

  it('only one bet per wave, and stakes are 25 / 50 / 100 % of the gold', () => {
    const run = runAtWave3();
    expect(run.stakeFor(0.25)).toBe(100);
    expect(run.placeBet(0, 0.5)).toBeNull();
    expect(run.activeBets[0]!.stake).toBe(200);
    expect(run.placeBet(0, 0.25)).toBe('limit');
  });

  it('a won bet pays stake x odds; a lost bet loses the stake', () => {
    for (const forced of ['won', 'lost'] as const) {
      const run = runAtWave3();
      run.placeBet(0, 0.5);
      const bet = run.activeBets[0]!;
      run.debugBetOutcome = forced;
      run.startWave();
      runWave(run);
      const bonusEtc = run.gold - 200; // gold left after the stake was taken
      const payout = run.betHistory[0]!.payout;
      expect(run.betHistory[0]!.status).toBe(forced);
      expect(payout).toBe(forced === 'won' ? Math.round(200 * bet.odds) : 0);
      expect(bonusEtc).toBeGreaterThanOrEqual(payout);
    }
  });

  it('Sans fuite is lost as soon as an enemy reaches the castle', () => {
    const run = new Run(1, { waves: easyWaves(6), expansion: 'none', cards: false });
    for (let i = 0; i < 2; i++) {
      run.startWave();
      runWave(run);
    }
    run.gold = 400;
    run.castleHp = 100;
    run.betOffers = [{ id: 'noLeak', odds: 1.5 }];
    run.placeBet(0, 0.25);
    run.startWave();
    let decided = false;
    run.events.on('betDecided', (e) => (decided = e.bet.status === 'lost'));
    runWave(run);
    expect(decided).toBe(true);
    expect(run.betHistory[0]!.status).toBe('lost');
  });

  it('Horde brings more enemies, Peau dure tougher ones (only while the bet is on)', () => {
    /** Plays the wave and records every spawned enemy's max HP. */
    const spawned = (id: BetId | null) => {
      const run = runAtWave3();
      if (id) {
        run.betOffers = [{ id, odds: 1.8 }];
        run.placeBet(0, 0.25);
      }
      const hp: number[] = [];
      run.events.on('enemySpawned', ({ id: eid }) => {
        hp.push(run.enemies.find((e) => e.id === eid)!.maxHp);
      });
      run.startWave();
      runWave(run);
      return hp;
    };
    const plain = spawned(null);
    expect(spawned('horde').length).toBeGreaterThan(plain.length);
    expect(spawned('tough')[0]).toBeCloseTo(plain[0]! * 1.4, 0);
  });

  it('a bet can be cancelled before the wave (stake refunded)', () => {
    const run = runAtWave3();
    run.placeBet(0, 1);
    expect(run.cancelBet(0)).toBe(true);
    expect(run.gold).toBe(400);
    expect(run.betOffers).toHaveLength(3);
  });

  it('no bet while a tile or a card must be chosen', () => {
    const run = runAtWave3();
    run.cardChoice = ['gold', 'castleHp', 'forgeKit'];
    expect(run.placeBet(0, 0.25)).toBe('choice');
  });

  it('a defeat loses the pending bets', () => {
    const run = runAtWave3();
    run.placeBet(0, 0.5);
    run.towers.length = 0;
    run.castleHp = 1;
    run.startWave();
    runWave(run);
    expect(run.phase).toBe('defeat');
    expect(run.betHistory[0]!.status).toBe('lost');
  });

  it('the Blitz limit is after the last spawn', () => {
    const run = runAtWave3();
    expect(run.blitzLimit()).toBeGreaterThan(2); // 3 goblins, 1 s apart
  });
});
