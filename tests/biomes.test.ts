import { describe, expect, it } from 'vitest';
import {
  createEnemy,
  damageAfterArmor,
  moveEnemy,
  updateEnemyAbilities,
} from '../src/core/enemies';
import { createStartMap } from '../src/core/map/expansion';
import {
  isBiomeUnlocked,
  maxThreatUnlocked,
  newMetaState,
  parseMetaState,
  recordBiomeResult,
  skullsForRun,
  type RunSummary,
} from '../src/core/meta';
import { RandomStream } from '../src/core/rng';
import { Run } from '../src/core/runState';
import { threatModifiers } from '../src/core/threat';
import { generateWave } from '../src/core/waves';
import { BIOMES } from '../src/data/biomes';
import { ECONOMY } from '../src/data/economy';
import { ENEMIES } from '../src/data/enemies';
import { DECOR, type DecorId } from '../src/data/map';
import { THREAT_LEVELS } from '../src/data/threat';
import { TOWERS } from '../src/data/towers';
import type { WaveDef } from '../src/data/waves';
import { playGreedy, runWave } from './support/greedyAi';

const DT = 1 / 60;
const line = (n: number) => Array.from({ length: n }, (_, i) => ({ x: i, z: 0 }));

describe('Threat levels', () => {
  it('combine every level up to the chosen one', () => {
    expect(threatModifiers(0)).toMatchObject({ enemyHpMult: 1, priceMult: 1, skullMult: 1 });
    // Every level's own change, combined: multipliers multiply, deltas add.
    const max = threatModifiers(5);
    const product = (key: 'enemyHpMult' | 'priceMult' | 'enemySpeedMult' | 'bossHpMult') =>
      THREAT_LEVELS.reduce((p, t) => p * (t[key] ?? 1), 1);
    expect(max.enemyHpMult).toBeCloseTo(product('enemyHpMult'));
    expect(max.enemyHpMult).toBeGreaterThan(1);
    expect(max.priceMult).toBeCloseTo(product('priceMult'));
    expect(max.enemySpeedMult).toBeCloseTo(product('enemySpeedMult'));
    expect(max.castleHpDelta).toBe(THREAT_LEVELS.reduce((s, t) => s + (t.castleHpDelta ?? 0), 0));
    expect(max.castleHpDelta).toBeLessThan(0);
    expect(max.bossHpMult).toBeCloseTo(product('bossHpMult'));
    expect(max.lastWaveBudgetMult).toBeGreaterThan(1);
    expect(max.skullMult).toBe(THREAT_LEVELS[5]!.skullMult);
    expect(threatModifiers(99).level).toBe(5);
  });

  it('change the castle HP, the prices and the enemies', () => {
    const mods = threatModifiers(5);
    expect(new Run(1, { threat: 5 }).castleHp).toBe(ECONOMY.castleHp + mods.castleHpDelta);
    const run = new Run(1, { threat: 5, expansion: 'none', cards: false });
    const price = Math.round(TOWERS.crossbow.cost * mods.priceMult);
    expect(price).toBeGreaterThan(TOWERS.crossbow.cost);
    expect(run.towerPrice('crossbow')).toBe(price);
    const cell = run.map.cellList.find((c) => run.checkPlacement('crossbow', c.x, c.z) === null)!;
    const gold = run.gold;
    const tower = run.placeTower('crossbow', cell.x, cell.z);
    if (typeof tower === 'string') throw new Error(tower);
    expect(run.gold).toBe(gold - price);
    expect(tower.invested).toBe(price);
    run.startWave();
    for (let i = 0; i < 600 && run.enemies.length === 0; i++) run.tick(DT);
    const e = run.enemies[0]!;
    expect(e.maxHp).toBe(
      Math.round(Math.round(ENEMIES[e.type].hp) * BIOMES[run.biome].enemyHpMult * mods.enemyHpMult),
    );
    expect(e.baseSpeed).toBeCloseTo(ENEMIES[e.type].speed * mods.enemySpeedMult);
  });
});

