import { describe, expect, it } from 'vitest';
import { RandomStream } from '../src/core/rng';
import { Run } from '../src/core/runState';
import { evaluateSpin, expectedGoldReturn, rollSymbol, spinCost } from '../src/core/slots';
import { SLOT_SYMBOL_DEFS, SLOT_SYMBOLS, SLOTS } from '../src/data/slots';
import type { WaveDef } from '../src/data/waves';
import { runWave } from './support/greedyAi';

const quietWaves = (n: number, count = 4): WaveDef[] =>
  Array.from({ length: n }, () => ({ groups: [{ enemy: 'goblin', count, interval: 1 }] }));

function run(): Run {
  const r = new Run(1, { waves: quietWaves(10), expansion: 'none', cards: false });
  r.gold = 10_000;
  r.castleHp = 1_000;
  r.debugCasinoOpen = true;
  return r;
}

describe('slot machine payouts', () => {
  it('pays every combination of the table', () => {
    expect(evaluateSpin(['coin', 'coin', 'coin'], 100).gold).toBe(100 * SLOTS.tripleCoinMult);
    expect(evaluateSpin(['hammer', 'hammer', 'hammer'], 100).tokens).toBe(3);
    expect(evaluateSpin(['bolt', 'bolt', 'bolt'], 100).fireRateBuff).toBe(true);
    const gems = evaluateSpin(['gem', 'gem', 'gem'], 100);
    expect(gems.relic).toBe(true);
    expect(gems.gold).toBe(100);
    expect(evaluateSpin(['skull', 'skull', 'skull'], 100).curse).toBe(true);
    expect(evaluateSpin(['coin', 'skull', 'coin'], 100).gold).toBe(100 * SLOTS.pairGoldMult);
    expect(evaluateSpin(['hammer', 'gem', 'hammer'], 100).tokens).toBe(1);
    expect(evaluateSpin(['skull', 'skull', 'coin'], 100).kind).toBe('nothing');
    expect(evaluateSpin(['coin', 'bolt', 'gem'], 100).kind).toBe('nothing');
  });

  it('the expected gold return is slightly negative (between -25 % and -5 %)', () => {
    const ev = expectedGoldReturn();
    expect(ev).toBeGreaterThan(0.75);
    expect(ev).toBeLessThan(0.95);
  });

  it('a simulation of 20,000 spins matches the exact expectation', () => {
    const rng = new RandomStream(3);
    let back = 0;
    const n = 20_000;
    for (let i = 0; i < n; i++) {
      back += evaluateSpin([rollSymbol(rng), rollSymbol(rng), rollSymbol(rng)], 100).gold;
    }
    expect(Math.abs(back / (n * 100) - expectedGoldReturn())).toBeLessThan(0.03);
  });

  it('symbols follow their weights', () => {
    const rng = new RandomStream(9);
    const counts = Object.fromEntries(SLOT_SYMBOLS.map((s) => [s, 0])) as Record<string, number>;
    for (let i = 0; i < 20_000; i++) counts[rollSymbol(rng)]!++;
    for (const s of SLOT_SYMBOLS) {
      expect(Math.abs(counts[s]! / 20_000 - SLOT_SYMBOL_DEFS[s].weight / 100)).toBeLessThan(0.012);
    }
  });

  it('the price grows with the waves', () => {
    expect(spinCost(1)).toBe(50);
    expect(spinCost(10)).toBe(140);
  });
});

describe('slot machine in a run', () => {
  it('2 spins per preparation, only between waves, and it can be ignored', () => {
    const r = run();
    const gold = r.gold;
    expect(typeof r.spinSlots()).toBe('object');
    expect(typeof r.spinSlots()).toBe('object');
    expect(r.spinSlots()).toBe('limit');
    expect(r.gold).toBeLessThanOrEqual(gold);
    r.startWave();
    expect(r.spinSlots()).toBe('notNow');
    runWave(r);
    expect(typeof r.spinSlots()).toBe('object'); // reset for the new preparation
  });

  it('three bolts: +25 % fire rate during the next wave only', () => {
    const r = run();
    const spot = r.map.cellList.find((c) => r.checkPlacement('crossbow', c.x, c.z) === null)!;
    const t = r.placeTower('crossbow', spot.x, spot.z);
    if (typeof t === 'string') throw new Error(t);
    const base = r.statsOf(t).fireRate;
    r.debugSlotReels = ['bolt', 'bolt', 'bolt'];
    r.spinSlots();
    expect(r.nextWaveModifiers.fireRateBuff).toBe(true);
    r.startWave();
    expect(r.statsOf(t).fireRate).toBeCloseTo(base * SLOTS.boltFireRateMult);
    runWave(r);
    expect(r.statsOf(t).fireRate).toBeCloseTo(base);
  });

  it('three skulls: +30 % enemies and double gold next wave (visible beforehand)', () => {
    const plain = run();
    plain.startWave();
    let plainCount = 0;
    plain.events.on('enemySpawned', () => plainCount++);
    runWave(plain);

    const cursed = run();
    cursed.debugSlotReels = ['skull', 'skull', 'skull'];
    cursed.spinSlots();
    expect(cursed.nextWaveModifiers.curse).toBe(true);
    let count = 0;
    const golds: number[] = [];
    cursed.events.on('enemySpawned', () => count++);
    cursed.events.on('enemyKilled', (e) => golds.push(e.gold));
    cursed.startWave();
    for (let i = 0; i < 600; i++) cursed.tick(1 / 60);
    cursed.debugKillAll();
    runWave(cursed);
    expect(count).toBeGreaterThan(plainCount);
    expect(golds[0]).toBe(3 * SLOTS.curseGoldMult);
  });

  it('three gems give a relic and the stake back', () => {
    const r = run();
    r.debugSlotReels = ['gem', 'gem', 'gem'];
    const gold = r.gold;
    r.spinSlots();
    expect(r.relics).toHaveLength(1);
    expect(r.gold).toBe(gold);
  });

  it("Shaman's Eye: the spin waits, one reel can be rerolled once per preparation", () => {
    const r = run();
    r.gainRelic('shamanEye');
    r.debugSlotReels = ['coin', 'coin', 'skull'];
    const spin = r.spinSlots();
    if (typeof spin === 'string') throw new Error(spin);
    expect(spin.collected).toBe(false);
    expect(r.spinSlots()).toBe('pending');
    expect(r.rerollReel(2)).toBeNull();
    expect(spin.collected).toBe(true);
    expect(r.eyeAvailable).toBe(false);
    // Second spin of the preparation: paid at once (eye used).
    const second = r.spinSlots();
    if (typeof second === 'string') throw new Error(second);
    expect(second.collected).toBe(true);
  });

  it('a pending spin is paid when the wave starts', () => {
    const r = run();
    r.gainRelic('shamanEye');
    r.debugSlotReels = ['coin', 'coin', 'coin'];
    const gold = r.gold;
    r.spinSlots();
    r.startWave();
    expect(r.gold).toBe(gold - spinCost(1) + spinCost(1) * SLOTS.tripleCoinMult);
  });
});
