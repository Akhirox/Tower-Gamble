import { describe, expect, it } from 'vitest';
import {
  isMagicTower,
  manaEfficiency,
  MINE_MAX_LEVEL,
  mineIncome,
  mineUpgradeCost,
  stepMana,
} from '../src/core/mana';
import { createStartMap } from '../src/core/map/expansion';
import { isBlocked } from '../src/core/map/grid';
import { drawOffers } from '../src/core/map/tileDeck';
import { orientTemplate } from '../src/core/map/tile';
import { TEMPLATES_BY_TYPE } from '../src/core/map/tileTemplates';
import { RandomStream } from '../src/core/rng';
import { Run } from '../src/core/runState';
import { poisonDps } from '../src/core/towers';
import { ECONOMY } from '../src/data/economy';
import { EXTRACTOR, MANA } from '../src/data/mana';
import { MINE, TILE_DECK, type FeatureId } from '../src/data/tiles';
import { ALL_TOWERS, type TowerId } from '../src/data/towers';
import type { WaveDef } from '../src/data/waves';
import { runWave } from './support/greedyAi';

const DT = 1 / 60;

/** Waves with nothing in them: they end on the first tick. */
const emptyWaves = (n: number): WaveDef[] => Array.from({ length: n }, () => ({ groups: [] }));

/** A run whose second tile carries these features. */
function runWith(features: FeatureId[], seed = 5, waves: WaveDef[] = emptyWaves(20)): Run {
  const run = new Run(seed, { expansion: 'none', waves, cards: false });
  run.map.placeOnExit(
    run.map.openExits()[0]!,
    orientTemplate(TEMPLATES_BY_TYPE.straight[0]!, 'S'),
    {
      rarity: 'rare',
      features,
      cursed: false,
      mystery: false,
    },
  );
  return run;
}

function cellOf(run: Run, feature: FeatureId) {
  return run.map.cellList.find((c) => c.feature === feature)!;
}

/** Free buildable cells of the run's map. */
function freeCells(run: Run) {
  return run.map.cellList.filter(
    (c) => c.kind !== 'path' && c.kind !== 'castle' && !isBlocked(c) && !run.towerAt(c.x, c.z),
  );
}

function place(run: Run, type: TowerId, count: number) {
  const cells = freeCells(run);
  const towers = [];
  for (let i = 0; i < count; i++) {
    const c = cells[i]!;
    const t = run.placeTower(type, c.x, c.z);
    if (typeof t === 'string') throw new Error(t);
    towers.push(t);
  }
  return towers;
}

/** Starts a long wave (one slow troll) with an empty reserve: efficiency = supply / demand. */
function startDrainedWave(run: Run): void {
  expect(run.startWave()).toBe(true);
  run.manaReserve = 0;
  run.tick(DT);
}

describe('gold mine levels (Phase 11)', () => {
  it('a mine goes from level 1 to 3 and pays more each level', () => {
    const run = runWith(['goldVein']);
    const vein = cellOf(run, 'goldVein');
    run.gold = MINE.cost + mineUpgradeCost(1) + mineUpgradeCost(2);
    expect(run.upgradeMine(vein.x, vein.z)).toBe('noMine');
    expect(run.buildMine(vein.x, vein.z)).toBeNull();
    expect(run.mineAt(vein.x, vein.z)?.level).toBe(1);
    expect(run.upgradeMine(vein.x, vein.z)).toBeNull();
    expect(run.upgradeMine(vein.x, vein.z)).toBeNull();
    expect(run.gold).toBe(0);
    expect(run.mineAt(vein.x, vein.z)?.level).toBe(MINE_MAX_LEVEL);
    run.gold = 10_000;
    expect(run.upgradeMine(vein.x, vein.z)).toBe('max');
    run.gold = 0;
    run.startWave();
    runWave(run);
    expect(run.gold).toBe(ECONOMY.waveBonusBase + ECONOMY.waveBonusPerWave + mineIncome(3));
  });

  it('income and prices come from data: more gold at every level', () => {
    expect(MINE_MAX_LEVEL).toBe(3);
    expect(mineIncome(1)).toBe(MINE.goldPerWave);
    expect(mineIncome(2)).toBe(MINE.upgrades[0]!.goldPerWave);
    expect(mineIncome(3)).toBe(MINE.upgrades[1]!.goldPerWave);
    expect(mineIncome(2)).toBeGreaterThan(mineIncome(1));
    expect(mineIncome(3)).toBeGreaterThan(mineIncome(2));
    expect(mineUpgradeCost(1)).toBe(MINE.upgrades[0]!.cost);
    expect(mineUpgradeCost(3)).toBe(Infinity);
    expect(mineIncome(2, true)).toBe(Math.round(mineIncome(2) * MINE.unstable.goldMult));
  });

  it('an upgrade needs the gold', () => {
    const run = runWith(['goldVein']);
    const vein = cellOf(run, 'goldVein');
    run.gold = MINE.cost;
    run.buildMine(vein.x, vein.z);
    expect(run.upgradeMine(vein.x, vein.z)).toBe('gold');
  });
});

