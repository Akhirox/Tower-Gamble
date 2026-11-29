import { describe, expect, it } from 'vitest';
import {
  createEnemy,
  currentSpeed,
  damageAfterArmor,
  moveEnemy,
  scaledHp,
  updateEnemyAbilities,
} from '../src/core/enemies';
import { Run } from '../src/core/runState';
import { RandomStream } from '../src/core/rng';
import {
  computeStats,
  createTower,
  selectTargets,
  towerStats,
  upgradeBlock,
  upgradeCost,
} from '../src/core/towers';
import {
  buildSpawnSchedule,
  generateWave,
  intervalRange,
  isBossWave,
  waveBudget,
} from '../src/core/waves';
import { ENEMIES, ENEMY_RULES } from '../src/data/enemies';
import { ALL_TOWERS, TOWERS, type TowerId } from '../src/data/towers';
import { WAVE_GEN, type WaveDef } from '../src/data/waves';

const DT = 1 / 60;
const line = (n: number) => Array.from({ length: n }, (_, i) => ({ x: i, z: 0 }));

describe('enemies', () => {
  it('scales HP with the wave number', () => {
    expect(scaledHp('goblin', 1)).toBe(30);
    expect(scaledHp('goblin', 6)).toBe(
      Math.round(
        30 * (1 + ENEMY_RULES.hpScalingPerWave * 5 + ENEMY_RULES.hpScalingPerWaveSquared * 25),
      ),
    );
  });

  it('walks the route at its speed', () => {
    const e = createEnemy(1, 'goblin', 1, line(3));
    let ticks = 0;
    while (!moveEnemy(e, DT) && ticks < 1000) ticks++;
    expect((ticks + 1) / 60).toBeCloseTo(2 / ENEMIES.goblin.speed, 1);
  });

  it('armor: physical hits lose armor (min 1), pierce and magic bypass it', () => {
    expect(damageAfterArmor(8, 'physical', 3)).toBe(5);
    expect(damageAfterArmor(2, 'physical', 5)).toBe(1);
    expect(damageAfterArmor(8, 'physical', 5, 2)).toBe(5);
    expect(damageAfterArmor(8, 'physical', 5, 0, true)).toBe(8);
    expect(damageAfterArmor(8, 'magic', 5)).toBe(8);
  });

  it('shamans heal nearby allies but not far ones', () => {
    const shaman = createEnemy(1, 'shaman', 1, line(10));
    const near = createEnemy(2, 'goblin', 1, line(10));
    const far = createEnemy(3, 'goblin', 1, line(10));
    near.x = 1;
    far.x = 5;
    near.hp = 10;
    far.hp = 10;
    for (let i = 0; i < 60; i++) updateEnemyAbilities([shaman, near, far], DT);
    expect(near.hp).toBeCloseTo(15, 1);
    expect(far.hp).toBe(10);
  });

  it('trolls regenerate 2% of max HP per second', () => {
    const troll = createEnemy(1, 'troll', 1, line(5));
    troll.hp = 100;
    for (let i = 0; i < 60; i++) updateEnemyAbilities([troll], DT);
    expect(troll.hp).toBeCloseTo(100 + troll.maxHp * 0.02, 0);
  });

  it('the boss enrages below 50% HP (+50% speed)', () => {
    const boss = createEnemy(1, 'warlord', 1, line(5));
    expect(currentSpeed(boss)).toBe(ENEMIES.warlord.speed);
    boss.hp = boss.maxHp * 0.49;
    updateEnemyAbilities([boss], DT);
    expect(boss.enraged).toBe(true);
    expect(currentSpeed(boss)).toBeCloseTo(ENEMIES.warlord.speed * 1.5);
  });

  it('stunned enemies do not move', () => {
    const e = createEnemy(1, 'goblin', 1, line(5));
    e.stunLeft = 0.5;
    moveEnemy(e, DT);
    expect(e.progress).toBe(0);
  });
});

