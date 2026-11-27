import { describe, expect, it } from 'vitest';
import { forgeChance, rollForge, type ForgeOutcome } from '../src/core/forge';
import { orientTemplate } from '../src/core/map/tile';
import { TEMPLATES_BY_TYPE } from '../src/core/map/tileTemplates';
import { RandomStream } from '../src/core/rng';
import { Run } from '../src/core/runState';
import { computeStats, upgradeCost } from '../src/core/towers';
import { FORGE } from '../src/data/forge';
import { bestCells } from './support/greedyAi';

const N = 10_000;

function rollMany(chance: number, canCrit: boolean, seed = 1) {
  const rng = new RandomStream(seed);
  const counts: Record<ForgeOutcome, number> = { success: 0, crit: 0, fail: 0, protected: 0 };
  for (let i = 0; i < N; i++) counts[rollForge(chance, rng, canCrit, false)]++;
  return counts;
}

describe('forge odds', () => {
  it('base chances are 80 / 60 / 40 % for levels 1 / 2 / 3', () => {
    expect(
      [1, 2, 3].map((level) => forgeChance({ level, pityStacks: 0, nearAltar: false }).total),
    ).toEqual([0.8, 0.6, 0.4]);
  });

  it('pity adds 10 % per failure and the altar 10 %; never above 100 %', () => {
    const c = forgeChance({ level: 3, pityStacks: 2, nearAltar: true });
    expect(c.total).toBeCloseTo(0.4 + 0.2 + 0.1);
    expect(c.parts.map((p) => p.label)).toHaveLength(3);
    expect(forgeChance({ level: 1, pityStacks: 9, nearAltar: true }).total).toBe(1);
  });

  for (const chance of [0.8, 0.6, 0.4]) {
    it(`statistics over ${N} rolls match ${chance * 100} % (with 5 % crits included)`, () => {
      const c = rollMany(chance, true);
      const success = (c.success + c.crit) / N;
      expect(Math.abs(success - chance)).toBeLessThan(0.015);
      expect(Math.abs(c.crit / N - FORGE.critChance)).toBeLessThan(0.008);
      expect(c.fail / N).toBeCloseTo(1 - success, 5);
    });
  }

  it('a starred tower never crits again (its crits become plain successes)', () => {
    const c = rollMany(0.6, false, 7);
    expect(c.crit).toBe(0);
    expect(Math.abs(c.success / N - 0.6)).toBeLessThan(0.015);
  });

  it('a protection stone turns failures into "protected"', () => {
    const rng = new RandomStream(3);
    let protectedCount = 0;
    for (let i = 0; i < 1000; i++) {
      const o = rollForge(0.4, rng, true, true);
      expect(o).not.toBe('fail');
      if (o === 'protected') protectedCount++;
    }
    expect(protectedCount).toBeGreaterThan(500);
  });
});

function setup(seed = 1) {
  const run = new Run(seed, { expansion: 'none' });
  run.gold = 100_000;
  const spot = bestCells(run)[0]!;
  const tower = run.placeTower('crossbow', spot.x, spot.z);
  if (typeof tower === 'string') throw new Error(tower);
  return { run, tower };
}