describe('unstable vein (Phase 11)', () => {
  /** A level-2 mine with its vein unstable. */
  function unstableMine(seed: number) {
    const run = runWith(['goldVein'], seed);
    const vein = cellOf(run, 'goldVein');
    run.gold = MINE.cost + mineUpgradeCost(1);
    run.buildMine(vein.x, vein.z);
    expect(run.setMineUnstable(vein.x, vein.z, true)).toBe('level');
    run.upgradeMine(vein.x, vein.z);
    expect(run.setMineUnstable(vein.x, vein.z, true)).toBeNull();
    return { run, mine: run.mineAt(vein.x, vein.z)! };
  }

  it('pays more, and a collapse sends the mine back to level 1 with a stable vein', () => {
    for (let seed = 1; seed < 200; seed++) {
      const { run, mine } = unstableMine(seed);
      let collapsed = false;
      run.events.on('mineCollapsed', () => (collapsed = true));
      run.startWave();
      runWave(run);
      const bonus = ECONOMY.waveBonusBase + ECONOMY.waveBonusPerWave;
      // The wave's gold is paid before the collapse roll.
      expect(run.gold).toBe(bonus + mineIncome(2, true));
      if (!collapsed) {
        expect(mine.level).toBe(2);
        expect(mine.unstable).toBe(true);
        continue;
      }
      expect(mine.level).toBe(MINE.unstable.collapseLevel);
      expect(mine.unstable).toBe(false);
      expect(run.stats.minesCollapsed).toBe(1);
      return;
    }
    throw new Error('no collapse in 200 seeds');
  });

  it('collapses with the displayed chance, the same way for the same seed', () => {
    const collapseWave = (seed: number) => {
      const { run, mine } = unstableMine(seed);
      for (let w = 1; w <= 20; w++) {
        run.startWave();
        runWave(run);
        if (!mine.unstable) return w;
      }
      return 0;
    };
    let rolls = 0;
    let collapses = 0;
    for (let seed = 1; seed <= 400; seed++) {
      const w = collapseWave(seed);
      expect(collapseWave(seed)).toBe(w);
      rolls += w === 0 ? 20 : w;
      if (w > 0) collapses++;
    }
    expect(Math.abs(collapses / rolls - MINE.unstable.collapseChance)).toBeLessThan(0.02);
  });

  it('the collapse roll uses the gamble stream only (map, waves, loot, mana untouched)', () => {
    const safe = unstableMine(9);
    safe.run.setMineUnstable(safe.mine.x, safe.mine.z, false);
    const risky = unstableMine(9);
    for (const r of [safe.run, risky.run]) {
      r.startWave();
      runWave(r);
    }
    for (const stream of ['map', 'waves', 'loot', 'mana', 'combat'] as const) {
      expect(risky.run.rng[stream].getState(), stream).toBe(safe.run.rng[stream].getState());
    }
    expect(risky.run.rng.gamble.getState()).not.toBe(safe.run.rng.gamble.getState());
  });

  it('the safe option is always there: the vein can be stabilised at any time', () => {
    const { run, mine } = unstableMine(3);
    expect(run.setMineUnstable(mine.x, mine.z, false)).toBeNull();
    expect(mine.unstable).toBe(false);
    run.startWave();
    runWave(run);
    expect(mine.level).toBe(2);
  });
});

