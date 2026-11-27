import { describe, expect, it } from 'vitest';
import { Run } from '../src/core/runState';
import { ECONOMY } from '../src/data/economy';
import { DECOR } from '../src/data/map';
import { ENEMIES } from '../src/data/enemies';
import { TOWERS } from '../src/data/towers';
import type { WaveDef } from '../src/data/waves';
import { bestCells, nextWave, playGreedy, runWave, spendGold } from './support/greedyAi';

const SIX_GOBLINS: WaveDef[] = [{ groups: [{ enemy: 'goblin', count: 6, interval: 1.5 }] }];

describe('Run basics', () => {
  it('starts with the configured gold and castle HP, and a previewable first wave', () => {
    const run = new Run(1);
    expect(run.gold).toBe(ECONOMY.startingGold);
    expect(run.castleHp).toBe(ECONOMY.castleHp);
    expect(run.phase).toBe('prep');
    expect(run.nextWave?.groups.length).toBeGreaterThan(0);
  });

  it('refuses invalid placements', () => {
    const run = new Run(1);
    const portal = run.spawnPoints()[0]!;
    expect(run.placeTower('crossbow', portal.x, portal.z)).toBe('path');
    expect(run.placeTower('crossbow', 999, 999)).toBe('noCell');
    const spot = bestCells(run)[0]!;
    expect(typeof run.placeTower('crossbow', spot.x, spot.z)).toBe('object');
    expect(run.placeTower('crossbow', spot.x, spot.z)).toBe('occupied');
    run.gold = 10;
    const other = bestCells(run)[1]!;
    expect(run.placeTower('crossbow', other.x, other.z)).toBe('gold');
  });

  it('refuses towers that are not unlocked', () => {
    const run = new Run(1, { towers: ['crossbow'] });
    const spot = bestCells(run)[0]!;
    expect(run.placeTower('wizard', spot.x, spot.z)).toBe('locked');
    run.debugUnlockAll();
    expect(typeof run.placeTower('wizard', spot.x, spot.z)).toBe('object');
  });

  it('a defended wave pays kills and the end-of-wave bonus', () => {
    const run = new Run(1, { waves: SIX_GOBLINS.concat(SIX_GOBLINS) });
    for (const c of bestCells(run).slice(0, 2)) run.placeTower('crossbow', c.x, c.z);
    const before = run.gold;
    run.startWave();
    runWave(run);
    expect(run.phase).toBe('prep');
    expect(run.castleHp).toBe(ECONOMY.castleHp);
    const kills = 6 * ENEMIES.goblin.gold;
    expect(run.gold).toBe(before + kills + ECONOMY.waveBonusBase + ECONOMY.waveBonusPerWave);
  });

  it('sells a tower for 70% of what was invested', () => {
    const run = new Run(1);
    const spot = bestCells(run)[0]!;
    const tower = run.placeTower('crossbow', spot.x, spot.z);
    if (typeof tower === 'string') throw new Error(tower);
    run.gold = 1000;
    run.upgradeTower(tower.id, 0);
    const invested = TOWERS.crossbow.cost + 60;
    const refund = run.sellTower(tower.id);
    expect(refund).toBe(Math.floor(invested * 0.7));
    expect(run.towerAt(spot.x, spot.z)).toBeUndefined();
  });
});

describe('Decor', () => {
  it('a tree blocks building until it is cut for its price', () => {
    const run = new Run(1);
    let tree = run.map.cellList.find((c) => c.decor === 'tree');
    for (let i = 0; !tree && i < 20; i++) {
      run.expandMap();
      tree = run.map.cellList.find((c) => c.decor === 'tree');
    }
    if (!tree) throw new Error('No tree found');
    expect(run.placeTower('crossbow', tree.x, tree.z)).toBe('blocked');
    const cost = DECOR.tree.clearCost!;
    const cleared: unknown[] = [];
    run.events.on('decorCleared', (e) => cleared.push(e));

    run.gold = cost - 1;
    expect(run.clearDecor(tree.x, tree.z)).toBe('gold');
    run.gold = 500;
    expect(run.clearDecor(tree.x, tree.z)).toBeNull();
    expect(run.gold).toBe(500 - cost);
    expect(run.map.getCell(tree.x, tree.z)?.decor).toBeUndefined();
    expect(cleared).toEqual([{ x: tree.x, z: tree.z, decor: 'tree', cost }]);
    expect(typeof run.placeTower('crossbow', tree.x, tree.z)).toBe('object');
    expect(run.clearDecor(tree.x, tree.z)).toBe('noDecor');
  });

  it('boulders and graves cannot be removed', () => {
    const run = new Run(2);
    let rock = run.map.cellList.find((c) => c.decor === 'boulder' || c.decor === 'grave');
    for (let i = 0; !rock && i < 30; i++) {
      run.expandMap();
      rock = run.map.cellList.find((c) => c.decor === 'boulder' || c.decor === 'grave');
    }
    if (!rock) throw new Error('No boulder/grave found');
    run.gold = 1000;
    expect(run.clearDecor(rock.x, rock.z)).toBe('notClearable');
  });
});

describe('Full runs', () => {
  it('loses when enemies reach the castle with no defence', () => {
    const run = new Run(1);
    for (let guard = 0; !run.isOver && guard < 30; guard++) {
      nextWave(run);
      runWave(run);
    }
    expect(run.phase).toBe('defeat');
    expect(run.castleHp).toBe(0);
  });

  it('20 waves with both bosses can be won (strong economy)', () => {
    const run = new Run(3);
    let bosses = 0;
    run.events.on('enemyKilled', (e) => {
      if (e.type === 'warlord') bosses++;
    });
    while (!run.isOver) {
      run.debugAddGold(300);
      spendGold(run, 20);
      nextWave(run);
      runWave(run);
    }
    expect(run.phase).toBe('victory');
    expect(run.wave).toBe(20);
    expect(bosses).toBe(2);
  });

  it('the first waves are trivial: crossbows only, average spots, no upgrades, no HP lost', () => {
    for (const seed of [1, 2, 3, 4, 5, 6]) {
      const run = new Run(seed);
      const cells = bestCells(run).slice(6);
      let k = 0;
      for (let w = 0; w < 3; w++) {
        while (run.gold >= 100 && cells[k]) {
          run.placeTower('crossbow', cells[k]!.x, cells[k]!.z);
          k += 6;
        }
        nextWave(run);
        runWave(run);
      }
      expect(run.castleHp, `seed ${seed}`).toBe(run.maxCastleHp);
    }
  });

  it('a sensible strategy (no extra gold) can win all 20 waves', () => {
    const run = new Run(3);
    while (!run.isOver) {
      spendGold(run, 20);
      nextWave(run);
      runWave(run);
    }
    expect(run.phase).toBe('victory');
  });

  it('a player who never upgrades eventually loses', () => {
    const run = new Run(1);
    const cells = bestCells(run).slice(6);
    let k = 0;
    while (!run.isOver) {
      while (run.gold >= 100 && cells[k]) {
        const c = cells[k]!;
        k += 6;
        run.placeTower('crossbow', c.x, c.z);
      }
      nextWave(run);
      runWave(run);
    }
    expect(run.phase).toBe('defeat');
    expect(run.wave).toBeGreaterThanOrEqual(6);
  });

  it('is deterministic for a seed and the same actions', () => {
    const play = () => {
      const run = new Run(7);
      playGreedy(run);
      return { wave: run.wave, gold: run.gold, hp: run.castleHp, phase: run.phase };
    };
    expect(play()).toEqual(play());
  });
});
