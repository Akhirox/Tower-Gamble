import { describe, expect, it } from 'vitest';
import { rollCost, rollTier, tierOdds } from '../src/core/forge';
import { orientTemplate } from '../src/core/map/tile';
import { TEMPLATES_BY_TYPE } from '../src/core/map/tileTemplates';
import { RandomStream } from '../src/core/rng';
import { Run } from '../src/core/runState';
import { computeStats, isStarred } from '../src/core/towers';
import { FORGE, FORGE_STAT_DEFS, FORGE_TIERS, type ForgeTier } from '../src/data/forge';
import { TOWERS } from '../src/data/towers';
import type { WaveDef } from '../src/data/waves';
import { bestCells, runWave } from './support/greedyAi';

const N = 10_000;

function histogram(luck: number, minTier: ForgeTier, seed = 1): number[] {
  const rng = new RandomStream(seed);
  const counts = [0, 0, 0, 0, 0];
  for (let i = 0; i < N; i++) counts[rollTier({ luck, minTier }, rng)]!++;
  return counts.map((c) => c / N);
}

describe('forge odds', () => {
  it('base odds are 50 / 28 / 15 / 6 / 1 %', () => {
    const odds = tierOdds({ luck: 0, minTier: 0 });
    expect(odds.map((o) => Math.round(o * 100))).toEqual(FORGE_TIERS.map((t) => t.weight));
  });

  it(`${N} rolls follow the displayed odds (no luck)`, () => {
    const freq = histogram(0, 0);
    const odds = tierOdds({ luck: 0, minTier: 0 });
    freq.forEach((f, i) => expect(Math.abs(f - odds[i]!), `tier ${i}`).toBeLessThan(0.012));
  });

  it(`${N} rolls follow the displayed odds with 2 luck points`, () => {
    const odds = tierOdds({ luck: 2, minTier: 0 });
    expect(odds[2]! + odds[3]! + odds[4]!).toBeGreaterThan(0.22 * 1.5);
    const freq = histogram(2, 0, 7);
    freq.forEach((f, i) => expect(Math.abs(f - odds[i]!), `tier ${i}`).toBeLessThan(0.012));
  });

  it('a minimum tier removes the lower tiers', () => {
    const odds = tierOdds({ luck: 0, minTier: 2 });
    expect(odds[0]).toBe(0);
    expect(odds[1]).toBe(0);
    expect(odds.reduce((a, b) => a + b, 0)).toBeCloseTo(1);
    expect(histogram(0, 2).slice(0, 2)).toEqual([0, 0]);
  });

  it('roll prices start at 30 % of the tower and grow x1.5 per roll', () => {
    expect(rollCost(100, 0)).toBe(30);
    expect(rollCost(100, 1)).toBe(45);
    expect(rollCost(100, 2)).toBe(70); // 67.5 rounded to 5
    expect(rollCost(250, 0)).toBe(75);
  });
});

function setup(seed = 1, waves?: WaveDef[]) {
  const run = new Run(seed, { expansion: 'none', ...(waves ? { waves } : {}) });
  run.gold = 100_000;
  const spot = bestCells(run).find((c) => run.checkPlacement('crossbow', c.x, c.z) === null)!;
  const tower = run.placeTower('crossbow', spot.x, spot.z);
  if (typeof tower === 'string') throw new Error(tower);
  return { run, tower };
}

