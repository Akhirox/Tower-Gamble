import { describe, expect, it } from 'vitest';
import { currentSpeed, type Enemy } from '../src/core/enemies';
import { Run } from '../src/core/runState';
import {
  inGuardZone,
  pathDistanceToRally,
  postOf,
  syncSoldiers,
  type Soldier,
} from '../src/core/soldiers';
import { startingGoldBonus, type Tower } from '../src/core/towers';
import { ECONOMY } from '../src/data/economy';
import { ENEMIES, type EnemyId } from '../src/data/enemies';
import { SOLDIERS } from '../src/data/soldiers';
import { ALL_TOWERS, TOWERS } from '../src/data/towers';
import type { WaveDef } from '../src/data/waves';
import { investEconomy, maybeBuyUnlock, resolveChoices, runWave, spendGold } from '../src/sim/ai';

const DT = 1 / 60;
const BARRACKS = TOWERS.barracks;

function wave(enemy: EnemyId, count: number, interval = 1): WaveDef {
  return { groups: [{ enemy, count, interval, gapBefore: 0 }] };
}

/**
 * A run on the start map with a barracks next to the path, `cellsFromPortal` cells after the
 * portal (so the soldiers have room to walk up the path), and plenty of gold.
 */
function barracksRun(waves: WaveDef[], levels: [number, number] = [0, 0], cellsFromPortal = 7) {
  const run = new Run(1, { waves, towers: ['barracks', 'crossbow'], expansion: 'none' });
  run.gold = 100_000;
  const route = run.map.routeFrom(run.spawnPoints()[0]!);
  const p = route[cellsFromPortal]!;
  const spot = [
    { x: p.x + 1, z: p.z },
    { x: p.x - 1, z: p.z },
    { x: p.x, z: p.z + 1 },
    { x: p.x, z: p.z - 1 },
  ].find((c) => run.checkPlacement('barracks', c.x, c.z) === null)!;
  const tower = run.placeTower('barracks', spot.x, spot.z);
  if (typeof tower === 'string') throw new Error(tower);
  for (const [path, n] of levels.entries()) {
    for (let i = 0; i < n; i++) run.upgradeTower(tower.id, path as 0 | 1);
  }
  return { run, tower, route };
}

/** Lets the soldiers walk to their posts (preparation). */
function settle(run: Run, seconds = 3): void {
  for (let i = 0; i < seconds * 60; i++) run.tick(DT);
}

function tickUntil(run: Run, done: () => boolean, maxSeconds = 120): boolean {
  for (let i = 0; i < maxSeconds * 60; i++) {
    if (done()) return true;
    run.tick(DT);
    if (run.phase !== 'wave') return done();
  }
  return done();
}

const blocked = (run: Run): Enemy[] => run.enemies.filter((e) => e.alive && e.blockedBy !== 0);