describe('mana sources and extractors (Phase 12)', () => {
  it('an extractor on a mana source adds its production', () => {
    const run = runWith(['manaSource']);
    const source = cellOf(run, 'manaSource');
    expect(isBlocked(source)).toBe(true);
    expect(run.manaProduction).toBe(MANA.castleProduction);
    run.gold = EXTRACTOR.cost;
    expect(run.buildExtractor(source.x, source.z)).toBeNull();
    expect(run.buildExtractor(source.x, source.z)).toBe('built');
    expect(run.gold).toBe(0);
    expect(run.manaProduction).toBe(MANA.castleProduction + EXTRACTOR.manaPerSecond);
  });

  it('mines and extractors can go on any free cell, at a reduced yield', () => {
    const run = runWith([]);
    run.gold = 10_000;
    const free = run.map.cellList.filter(
      (c) =>
        c.kind === 'grass' && !isBlocked(c) && run.checkPlacement('crossbow', c.x, c.z) === null,
    );
    const [a, b, c] = free;
    const path = run.map.cellList.find((x) => x.kind === 'path')!;
    expect(run.buildExtractor(path.x, path.z)).toBe('path');
    expect(run.buildMine(path.x, path.z)).toBe('path');
    expect(run.buildExtractor(a!.x, a!.z)).toBeNull();
    expect(run.manaProduction).toBe(
      MANA.castleProduction + EXTRACTOR.manaPerSecond * EXTRACTOR.offSourceMult,
    );
    // The cell is taken: no tower, no mine on top of it.
    expect(run.checkPlacement('crossbow', a!.x, a!.z)).toBe('occupied');
    expect(run.buildMine(a!.x, a!.z)).toBe('occupied');
    expect(run.buildMine(b!.x, b!.z)).toBeNull();
    expect(run.mineGold(run.mineAt(b!.x, b!.z)!, 1)).toBe(
      Math.round(MINE.goldPerWave * MINE.offVeinMult),
    );
    run.placeTower('crossbow', c!.x, c!.z);
    expect(run.buildMine(c!.x, c!.z)).toBe('occupied');
  });

  it('mana sources come on featured tiles from the mana stream; the map stream is untouched', () => {
    const map = createStartMap(new RandomStream(3));
    const plain = new RandomStream(42);
    const withMana = new RandomStream(42);
    const manaRng = new RandomStream(7);
    let featured = 0;
    let sources = 0;
    for (let i = 0; i < 3000; i++) {
      const a = drawOffers(map, plain);
      const b = drawOffers(map, withMana, 1, manaRng);
      expect(b.map((o) => [o.type, o.rarity, o.cursed, o.mystery])).toEqual(
        a.map((o) => [o.type, o.rarity, o.cursed, o.mystery]),
      );
      a.forEach((o, k) => {
        const f = b[k]!.features;
        expect(f.slice(1)).toEqual(o.features.slice(1));
        if (o.features.length === 0) return;
        featured++;
        if (f[0] === 'manaSource') sources++;
        else expect(f[0]).toBe(o.features[0]);
      });
      expect(a.every((o) => !o.features.includes('manaSource'))).toBe(true);
    }
    expect(Math.abs(sources / featured - TILE_DECK.manaSourceChance)).toBeLessThan(0.03);
  });
});

