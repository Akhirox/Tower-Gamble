import { describe, expect, it } from 'vitest';
import { createEnemy, currentSpeed, updateEnemyAbilities } from '../src/core/enemies';
import { createStartMap } from '../src/core/map/expansion';
import { RandomStream } from '../src/core/rng';
import { Run } from '../src/core/runState';
import { generateWave } from '../src/core/waves';
import { BIOMES } from '../src/data/biomes';
import { ENEMIES } from '../src/data/enemies';
import { DECOR, type DecorId } from '../src/data/map';
import type { WaveDef } from '../src/data/waves';
import { runWave } from './support/greedyAi';

const DT = 1 / 60;
const line = (n: number) => Array.from({ length: n }, (_, i) => ({ x: i, z: 0 }));

/** A fortress run whose start map has every decor in `wanted`. */
function fortressRun(wanted: DecorId[]): Run {
  const run = new Run(1, { biome: 'fortress', expansion: 'none', cards: false });
  for (let seed = 1; ; seed++) {
    if (seed > 200) throw new Error('decor not found');
    const map = createStartMap(new RandomStream(seed), BIOMES.fortress.decor);
    if (wanted.every((id) => map.cellList.some((c) => c.decor === id))) {
      Object.assign(run, { map });
      return run;
    }
  }
}

describe('orc fortress', () => {
  it('sends only fortress enemies, and the Orc Overlord last', () => {
    const allowed = new Set(BIOMES.fortress.enemies);
    for (let wave = 1; wave <= 20; wave++) {
      const def = generateWave(wave, 2, new RandomStream(wave), {
        enemies: BIOMES.fortress.enemies,
        bosses: BIOMES.fortress.bosses,
      });
      for (const g of def.groups) {
        if (!ENEMIES[g.enemy].boss) expect(allowed.has(g.enemy)).toBe(true);
      }
      if (wave === 20) expect(def.groups.at(-1)?.enemy).toBe('overlord');
    }
  });

  it('war drummers speed up their neighbours', () => {
    const drummer = createEnemy(1, 'drummer', 1, line(10));
    const near = createEnemy(2, 'goblin', 1, line(10));
    const far = createEnemy(3, 'goblin', 1, line(10));
    far.x = 8;
    updateEnemyAbilities([drummer, near, far], DT);
    const mult = ENEMIES.drummer.speedAura!.mult;
    expect(currentSpeed(near)).toBeCloseTo(ENEMIES.goblin.speed * mult);
    expect(currentSpeed(far)).toBeCloseTo(ENEMIES.goblin.speed);
    expect(currentSpeed(drummer)).toBeCloseTo(ENEMIES.drummer.speed);
  });

  it('a battering ram hits the castle hard', () => {
    const waves: WaveDef[] = [{ groups: [{ enemy: 'ram', count: 1, interval: 1 }] }];
    const run = new Run(1, { biome: 'fortress', waves, expansion: 'none', cards: false });
    const hp = run.castleHp;
    run.startWave();
    runWave(run);
    expect(run.castleHp).toBe(hp - ENEMIES.ram.castleDamage);
  });

  it('the Orc Overlord calls its reinforcements once, at half HP', () => {
    const waves: WaveDef[] = [{ groups: [{ enemy: 'overlord', count: 1, interval: 1 }] }];
    const run = new Run(1, { biome: 'fortress', waves, expansion: 'none', cards: false });
    run.startWave();
    for (let i = 0; i < 300; i++) run.tick(DT);
    const boss = run.enemies.find((e) => e.type === 'overlord')!;
    let calls = 0;
    run.events.on('reinforcementsCalled', () => calls++);
    run.tick(DT);
    expect(run.enemies).toHaveLength(1);
    boss.hp = boss.maxHp * 0.4;
    for (let i = 0; i < 30; i++) run.tick(DT);
    const expected = ENEMIES.overlord.reinforcements!.enemies.reduce((n, g) => n + g.count, 0);
    expect(calls).toBe(1);
    expect(run.enemies.filter((e) => e.type !== 'overlord')).toHaveLength(expected);
    expect(boss.enraged).toBe(true);
  });

  it('lava burns enemies walking next to it', () => {
    const run = fortressRun(['lava']);
    const lava = run.map.cellList.find((c) => c.decor === 'lava')!;
    const e = createEnemy(99, 'goblin', 1, [{ x: lava.x + 1, z: lava.z }]);
    run.enemies.push(e);
    (run as unknown as { applyLava(): void }).applyLava();
    expect(e.burnDps).toBe(DECOR.lava.burnDps);
    expect(e.burnLeft).toBeGreaterThan(0);
    const away = createEnemy(100, 'goblin', 1, [{ x: lava.x + 5, z: lava.z + 5 }]);
    run.enemies.push(away);
    (run as unknown as { applyLava(): void }).applyLava();
    const nearLava = run.map.cellList.some(
      (c) => c.decor === 'lava' && Math.abs(c.x - away.x) <= 1 && Math.abs(c.z - away.z) <= 1,
    );
    if (!nearLava) expect(away.burnDps).toBe(0);
  });

  it('ramparts give range, orc forges give forge luck, lava blocks', () => {
    const run = fortressRun(['rampart', 'orcForge', 'lava']);
    run.gold = 10_000;
    const lava = run.map.cellList.find((c) => c.decor === 'lava')!;
    expect(run.checkPlacement('crossbow', lava.x, lava.z)).toBe('blocked');
    const rampart = run.map.cellList.find((c) => c.decor === 'rampart')!;
    const t1 = run.placeTower('crossbow', rampart.x, rampart.z);
    if (typeof t1 === 'string') throw new Error(t1);
    const base = run.statsOf({ ...t1, x: -99, z: -99 }).range;
    expect(run.statsOf(t1).range).toBeCloseTo(base * DECOR.rampart.rangeMult!);
    const forge = run.map.cellList.find((c) => c.decor === 'orcForge')!;
    const t2 = run.placeTower('crossbow', forge.x, forge.z);
    if (typeof t2 === 'string') throw new Error(t2);
    expect(run.forgeLuck(t2).sources).toContain(DECOR.orcForge.name);
    expect(run.forgeLuck(t2).total).toBeGreaterThanOrEqual(1);
  });

  it('a short fortress run plays without errors', () => {
    const run = new Run(4, { biome: 'fortress', threat: 2 });
    run.castleHp = 1000;
    for (let i = 0; i < 8; i++) {
      while (run.tileChoice) run.placeOffer(0, 0, 0);
      if (run.cardChoice) run.takeCard(0);
      run.startWave();
      runWave(run);
    }
    expect(run.wave).toBe(8);
  });
});