describe('barracks: placement, rally point, soldiers', () => {
  it('is the 7th tower, a blocking tower with no mana upkeep', () => {
    expect(ALL_TOWERS).toContain('barracks');
    expect(BARRACKS.attack).toBe('melee');
    expect(BARRACKS.soldiers?.count).toBeGreaterThan(0);
  });

  it('rallies on the nearest path cell in range and spawns its soldiers', () => {
    const { run, tower } = barracksRun([wave('goblin', 1)]);
    expect(tower.rally).not.toBeNull();
    const rally = tower.rally!;
    expect(run.map.getCell(rally.x, rally.z)?.kind).toBe('path');
    expect(Math.hypot(rally.x - tower.x, rally.z - tower.z)).toBeLessThanOrEqual(1);
    const soldiers = run.soldiersOf(tower.id);
    expect(soldiers).toHaveLength(BARRACKS.soldiers!.count);
    // They come out of the barracks and walk to their post.
    settle(run);
    for (const s of soldiers) {
      const post = postOf(rally, s.slot);
      expect(Math.hypot(s.x - post.x, s.z - post.z)).toBeLessThan(0.01);
      expect(s.hp).toBe(BARRACKS.soldiers!.hp);
    }
  });

  it('needs a path cell within range', () => {
    const run = new Run(1, { towers: ['barracks'] });
    run.gold = 10_000;
    // A corner of the start map is more than its range away from any path cell.
    const far = run.map.cellList.find((c) => run.checkPlacement('barracks', c.x, c.z) === 'noPath');
    expect(far).toBeDefined();
    expect(run.placeTower('barracks', far!.x, far!.z)).toBe('noPath');
    // Next to the path it is fine.
    const p = run.map.routeFrom(run.spawnPoints()[0]!)[5]!;
    const ok = [
      { x: p.x + 1, z: p.z },
      { x: p.x - 1, z: p.z },
    ].some((c) => run.checkPlacement('barracks', c.x, c.z) === null);
    expect(ok).toBe(true);
  });

  it('the rally point moves to a path cell in range only', () => {
    const { run, tower, route } = barracksRun([wave('goblin', 1)]);
    const inRange = route.find(
      (c) =>
        (c.x !== tower.rally!.x || c.z !== tower.rally!.z) &&
        Math.hypot(c.x - tower.x, c.z - tower.z) <= BARRACKS.range,
    )!;
    expect(run.setRallyPoint(tower.id, inRange.x, inRange.z)).toBeNull();
    expect(tower.rally).toEqual({ x: inRange.x, z: inRange.z });
    const far = route.find((c) => Math.hypot(c.x - tower.x, c.z - tower.z) > BARRACKS.range + 1)!;
    expect(run.setRallyPoint(tower.id, far.x, far.z)).toBe('badCell');
    expect(run.setRallyPoint(tower.id, tower.x, tower.z)).toBe('badCell');
  });

  it('a Garrison upgrade adds soldiers, a Veterans one makes them tougher', () => {
    const { run, tower } = barracksRun([wave('goblin', 1)]);
    run.upgradeTower(tower.id, 0);
    expect(run.soldiersOf(tower.id)).toHaveLength(BARRACKS.soldiers!.count + 1);
    run.upgradeTower(tower.id, 1);
    const stats = run.statsOf(tower);
    expect(stats.soldierArmor).toBeGreaterThan(BARRACKS.soldiers!.armor);
    expect(stats.damage).toBeGreaterThan(BARRACKS.damage);
  });

  it('selling the barracks removes its soldiers', () => {
    const { run, tower } = barracksRun([wave('goblin', 1)]);
    run.sellTower(tower.id);
    expect(run.soldiers).toHaveLength(0);
  });
});