describe('biomes', () => {
  it('the swamp only sends swamp enemies, and the Troll King last', () => {
    const allowed = new Set(BIOMES.swamp.enemies);
    for (let wave = 1; wave <= 20; wave++) {
      const def = generateWave(wave, 2, new RandomStream(wave), {
        enemies: BIOMES.swamp.enemies,
        bosses: BIOMES.swamp.bosses,
      });
      for (const g of def.groups) {
        if (!ENEMIES[g.enemy].boss) expect(allowed.has(g.enemy)).toBe(true);
      }
      if (wave === 20) expect(def.groups.at(-1)?.enemy).toBe('trollKing');
      if (wave === 10) expect(def.groups.at(-1)?.enemy).toBe('warlord');
    }
  });

  it('the plains are unchanged by default', () => {
    const a = generateWave(12, 2, new RandomStream(3));
    const b = generateWave(12, 2, new RandomStream(3), { enemies: BIOMES.plains.enemies });
    expect(a).toEqual(b);
  });

  it('swamp tiles get bogs, islets, mist and reeds; the plains none', () => {
    const count = (biome: 'plains' | 'swamp') => {
      const found = new Set<DecorId>();
      for (let seed = 1; seed <= 10; seed++) {
        const map = createStartMap(new RandomStream(seed), BIOMES[biome].decor);
        for (const c of map.cellList) if (c.decor) found.add(c.decor);
      }
      return found;
    };
    const swamp = count('swamp');
    for (const id of ['bog', 'islet', 'mist', 'reeds'] as const) expect(swamp.has(id)).toBe(true);
    const plains = count('plains');
    for (const id of ['bog', 'islet', 'mist', 'reeds'] as const) expect(plains.has(id)).toBe(false);
  });

  it('a tower on an islet gets +15 % range, in the mist −15 %; bogs block', () => {
    const run = new Run(2, { biome: 'swamp', expansion: 'none', cards: false });
    run.gold = 10_000;
    const find = (id: DecorId) => run.map.cellList.find((c) => c.decor === id);
    for (let seed = 3; !find('islet') || !find('mist') || !find('bog'); seed++) {
      if (seed > 60) throw new Error('no swamp decor found');
      Object.assign(run, { map: createStartMap(new RandomStream(seed), BIOMES.swamp.decor) });
    }
    const bog = find('bog')!;
    expect(run.checkPlacement('crossbow', bog.x, bog.z)).toBe('blocked');
    for (const id of ['islet', 'mist'] as const) {
      const cell = find(id)!;
      const tower = run.placeTower('crossbow', cell.x, cell.z);
      if (typeof tower === 'string') throw new Error(`${id}: ${tower}`);
      const base = run.statsOf({ ...tower, x: -99, z: -99 }).range;
      expect(run.statsOf(tower).range).toBeCloseTo(base * (DECOR[id].rangeMult ?? 1));
    }
  });

  it('toads leap forward every few seconds', () => {
    const toad = createEnemy(1, 'toad', 1, line(40));
    const jump = ENEMIES.toad.jump!;
    const seconds = jump.every + jump.duration + 0.1;
    for (let t = 0; t < seconds; t += DT) moveEnemy(toad, DT);
    expect(toad.progress).toBeGreaterThan(ENEMIES.toad.speed * seconds + jump.cells - 0.1);
  });

  it('fire stops the swamp troll regeneration', () => {
    const troll = createEnemy(1, 'swampTroll', 1, line(5));
    troll.hp = troll.maxHp / 2;
    troll.burnLeft = 2;
    updateEnemyAbilities([troll], 1);
    expect(troll.hp).toBe(troll.maxHp / 2);
    troll.burnLeft = 0;
    updateEnemyAbilities([troll], 1);
    expect(troll.hp).toBeGreaterThan(troll.maxHp / 2);
  });

  it('the swamp witch shields her neighbours from magic', () => {
    const witch = createEnemy(1, 'witch', 1, line(10));
    const near = createEnemy(2, 'goblin', 1, line(10));
    const far = createEnemy(3, 'goblin', 1, line(10));
    far.x = 8;
    updateEnemyAbilities([witch, near, far], DT);
    const resist = ENEMIES.witch.magicShield!.magicResist;
    expect(near.magicShield).toBe(resist);
    expect(far.magicShield).toBe(0);
    expect(damageAfterArmor(10, 'magic', 0, 0, false, resist)).toBeCloseTo(10 * (1 - resist));
    expect(damageAfterArmor(10, 'physical', 0, 0, false, resist)).toBe(10);
  });

  it('the Troll King splits into 2 swamp trolls where it dies', () => {
    const waves: WaveDef[] = [{ groups: [{ enemy: 'trollKing', count: 1, interval: 1 }] }];
    const run = new Run(1, { waves, biome: 'swamp', expansion: 'none', cards: false });
    run.startWave();
    for (let i = 0; i < 600; i++) run.tick(DT);
    const king = run.enemies.find((e) => e.type === 'trollKing')!;
    const spawned: string[] = [];
    run.events.on('enemySpawned', ({ type }) => spawned.push(type));
    const progress = king.progress;
    // Kill only the king (debugKillAll would also kill the children).
    king.hp = 0.5;
    Object.assign(king, { armor: 0 });
    (run as unknown as { dealDamage(e: unknown, n: number, t: number): void }).dealDamage(
      king,
      1,
      0,
    );
    expect(spawned).toEqual(['swampTroll', 'swampTroll']);
    const children = run.enemies.filter((e) => e.type === 'swampTroll' && e.alive);
    expect(children).toHaveLength(2);
    for (const c of children) expect(Math.abs(c.progress - progress)).toBeLessThan(1);
    expect(run.phase).toBe('wave');
  });

  it('the same seed, biome and Threat give the same run', () => {
    const play = () => {
      const run = new Run(11, { biome: 'swamp', threat: 3 });
      playGreedy(run);
      return { wave: run.wave, gold: run.gold, hp: run.castleHp };
    };
    expect(play()).toEqual(play());
  });

  it('a short swamp run plays without errors', () => {
    const run = new Run(4, { biome: 'swamp' });
    run.castleHp = 1000;
    for (let i = 0; i < 6; i++) {
      run.startWave();
      runWave(run);
    }
    expect(run.wave).toBeGreaterThan(0);
  });
});