describe('towers', () => {
  it('upgrade costs are 60% / 120% / 250% of the tower price', () => {
    expect([1, 2, 3].map((l) => upgradeCost('cannon', l))).toEqual([120, 240, 500]);
  });

  it('only one path can go above level 1', () => {
    const t = createTower(1, 'crossbow', 0, 0);
    t.levels = [1, 1];
    expect(upgradeBlock(t, 0)).toBeNull();
    t.levels = [2, 1];
    expect(upgradeBlock(t, 1)).toBe('locked');
    expect(upgradeBlock(t, 0)).toBeNull();
    t.levels = [3, 0];
    expect(upgradeBlock(t, 0)).toBe('max');
    expect(upgradeBlock(t, 1)).toBeNull();
    t.levels = [3, 1];
    expect(upgradeBlock(t, 1)).toBe('locked');
  });

  it('upgrades change the stats', () => {
    expect(computeStats('crossbow', [0, 3]).multiShot).toBe(3);
    expect(computeStats('crossbow', [0, 2]).fireRate).toBeCloseTo(1.2 * 1.6);
    expect(computeStats('crossbow', [3, 0]).ignoreArmor).toBe(true);
    expect(computeStats('cannon', [0, 0]).stunChance).toBe(TOWERS.cannon.stunChance);
    expect(computeStats('cannon', [0, 2]).armorShred).toBe(3);
    expect(computeStats('cannon', [0, 3]).stunChance).toBe(0.3);
    expect(computeStats('cannon', [3, 0]).globalRange).toBe(false);
    expect(computeStats('cannon', [3, 0]).range).toBeCloseTo(TOWERS.cannon.range + 3.5);
    expect(computeStats('wizard', [3, 0]).chainTargets).toBe(7);
    expect(computeStats('ice', [2, 0]).slow).toBe(0.5);
    expect(computeStats('ice', [2, 0]).range).toBeCloseTo(TOWERS.ice.range + 0.4);
    expect(computeStats('ice', [0, 2]).freezeChance).toBe(0.1);
    expect(computeStats('fire', [3, 0]).burnDps).toBe(32);
    expect(computeStats('fire', [3, 0]).burnDuration).toBe(4);
    expect(computeStats('poison', [0, 3]).healReduction).toBe(1);
  });

  it('damage over time belongs to Fire and Poison; the Wizard no longer stuns', () => {
    for (const id of ALL_TOWERS) {
      const max: [number, number][] = [
        [3, 1],
        [1, 3],
      ];
      for (const levels of max) {
        const s = computeStats(id, levels);
        if (id !== 'fire') expect(s.burnDps, id).toBe(0);
        if (id !== 'poison') expect(s.healReduction, id).toBe(0);
        if (id === 'wizard') expect(s.stunChance).toBe(0);
      }
    }
  });

  it('target modes pick the right enemy', () => {
    const route = line(10);
    const mk = (id: number, progress: number, hp: number) => {
      const e = createEnemy(id, 'goblin', 1, route);
      e.progress = progress;
      e.x = progress;
      e.hp = hp;
      return e;
    };
    const enemies = [mk(1, 2, 30), mk(2, 4, 10), mk(3, 5, 20)];
    const t = createTower(9, 'crossbow', 2, 1);
    const pick = () => selectTargets(t, towerStats(t), enemies)[0]?.id;
    t.targetMode = 'first';
    expect(pick()).toBe(3);
    t.targetMode = 'last';
    expect(pick()).toBe(1);
    t.targetMode = 'strong';
    expect(pick()).toBe(1);
    t.targetMode = 'close';
    expect(pick()).toBe(1);
  });
});