describe('barracks: blocking and melee', () => {
  it('soldiers walk up the path, block a goblin (it stops) and kill it', () => {
    const { run, tower } = barracksRun([wave('goblin', 1)]);
    settle(run);
    run.startWave();
    expect(tickUntil(run, () => blocked(run).length > 0)).toBe(true);
    const goblin = blocked(run)[0]!;
    // Met in front of the rally point (up the path toward the portal), within the leash.
    const d = pathDistanceToRally(goblin, tower.rally!)!;
    expect(d).toBeGreaterThanOrEqual(-SOLDIERS.chaseBehind);
    expect(d).toBeLessThanOrEqual(SOLDIERS.leash);
    expect(currentSpeed(goblin)).toBe(0);
    const progress = goblin.progress;
    run.tick(DT);
    if (goblin.alive) expect(goblin.progress).toBe(progress);
    runWave(run);
    expect(run.stats.leaked).toBe(0);
    expect(run.stats.killsByTower.barracks).toBe(1);
    expect(tower.kills).toBe(1);
    expect(run.stats.damageByTower.barracks).toBeGreaterThan(0);
  });

  it('one soldier blocks one enemy: extra enemies walk past', () => {
    const { run, tower } = barracksRun([wave('orc', 6, 0.3)]);
    settle(run);
    run.startWave();
    let maxBlocked = 0;
    let passed = false;
    tickUntil(run, () => {
      const b = blocked(run);
      maxBlocked = Math.max(maxBlocked, b.length);
      // Never two enemies on the same soldier.
      expect(new Set(b.map((e) => e.blockedBy)).size).toBe(b.length);
      const alive = run.soldiers.filter((s) => s.alive).length;
      expect(b.length).toBeLessThanOrEqual(alive);
      passed ||= run.enemies.some((e) => (pathDistanceToRally(e, tower.rally!) ?? 0) < -1);
      return run.phase !== 'wave';
    });
    expect(maxBlocked).toBe(BARRACKS.soldiers!.count);
    expect(passed).toBe(true);
  });

  it('a troll kills soldiers; the fallen never come back, the survivors are healed', () => {
    const { run, tower } = barracksRun([wave('troll', 1), wave('goblin', 1)]);
    settle(run);
    const died: number[] = [];
    const back: number[] = [];
    run.events.on('soldierDied', ({ id }) => died.push(id));
    run.events.on('soldierSpawned', ({ id }) => back.push(id));
    run.startWave();
    expect(tickUntil(run, () => died.length > 0)).toBe(true);
    const dead = run.soldiers.find((s) => s.id === died[0])!;
    expect(dead.alive).toBe(false);
    expect(tower.fallen).toContain(dead.slot);
    // The wave ends (the troll walks on or dies): the fallen soldier stays dead.
    expect(tickUntil(run, () => run.phase !== 'wave', 120)).toBe(true);
    expect(back).not.toContain(died[0]);
    expect(run.soldiers.find((s) => s.id === died[0])!.alive).toBe(false);
    for (const s of run.soldiers.filter((x) => x.alive)) expect(s.hp).toBe(s.maxHp);
    // Rebuilding the soldiers (as a resumed game does) does not bring it back either.
    const rebuilt: Soldier[] = [];
    syncSoldiers(rebuilt, tower, run.statsOf(tower), true);
    expect(rebuilt.some((s) => s.slot === dead.slot)).toBe(false);
  });

  it('bosses break free after a few seconds and are never stuck', () => {
    const { run, tower } = barracksRun([wave('warlord', 1)], [3, 1]);
    settle(run);
    let broke = 0;
    run.events.on('enemyBrokeFree', () => broke++);
    run.startWave();
    expect(tickUntil(run, () => blocked(run).length > 0)).toBe(true);
    const boss = blocked(run)[0]!;
    // Held at most maxBlock seconds, then it walks past the rally point.
    expect(tickUntil(run, () => broke > 0, ENEMIES.warlord.maxBlock! + 1)).toBe(true);
    expect(boss.blockedBy).toBe(0);
    expect(
      tickUntil(
        run,
        () => !boss.alive || pathDistanceToRally(boss, tower.rally!)! < -SOLDIERS.chaseBehind,
        60,
      ),
    ).toBe(true);
  });

  it('the Ram is never blocked', () => {
    const { run } = barracksRun([wave('ram', 1)]);
    settle(run);
    run.startWave();
    tickUntil(run, () => {
      expect(blocked(run)).toHaveLength(0);
      return run.phase !== 'wave';
    });
  });

  it('leaping toads jump out of a block', () => {
    const { run } = barracksRun([wave('toad', 1)]);
    settle(run);
    run.startWave();
    expect(tickUntil(run, () => blocked(run).length > 0)).toBe(true);
    const toad = blocked(run)[0]!;
    expect(tickUntil(run, () => !toad.alive || toad.jumpLeft > 0, 10)).toBe(true);
    if (toad.alive) {
      run.tick(DT);
      expect(toad.blockedBy).toBe(0);
    }
  });

  it('soldiers only guard their zone along the path', () => {
    const { run, tower } = barracksRun([wave('goblin', 1)]);
    settle(run);
    run.startWave();
    tickUntil(run, () => run.enemies.length > 0);
    const goblin = run.enemies[0]!;
    // Freshly spawned on the portal, far up the path: out of the zone, nobody goes for it.
    expect(inGuardZone(goblin, tower.rally!)).toBe(false);
    expect(run.soldiers.every((s) => s.targetId === 0)).toBe(true);
  });
});