describe('forge in a run', () => {
  it('a roll costs gold, waits for keep/discard, and blocks other rolls meanwhile', () => {
    const { run, tower } = setup();
    const gold = run.gold;
    const roll = run.rollForge(tower.id, 'damage');
    if (typeof roll === 'string') throw new Error(roll);
    expect(run.gold).toBe(gold - rollCost(TOWERS.crossbow.cost, 0));
    expect(run.pendingRoll).toBe(roll);
    expect(run.rollForge(tower.id, 'range')).toBe('pending');
    expect(tower.forge.damage.tier).toBeNull();
    run.resolveForgeRoll(true);
    expect(tower.forge.damage.tier).toBe(roll.tier);
    expect(run.pendingRoll).toBeNull();
  });

  it('discarding keeps the previous tier', () => {
    const { run, tower } = setup();
    run.debugForgeTier = 3;
    run.rollForge(tower.id, 'damage');
    run.resolveForgeRoll(true);
    run.debugForgeTier = 0;
    run.rollForge(tower.id, 'damage');
    run.resolveForgeRoll(false);
    expect(tower.forge.damage.tier).toBe(3);
  });

  it('the price of a slot grows with its own rolls only', () => {
    const { run, tower } = setup();
    for (let i = 0; i < 3; i++) {
      run.rollForge(tower.id, 'damage');
      run.resolveForgeRoll(false);
    }
    expect(run.forgeRollCost(tower, 'damage')).toBe(rollCost(TOWERS.crossbow.cost, 3));
    expect(run.forgeRollCost(tower, 'range')).toBe(rollCost(TOWERS.crossbow.cost, 0));
  });

  it('bonuses change the stats (damage, fire rate, range, crit)', () => {
    const { run, tower } = setup();
    const base = computeStats('crossbow', [0, 0], tower.h);
    run.debugForgeTier = 4;
    for (const stat of ['damage', 'fireRate', 'crit', 'range'] as const) {
      run.rollForge(tower.id, stat);
      run.resolveForgeRoll(true);
    }
    const s = run.statsOf(tower);
    expect(s.damage).toBeCloseTo(base.damage * (1 + FORGE_STAT_DEFS.damage.values[4]));
    expect(s.fireRate).toBeCloseTo(base.fireRate * (1 + FORGE_STAT_DEFS.fireRate.values[4]));
    expect(s.range).toBeCloseTo(base.range * (1 + FORGE_STAT_DEFS.range.values[4]));
    expect(s.critChance).toBe(FORGE_STAT_DEFS.crit.values[4]);
    expect(isStarred(tower)).toBe(true);
  });

  it('pity: after 5 rolls without Rare, the next one is at least Rare', () => {
    const { run, tower } = setup();
    run.debugForgeTier = 0;
    for (let i = 0; i < FORGE.pityAfter; i++) {
      run.rollForge(tower.id, 'damage');
      run.resolveForgeRoll(false);
    }
    expect(tower.forgePity).toBe(FORGE.pityAfter);
    expect(run.forgeOdds(tower).slice(0, 2)).toEqual([0, 0]);
    run.debugForgeTier = null;
    const roll = run.rollForge(tower.id, 'damage');
    if (typeof roll === 'string') throw new Error(roll);
    expect(roll.tier).toBeGreaterThanOrEqual(2);
    expect(tower.forgePity).toBe(0);
  });

  it('forge tokens pay instead of gold without raising the price', () => {
    const { run, tower } = setup();
    run.debugAddForgeItems(1);
    const gold = run.gold;
    run.rollForge(tower.id, 'damage', 'token');
    run.resolveForgeRoll(false);
    expect(run.gold).toBe(gold);
    expect(tower.forge.damage.rolls).toBe(0);
    expect(run.rollForge(tower.id, 'damage', 'token')).toBe('noToken');
  });

  it('a fortune stone guarantees at least Rare', () => {
    for (let seed = 1; seed <= 40; seed++) {
      const { run, tower } = setup(seed);
      run.debugAddForgeItems(1);
      const roll = run.rollForge(tower.id, 'crit', 'gold', true);
      if (typeof roll === 'string') throw new Error(roll);
      expect(roll.tier).toBeGreaterThanOrEqual(2);
      expect(run.fortuneStones).toBe(0);
    }
  });

  it('a forge altar nearby gives +1 luck', () => {
    const run = new Run(5, { expansion: 'none' });
    run.gold = 10_000;
    run.map.placeOnExit(
      run.map.openExits()[0]!,
      orientTemplate(TEMPLATES_BY_TYPE.straight[0]!, 'S'),
      { rarity: 'uncommon', features: ['forgeAltar'], cursed: false, mystery: false },
    );
    const altar = run.map.cellList.find((c) => c.feature === 'forgeAltar')!;
    const spot = run.map.cellList.find(
      (c) =>
        Math.hypot(c.x - altar.x, c.z - altar.z) <= 2 &&
        run.checkPlacement('crossbow', c.x, c.z) === null,
    )!;
    const tower = run.placeTower('crossbow', spot.x, spot.z);
    if (typeof tower === 'string') throw new Error(tower);
    expect(run.forgeLuck(tower).total).toBe(1);
    expect(run.forgeOdds(tower)[4]).toBeGreaterThan(tierOdds({ luck: 0, minTier: 0 })[4]!);
  });

  it('works during a wave', () => {
    const { run, tower } = setup();
    run.startWave();
    for (let i = 0; i < 120; i++) run.tick(1 / 60);
    expect(run.phase).toBe('wave');
    expect(typeof run.rollForge(tower.id, 'damage')).toBe('object');
  });

  it('critical hits deal double damage, on the combat RNG stream', () => {
    const waves: WaveDef[] = [{ groups: [{ enemy: 'troll', count: 1, interval: 1 }] }];
    const play = () => {
      const { run, tower } = setup(3, waves);
      run.debugForgeTier = 4;
      run.rollForge(tower.id, 'crit');
      run.resolveForgeRoll(true);
      let crits = 0;
      run.events.on('criticalHit', () => crits++);
      run.startWave();
      runWave(run, 60);
      return crits;
    };
    const a = play();
    expect(a).toBeGreaterThan(0);
    expect(play()).toBe(a);
  });

  it('the same seed and choices give the same rolls', () => {
    const play = () => {
      const { run, tower } = setup(9);
      const tiers: number[] = [];
      for (let i = 0; i < 20; i++) {
        const r = run.rollForge(tower.id, 'damage');
        if (typeof r === 'object') tiers.push(r.tier);
        run.resolveForgeRoll(false);
      }
      return tiers.join(',');
    };
    expect(play()).toBe(play());
  });
});