describe('forge in a run', () => {
  it('costs half the normal upgrade price', () => {
    const { run, tower } = setup();
    expect(run.forgeCost(tower, 0)).toBe(Math.round(upgradeCost('crossbow', 1) / 2));
    const gold = run.gold;
    run.forge(tower.id, 0);
    expect(run.gold).toBe(gold - run.forgeCost({ ...tower, levels: [0, 0] }, 0));
  });

  it('success gains the level and resets pity; failure loses a level and adds pity', () => {
    const { run, tower } = setup();
    run.debugForgeOutcome = 'success';
    run.forge(tower.id, 0);
    run.forge(tower.id, 0);
    expect(tower.levels).toEqual([2, 0]);
    run.debugForgeOutcome = 'fail';
    run.forge(tower.id, 0);
    expect(tower.levels).toEqual([1, 0]);
    expect(tower.pity).toBe(1);
    expect(run.forgeChanceFor(tower, 0).total).toBeCloseTo(0.6 + 0.1);
    run.debugForgeOutcome = 'success';
    run.forge(tower.id, 0);
    expect(tower.pity).toBe(0);
  });

  it('failing at level 0 only loses the gold', () => {
    const { run, tower } = setup();
    run.debugForgeOutcome = 'fail';
    const result = run.forge(tower.id, 1);
    expect(typeof result === 'object' && result.levelAfter).toBe(0);
    expect(tower.levels).toEqual([0, 0]);
  });

  it('a critical makes the tower "Forgée ★" (+15 % damage) once', () => {
    const { run, tower } = setup();
    run.debugForgeOutcome = 'crit';
    run.forge(tower.id, 0);
    expect(tower.starred).toBe(true);
    expect(tower.levels[0]).toBe(1);
    const plain = computeStats('crossbow', [1, 0]);
    expect(run.statsOf(tower).damage).toBeCloseTo(plain.damage * (1 + FORGE.starDamageBonus));
    // The real roll can't crit a second time.
    run.debugForgeOutcome = null;
    for (let i = 0; i < 200 && tower.levels[0] < 3; i++) run.forge(tower.id, 0);
    expect(run.stats.forges.crits).toBe(1);
  });

  it('a protection stone saves the level once, then is consumed', () => {
    const { run, tower } = setup();
    run.debugAddForgeItems(1);
    run.debugForgeOutcome = 'success';
    run.forge(tower.id, 0);
    expect(run.equipProtection(tower.id)).toBe(true);
    expect(run.protectionStones).toBe(0);
    // Real failing roll with the stone on: forced via a 0 % context is not possible,
    // so roll until a failure happens.
    run.debugForgeOutcome = null;
    let saved = false;
    for (let i = 0; i < 100 && !saved; i++) {
      const r = run.forge(tower.id, 0);
      if (typeof r === 'object' && r.outcome === 'protected') saved = true;
      if (typeof r === 'object' && r.outcome === 'fail') throw new Error('stone ignored');
    }
    expect(saved).toBe(true);
    expect(tower.protected).toBe(false);
  });

  it('forge tokens pay instead of gold', () => {
    const { run, tower } = setup();
    run.debugAddForgeItems(1);
    const gold = run.gold;
    run.forge(tower.id, 0, 'token');
    expect(run.gold).toBe(gold);
    expect(run.forgeTokens).toBe(0);
    expect(run.forge(tower.id, 0, 'token')).toBe('noToken');
  });

  it('respects the path lock and max level like a normal upgrade', () => {
    const { run, tower } = setup();
    tower.levels = [2, 1];
    expect(run.forge(tower.id, 1)).toBe('locked');
    tower.levels = [3, 0];
    expect(run.forge(tower.id, 0)).toBe('max');
  });

  it('works during a wave', () => {
    const { run, tower } = setup();
    run.startWave();
    for (let i = 0; i < 120; i++) run.tick(1 / 60);
    expect(run.phase).toBe('wave');
    expect(typeof run.forge(tower.id, 0)).toBe('object');
  });

  it('a forge altar nearby adds 10 %', () => {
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
    expect(run.isNearAltar(tower)).toBe(true);
    expect(run.forgeChanceFor(tower, 0).total).toBeCloseTo(0.9);
  });

  it('the forge uses the gamble RNG stream: same seed, same results', () => {
    const play = () => {
      const { run, tower } = setup(9);
      const outcomes: string[] = [];
      for (let i = 0; i < 20; i++) {
        tower.levels = [0, 0];
        const r = run.forge(tower.id, 0);
        if (typeof r === 'object') outcomes.push(r.outcome);
      }
      return outcomes.join(',');
    };
    expect(play()).toBe(play());
  });
});