describe('barracks: save, starting choice, AI', () => {
  it('can be picked at the start or bought during the run', () => {
    const run = new Run(2, { towers: 'choice' });
    expect(run.chooseStartingTowers(['barracks', 'crossbow', 'ice'])).toBeNull();
    expect(run.unlockedTowers.has('barracks')).toBe(true);
    const other = new Run(2, { towers: ['crossbow'] });
    other.gold = 10_000;
    expect(other.buyTowerUnlock('barracks')).toBeNull();
    expect(other.unlockedTowers.has('barracks')).toBe(true);
  });

  it('a slow starting trio gets a starting bonus (2 copies of its cheapest damage tower)', () => {
    expect(startingGoldBonus(['crossbow', 'wizard', 'cannon'])).toBe(0);
    expect(startingGoldBonus(['wizard', 'ice', 'fire'])).toBe(
      2 * TOWERS.wizard.cost - ECONOMY.startingGold,
    );
    expect(startingGoldBonus(['cannon', 'barracks', 'ice'])).toBe(
      2 * TOWERS.cannon.cost - ECONOMY.startingGold,
    );
    // No damage tower at all: the cheapest picked tower counts.
    expect(startingGoldBonus(['barracks', 'fire', 'poison'])).toBe(
      Math.max(0, 2 * TOWERS.barracks.cost - ECONOMY.startingGold),
    );
    const run = new Run(3, { towers: 'choice' });
    run.chooseStartingTowers(['wizard', 'ice', 'fire']);
    expect(run.gold).toBe(2 * TOWERS.wizard.cost);
  });

  /** The simulator's greedy player with a trio that includes the barracks. */
  function play(run: Run, waves: number): void {
    const trio = ['barracks', 'crossbow', 'wizard'] as const;
    for (let i = 0; i < waves && !run.isOver; i++) {
      resolveChoices(run, trio);
      maybeBuyUnlock(run);
      investEconomy(run);
      spendGold(run);
      resolveChoices(run, trio);
      if (!run.startWave()) break;
      runWave(run);
    }
  }

  const state = (run: Run) => JSON.parse(JSON.stringify(run.toSnapshot())) as unknown;

  it('a resumed run with a barracks plays exactly like an uninterrupted one', () => {
    const a = new Run(13, { towers: 'choice' });
    play(a, 6);
    const barracks = a.towers.find((t: Tower) => t.type === 'barracks');
    expect(barracks?.rally).toBeTruthy();
    // The rally point is moved: the save must keep it.
    const route = a.map.routeFrom(a.spawnPoints()[0]!);
    const moved = route.find(
      (c) =>
        a.checkRallyPoint(barracks!.id, c.x, c.z) === null &&
        (c.x !== barracks!.rally!.x || c.z !== barracks!.rally!.z),
    );
    if (moved) a.setRallyPoint(barracks!.id, moved.x, moved.z);
    const b = Run.fromSnapshot(JSON.parse(JSON.stringify(a.toSnapshot())));
    expect(state(b)).toEqual(state(a));
    expect(b.soldiers.map((s) => [s.id, s.hp])).toEqual(a.soldiers.map((s) => [s.id, s.hp]));
    play(a, 6);
    play(b, 6);
    expect(a.wave).toBeGreaterThan(6);
    expect(a.stats.killsByTower.barracks).toBeGreaterThan(0);
    if (a.canSave) expect(state(b)).toEqual(state(a));
    else expect(b.phase).toBe(a.phase);
    expect(b.stats).toEqual(a.stats);
  });
});