describe('biome progression', () => {
  const summary = (over: Partial<RunSummary>): RunSummary => ({
    wavesCompleted: 20,
    bossesKilled: 2,
    victory: true,
    treasurersKilled: 0,
    betsWon: 0,
    biome: 'plains',
    threat: 0,
    ...over,
  });

  it('winning unlocks the next Threat level and the next biome', () => {
    const s = newMetaState();
    expect(isBiomeUnlocked(s, 'plains')).toBe(true);
    expect(isBiomeUnlocked(s, 'swamp')).toBe(false);
    expect(maxThreatUnlocked(s, 'plains')).toBe(0);
    // A defeat unlocks nothing but keeps the best wave.
    expect(recordBiomeResult(s, summary({ victory: false }), 14)).toEqual({
      threat: null,
      biome: null,
    });
    expect(s.biomes.plains?.bestWave).toBe(14);
    expect(recordBiomeResult(s, summary({}), 20)).toEqual({ threat: 1, biome: 'swamp' });
    expect(isBiomeUnlocked(s, 'swamp')).toBe(true);
    expect(maxThreatUnlocked(s, 'plains')).toBe(1);
    expect(maxThreatUnlocked(s, 'swamp')).toBe(0);
    expect(isBiomeUnlocked(s, 'fortress')).toBe(false);
    expect(recordBiomeResult(s, summary({ biome: 'swamp' }), 20).biome).toBe('fortress');
    expect(isBiomeUnlocked(s, 'fortress')).toBe(true);
  });

  it('harder biomes and Threat levels give more skulls', () => {
    const base = skullsForRun(summary({})).total;
    const hard = skullsForRun(summary({ biome: 'swamp', threat: 2 }));
    expect(hard.total).toBe(Math.round(base * 1.25 * 1.5));
    expect(hard.lines.at(-1)?.label).toContain('Menace 2');
  });

  it('old saves (before the biomes) are kept', () => {
    const old = JSON.stringify({
      version: 1,
      skulls: 77,
      perks: { ramparts: 2 },
      chestsOpened: 3,
      chestPity: 1,
      totalSkulls: 120,
      runs: 4,
    });
    const s = parseMetaState(old);
    expect(s.version).toBe(2);
    expect(s.skulls).toBe(77);
    expect(s.perks.ramparts).toBe(2);
    expect(s.biomes).toEqual({});
    // A version 2 save from before Phase 13 has no endless record: it reads 0.
    const saved = { ...newMetaState(), biomes: { plains: { bestThreatWon: 2, bestWave: 20 } } };
    expect(parseMetaState(JSON.stringify(saved)).biomes.plains).toEqual({
      bestThreatWon: 2,
      bestWave: 20,
      bestEndlessWave: 0,
    });
  });
});