describe('mana upkeep and efficiency (Phase 12)', () => {
  const longWave: WaveDef[] = Array.from({ length: 20 }, () => ({
    groups: [{ enemy: 'troll', count: 1, interval: 1 }],
  }));

  it('only the Wizard, Ice, Fire and Poison towers are magic', () => {
    const magic = ALL_TOWERS.filter(isMagicTower);
    expect(magic.sort()).toEqual(['fire', 'ice', 'poison', 'wizard']);
    for (const t of ALL_TOWERS) expect(MANA.upkeep[t] >= 0).toBe(true);
  });

  it('efficiency = supply / demand, capped at 1, never below the minimum', () => {
    expect(manaEfficiency(7, 10)).toBeCloseTo(0.7);
    expect(manaEfficiency(10, 7)).toBe(1);
    expect(manaEfficiency(0, 10)).toBe(MANA.minEfficiency);
    expect(manaEfficiency(0, 0)).toBe(1);
    // The reserve pays first, then the production.
    expect(stepMana(10, 0, 5, 1)).toEqual({ efficiency: 1, reserve: 5 });
    const short = stepMana(1, 2, 5, 1);
    expect(short.efficiency).toBeCloseTo(0.6);
    expect(short.reserve).toBe(0);
    expect(stepMana(0, 100, 0, 1).reserve).toBe(MANA.reserve);
  });

  it('the upkeep of the towers adds up; Crossbow and Cannon cost nothing', () => {
    const run = new Run(4, { towers: [...ALL_TOWERS], expansion: 'none', waves: longWave });
    run.gold = 10_000;
    place(run, 'crossbow', 2);
    place(run, 'cannon', 2);
    expect(run.manaDemand).toBe(0);
    place(run, 'wizard', 2);
    place(run, 'ice', 1);
    place(run, 'poison', 1);
    expect(run.manaDemand).toBeCloseTo(
      2 * MANA.upkeep.wizard + MANA.upkeep.ice + MANA.upkeep.poison,
    );
  });

  it('70 % of the mana needed gives 70 % of the fire rate to every magic tower', () => {
    const run = runWith(['manaSource'], 6, longWave);
    run.unlockedTowers.add('poison');
    run.gold = 100_000;
    const source = cellOf(run, 'manaSource');
    run.buildExtractor(source.x, source.z);
    const production = MANA.castleProduction + EXTRACTOR.manaPerSecond;
    // Wizards until the demand is production / 0.7.
    const wizards = Math.round(production / 0.7 / MANA.upkeep.wizard);
    expect(production / (wizards * MANA.upkeep.wizard)).toBeCloseTo(0.7);
    const [wizard] = place(run, 'wizard', wizards);
    const [crossbow] = place(run, 'crossbow', 1);
    const [cannon] = place(run, 'cannon', 1);
    const base = {
      wizard: run.statsOf(wizard!).fireRate,
      crossbow: run.statsOf(crossbow!).fireRate,
      cannon: run.statsOf(cannon!).fireRate,
    };
    startDrainedWave(run);
    expect(run.manaEfficiency).toBeCloseTo(0.7);
    expect(run.statsOf(wizard!).fireRate).toBeCloseTo(base.wizard * 0.7);
    expect(run.statsOf(crossbow!).fireRate).toBeCloseTo(base.crossbow);
    expect(run.statsOf(cannon!).fireRate).toBeCloseTo(base.cannon);
  });

  it('poison clouds lose damage with the efficiency, never below the minimum', () => {
    const run = new Run(4, { towers: [...ALL_TOWERS], expansion: 'none', waves: longWave });
    run.gold = 10_000;
    const [cloud] = place(run, 'poison', 1);
    const fullDps = poisonDps(run.statsOf(cloud!));
    run.debugMana = 'dry';
    let shortage = 0;
    run.events.on('manaShortage', () => shortage++);
    startDrainedWave(run);
    for (let i = 0; i < 120; i++) run.tick(DT);
    expect(run.manaEfficiency).toBe(MANA.minEfficiency);
    expect(poisonDps(run.statsOf(cloud!))).toBeCloseTo(fullDps * MANA.minEfficiency);
    expect(shortage).toBe(1);
  });

  it('the castle reserve covers the start of a wave, then the production alone counts', () => {
    const run = new Run(4, { towers: [...ALL_TOWERS], expansion: 'none', waves: longWave });
    run.gold = 100_000;
    const wizards = Math.ceil((MANA.castleProduction * 2) / MANA.upkeep.wizard);
    place(run, 'wizard', wizards);
    const settled = MANA.castleProduction / (wizards * MANA.upkeep.wizard);
    expect(run.manaEfficiency).toBeCloseTo(settled); // forecast during the preparation
    run.startWave();
    run.tick(DT);
    expect(run.manaEfficiency).toBe(1);
    // Deficit per second = demand - production: the reserve lasts reserve / deficit seconds.
    const seconds = MANA.reserve / (wizards * MANA.upkeep.wizard - MANA.castleProduction);
    for (let t = 0; t < seconds + 1; t += DT) run.tick(DT);
    expect(run.manaEfficiency).toBeCloseTo(settled);
  });
});