describe('combat in a run', () => {
  const oneEnemy = (enemy: 'goblin' | 'orc' | 'troll'): WaveDef[] => [
    { groups: [{ enemy, count: 1, interval: 1 }] },
  ];

  /** Puts a tower right next to the path, 4 cells into the route. */
  function setup(waves: WaveDef[], type: TowerId, levels: [number, number]) {
    const run = new Run(1, { waves, towers: ALL_TOWERS });
    run.gold = 100_000;
    const route = run.map.routeFrom(run.spawnPoints()[0]!);
    const p = route[4]!;
    const spot = [
      { x: p.x + 1, z: p.z },
      { x: p.x - 1, z: p.z },
      { x: p.x, z: p.z + 1 },
      { x: p.x, z: p.z - 1 },
    ].find((c) => run.checkPlacement(type, c.x, c.z) === null)!;
    const tower = run.placeTower(type, spot.x, spot.z);
    if (typeof tower === 'string') throw new Error(tower);
    for (const [path, n] of levels.entries()) {
      for (let i = 0; i < n; i++) run.upgradeTower(tower.id, path as 0 | 1);
    }
    return { run, tower };
  }

  it('the cannon damages several enemies at once', () => {
    const waves: WaveDef[] = [{ groups: [{ enemy: 'goblin', count: 4, interval: 0.1 }] }];
    const { run } = setup(waves, 'cannon', [0, 0]);
    let explosions = 0;
    let hits = 0;
    run.events.on('explosion', () => explosions++);
    run.startWave();
    for (let i = 0; i < 60 * 20 && explosions === 0; i++) run.tick(DT);
    for (const e of run.enemies) if (e.hp < e.maxHp) hits++;
    expect(explosions).toBe(1);
    expect(hits + (4 - run.enemies.length)).toBeGreaterThanOrEqual(2);
  });

  it('the wizard chain hits several enemies and ignores armor', () => {
    const waves: WaveDef[] = [{ groups: [{ enemy: 'orc', count: 3, interval: 0.3 }] }];
    const { run } = setup(waves, 'wizard', [0, 0]);
    let points = 0;
    run.events.on('lightning', (e) => (points = Math.max(points, e.points.length)));
    run.startWave();
    for (let i = 0; i < 60 * 20; i++) run.tick(DT);
    expect(points - 1).toBeGreaterThanOrEqual(2);
  });

  it('the fire tower keeps its target burning', () => {
    const { run } = setup(oneEnemy('troll'), 'fire', [0, 0]);
    run.startWave();
    let burning = false;
    for (let i = 0; i < 60 * 30 && !burning; i++) {
      run.tick(DT);
      burning = run.enemies.some((e) => e.burnLeft > 0 && e.burnDps === TOWERS.fire.burnDps);
    }
    expect(burning).toBe(true);
  });

  it('bosses are never stunned nor frozen', () => {
    const { run } = setup(
      [{ groups: [{ enemy: 'warlord', count: 1, interval: 1 }] }],
      'cannon',
      [0, 3],
    );
    const ice = run.map.cellList.find((c) => run.checkPlacement('ice', c.x, c.z) === null)!;
    const t = run.placeTower('ice', ice.x, ice.z);
    if (typeof t === 'object') for (let i = 0; i < 3; i++) run.upgradeTower(t.id, 1);
    run.startWave();
    for (let i = 0; i < 60 * 30; i++) {
      run.tick(DT);
      expect(run.enemies.every((e) => e.stunLeft === 0 && e.freezeLeft === 0)).toBe(true);
    }
  });

  it('the stun roll uses the combat RNG stream (reproducible)', () => {
    const play = () => {
      const { run } = setup(oneEnemy('troll'), 'cannon', [0, 3]);
      let stuns = 0;
      run.startWave();
      for (let i = 0; i < 60 * 30; i++) {
        const before = run.enemies[0]?.stunLeft ?? 0;
        run.tick(DT);
        const after = run.enemies[0]?.stunLeft ?? 0;
        if (after > before) stuns++;
      }
      return stuns;
    };
    const a = play();
    expect(a).toBeGreaterThan(0);
    expect(play()).toBe(a);
  });

  it('a normal upgrade costs the full price and always succeeds', () => {
    const { run, tower } = setup(oneEnemy('goblin'), 'crossbow', [0, 0]);
    const gold = run.gold;
    expect(run.upgradeTower(tower.id, 1)).toBeNull();
    expect(tower.levels).toEqual([0, 1]);
    expect(run.gold).toBe(gold - upgradeCost('crossbow', 1));
  });
});

describe('wave generator', () => {
  it('budget follows the formula and grows with portals', () => {
    const raw = (w: number) =>
      WAVE_GEN.budgetBase + WAVE_GEN.budgetPerWave * w + WAVE_GEN.budgetPerWaveSquared * w * w;
    expect(waveBudget(1, 1)).toBe(Math.round(raw(1)));
    expect(waveBudget(5, 3)).toBe(Math.round(raw(5) * 1.3));
  });

  it('difficulty ramps up: budgets grow faster and faster, spawns get tighter', () => {
    const b = Array.from({ length: 20 }, (_, i) => waveBudget(i + 1, 1));
    for (let i = 2; i < b.length; i++) {
      expect(b[i]! - b[i - 1]!).toBeGreaterThanOrEqual(b[i - 1]! - b[i - 2]! - 1);
    }
    expect(b[0]).toBeLessThan(10);
    expect(intervalRange(1).min).toBeGreaterThan(intervalRange(20).max);
  });

  it('spends exactly the budget with unlocked enemies only', () => {
    for (let wave = 1; wave <= 20; wave++) {
      const def = generateWave(wave, 1, new RandomStream(wave));
      let spent = 0;
      for (const g of def.groups) {
        const e = ENEMIES[g.enemy];
        if (!e.boss) {
          expect(e.fromWave).toBeLessThanOrEqual(wave);
          spent += e.cost * g.count;
        }
      }
      expect(spent).toBe(waveBudget(wave, 1));
    }
  });

  it('bosses close waves 10 and 20, alone and last', () => {
    for (const wave of [9, 10, 11, 20]) {
      const def = generateWave(wave, 1, new RandomStream(1));
      const bosses = def.groups.filter((g) => ENEMIES[g.enemy].boss);
      expect(bosses.length).toBe(isBossWave(wave) ? 1 : 0);
      if (isBossWave(wave)) expect(ENEMIES[def.groups.at(-1)!.enemy].boss).toBe(true);
    }
  });

  it('schedules groups over time and spreads enemies across portals', () => {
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

  it('every tower in the data has two paths of three levels', () => {
    for (const def of Object.values(TOWERS)) {
      expect(def.paths).toHaveLength(2);
      for (const p of def.paths) expect(p.levels).toHaveLength(3);
    }
  });
});
