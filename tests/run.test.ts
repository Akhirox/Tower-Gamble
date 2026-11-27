import { describe, expect, it } from 'vitest';
import { createEnemy, damageAfterArmor, moveEnemy, scaledHp } from '../src/core/enemies';
import { isPathKind } from '../src/core/map/grid';
import { Run } from '../src/core/runState';
import { createTower, findFirstTarget } from '../src/core/towers';
import { buildSpawnSchedule } from '../src/core/waves';
import { ECONOMY } from '../src/data/economy';
import { ENEMIES } from '../src/data/enemies';
import { TOWERS } from '../src/data/towers';
import type { WaveDef } from '../src/data/waves';

const DT = 1 / 60;

function runUntilWaveEnds(run: Run, maxSeconds = 300): void {
  for (let i = 0; i < maxSeconds * 60 && run.phase === 'wave'; i++) run.tick(DT);
}

/** Buildable cells sorted by how much of the route they cover (best first). */
function bestCells(run: Run): { x: number; z: number }[] {
  const route = run.map.routeFrom(run.spawnPoints()[0]!);
  const range = TOWERS.crossbow.range;
  return run.map.cellList
    .filter((c) => !isPathKind(c.kind))
    .map((c) => ({
      c,
      cover: route.filter((p) => (p.x - c.x) ** 2 + (p.z - c.z) ** 2 <= range * range).length,
    }))
    .sort((a, b) => b.cover - a.cover || a.c.x - b.c.x || a.c.z - b.c.z)
    .map((e) => e.c);
}

describe('enemies', () => {
  it('scales HP with the wave number', () => {
    expect(scaledHp('goblin', 1)).toBe(30);
    expect(scaledHp('goblin', 6)).toBe(48);
  });

  it('walks the route at its speed and reaches the end', () => {
    const route = [
      { x: 0, z: 0 },
      { x: 1, z: 0 },
      { x: 2, z: 0 },
    ];
    const e = createEnemy(1, 'goblin', 1, route);
    let arrived = false;
    let ticks = 0;
    while (!arrived && ticks < 1000) {
      arrived = moveEnemy(e, DT);
      ticks++;
    }
    expect(ticks / 60).toBeCloseTo(2 / ENEMIES.goblin.speed, 1);
    expect(e.x).toBe(2);
  });

  it('armor reduces physical damage (min 1) but not magic', () => {
    expect(damageAfterArmor(8, 'physical', 3)).toBe(5);
    expect(damageAfterArmor(2, 'physical', 5)).toBe(1);
    expect(damageAfterArmor(8, 'magic', 5)).toBe(8);
  });
});

describe('towers', () => {
  it('targets the first enemy (closest to the castle) in range', () => {
    const route = Array.from({ length: 10 }, (_, i) => ({ x: i, z: 0 }));
    const back = createEnemy(1, 'goblin', 1, route);
    const front = createEnemy(2, 'goblin', 1, route);
    const far = createEnemy(3, 'goblin', 1, route);
    back.progress = 2;
    back.x = 2;
    front.progress = 4;
    front.x = 4;
    far.progress = 9;
    far.x = 9;
    const tower = createTower(10, 'crossbow', 3, 1);
    expect(findFirstTarget(tower, [back, front, far])?.id).toBe(2);
  });
});

describe('waves', () => {
  it('builds a timed schedule spread across portals', () => {
    const wave: WaveDef = {
      groups: [
        { enemy: 'goblin', count: 3, interval: 1 },
        { enemy: 'goblin', count: 2, interval: 0.5 },
      ],
    };
    const s = buildSpawnSchedule(wave, 2);
    expect(s.map((e) => e.time)).toEqual([0, 1, 2, 4, 4.5]);
    expect(s.map((e) => e.spawnIndex)).toEqual([0, 1, 0, 1, 0]);
  });
});

describe('Run', () => {
  it('starts with the configured gold and castle HP', () => {
    const run = new Run(1);
    expect(run.gold).toBe(ECONOMY.startingGold);
    expect(run.castleHp).toBe(ECONOMY.castleHp);
    expect(run.phase).toBe('prep');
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

  it('charges the tower cost', () => {
    const run = new Run(1);
    const spot = bestCells(run)[0]!;
    run.placeTower('crossbow', spot.x, spot.z);
    expect(run.gold).toBe(ECONOMY.startingGold - TOWERS.crossbow.cost);
  });

  it('loses when goblins reach the castle with no defence', () => {
    const run = new Run(1);
    let guard = 0;
    while (!run.isOver && guard++ < 10) {
      run.startWave();
      runUntilWaveEnds(run);
    }
    expect(run.phase).toBe('defeat');
    expect(run.castleHp).toBe(0);
  });

  it('a defended wave pays kills and the end-of-wave bonus', () => {
    const run = new Run(1);
    for (const c of bestCells(run).slice(0, 2)) run.placeTower('crossbow', c.x, c.z);
    const before = run.gold;
    run.startWave();
    runUntilWaveEnds(run);
    expect(run.phase).toBe('prep');
    expect(run.castleHp).toBe(ECONOMY.castleHp);
    const kills = 6 * ENEMIES.goblin.gold;
    expect(run.gold).toBe(before + kills + ECONOMY.waveBonusBase + ECONOMY.waveBonusPerWave);
  });

  it('a sensible player can win the 5 waves', () => {
    const run = new Run(42);
    const spots = bestCells(run);
    let next = 0;
    while (!run.isOver) {
      while (run.gold >= TOWERS.crossbow.cost && next < spots.length) {
        const s = spots[next++]!;
        run.placeTower('crossbow', s.x, s.z);
      }
      run.startWave();
      runUntilWaveEnds(run);
    }
    expect(run.phase).toBe('victory');
    expect(run.wave).toBe(5);
  });

  it('is deterministic for a seed and the same actions', () => {
    const play = () => {
      const run = new Run(7);
      const s = bestCells(run)[0]!;
      run.placeTower('crossbow', s.x, s.z);
      run.startWave();
      runUntilWaveEnds(run);
      return { gold: run.gold, hp: run.castleHp };
    };
    expect(play()).toEqual(play());
  });
});
