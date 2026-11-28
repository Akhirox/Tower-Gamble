import { describe, expect, it } from 'vitest';
import {
  createEnemy,
  currentSpeed,
  holdEnemy,
  slowEnemy,
  updateEnemyAbilities,
  type Enemy,
} from '../src/core/enemies';
import { runPerks, newMetaState } from '../src/core/meta';
import { Run } from '../src/core/runState';
import { lacksDirectDamage, poisonDps, type Tower } from '../src/core/towers';
import { CARDS } from '../src/data/cards';
import { ENEMIES } from '../src/data/enemies';
import { PERK_VALUES } from '../src/data/meta';
import { TOWER_UNLOCK, TOWERS, UPGRADE_RULES, type TowerId } from '../src/data/towers';
import type { WaveDef } from '../src/data/waves';
import { playRun } from '../src/sim/ai';

const DT = 1 / 60;
const line = (n: number) => Array.from({ length: n }, (_, i) => ({ x: i, z: 0 }));

/** A run with every tower, lots of gold, and a tower of `type` next to the path. */
function runWith(type: TowerId, levels: [number, number] = [0, 0]): { run: Run; tower: Tower } {
  const waves: WaveDef[] = [{ groups: [{ enemy: 'goblin', count: 1, interval: 1 }] }];
  const run = new Run(1, {
    waves,
    towers: ['crossbow', 'cannon', 'wizard', 'ice', 'fire', 'poison'],
  });
  run.gold = 100_000;
  const p = run.map.routeFrom(run.spawnPoints()[0]!)[4]!;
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

/** Puts a frozen-in-place enemy right on the tower's cell (it never moves). */
function pinnedEnemy(run: Run, tower: Tower, type: Parameters<typeof createEnemy>[1]): Enemy {
  const e = createEnemy(9000 + run.enemies.length, type, 1, [
    { x: tower.x, z: tower.z },
    { x: tower.x, z: tower.z },
  ]);
  // Held by a long freeze: stays inside the cloud. Immune to new holds meanwhile.
  e.freezeLeft = 1e9;
  e.stunImmuneLeft = 1e9;
  run.enemies.push(e);
  return e;
}

describe('slow and freeze (Ice)', () => {
  it('a slow multiplies the speed; stunned or frozen enemies stop', () => {
    const e = createEnemy(1, 'goblin', 1, line(10));
    const base = currentSpeed(e);
    slowEnemy(e, 0.4, 2);
    expect(currentSpeed(e)).toBeCloseTo(base * 0.6);
    // The strongest slow wins, the longest duration stays.
    slowEnemy(e, 0.2, 5);
    expect(e.slow).toBe(0.4);
    expect(e.slowLeft).toBe(5);
    holdEnemy(e, 1, true);
    expect(currentSpeed(e)).toBe(0);
    // The slow wears off with time.
    for (let i = 0; i < 6 * 60; i++) updateEnemyAbilities([e], DT);
    expect(e.slowLeft).toBe(0);
    expect(currentSpeed(e)).toBeCloseTo(base);
  });

  it('bosses only feel part of a slow', () => {
    const boss = createEnemy(1, 'warlord', 1, line(10));
    slowEnemy(boss, 0.6, 2);
    expect(boss.slow).toBeCloseTo(0.6 * UPGRADE_RULES.bossSlowFactor);
  });

  it('the ice tower slows what it hits and can freeze (combat stream, reproducible)', () => {
    const play = () => {
      const { run } = runWith('ice', [0, 3]);
      const waves = run.nextWave;
      expect(waves).not.toBeNull();
      let slowed = false;
      let freezes = 0;
      run.events.on('enemyHeld', (e) => e.freeze && freezes++);
      run.startWave();
      for (let i = 0; i < 60 * 30 && run.phase === 'wave'; i++) {
        run.tick(DT);
        if (run.enemies.some((e) => e.slowLeft > 0)) slowed = true;
      }
      return { slowed, freezes };
    };
    const a = play();
    expect(a.slowed).toBe(true);
    expect(play()).toEqual(a);
  });
});

describe('stun immunity', () => {
  it('after a stun, no new stun or freeze lands during the immunity window', () => {
    const e = createEnemy(1, 'orc', 1, line(10));
    expect(holdEnemy(e, UPGRADE_RULES.stunDuration, false)).toBe(true);
    for (let i = 0; i < Math.ceil(UPGRADE_RULES.stunDuration * 60) + 1; i++) {
      updateEnemyAbilities([e], DT);
    }
    expect(e.stunLeft).toBe(0);
    expect(holdEnemy(e, 1, true)).toBe(false);
    for (let i = 0; i < Math.ceil(UPGRADE_RULES.stunImmunity * 60) + 1; i++) {
      updateEnemyAbilities([e], DT);
    }
    expect(holdEnemy(e, 1, true)).toBe(true);
    expect(e.freezeLeft).toBe(1);
  });

  it('bosses are never held', () => {
    const boss = createEnemy(1, 'warlord', 1, line(10));
    expect(holdEnemy(boss, 1, false)).toBe(false);
    expect(boss.stunLeft).toBe(0);
  });
});

describe('burns and regeneration (Fire)', () => {
  it('any burn blocks regeneration', () => {
    const troll = createEnemy(1, 'troll', 1, line(10));
    troll.hp = troll.maxHp / 2;
    updateEnemyAbilities([troll], 1);
    expect(troll.hp).toBeGreaterThan(troll.maxHp / 2);
    troll.hp = troll.maxHp / 2;
    troll.burnLeft = 2;
    troll.burnDps = 1;
    updateEnemyAbilities([troll], 1);
    expect(troll.hp).toBe(troll.maxHp / 2);
  });

  it('fire resistance reduces burns', () => {
    const { run, tower } = runWith('fire');
    const orc = pinnedEnemy(run, tower, 'orc');
    const shield = pinnedEnemy(run, tower, 'shieldOrc');
    for (const e of [orc, shield]) {
      e.burnDps = 10;
      e.burnLeft = 1;
      e.burnTowerId = tower.id;
    }
    const before = [orc.hp, shield.hp];
    // Remove the fire tower so only the burns tick.
    run.sellTower(tower.id);
    for (let i = 0; i < 60; i++) run.tick(DT);
    const lostOrc = before[0]! - orc.hp;
    const lostShield = before[1]! - shield.hp;
    expect(lostOrc).toBeCloseTo(10, 0);
    expect(lostShield).toBeCloseTo(10 * ENEMIES.shieldOrc.resist!.fire!, 0);
  });
});

describe('poison cloud', () => {
  it('hurts every enemy inside, ignores armor, and poison resistance halves it', () => {
    const { run, tower } = runWith('poison');
    const orc = pinnedEnemy(run, tower, 'orc');
    const goblin = pinnedEnemy(run, tower, 'goblin');
    const toad = pinnedEnemy(run, tower, 'toad');
    const start = [orc.hp, goblin.hp, toad.hp];
    for (let i = 0; i < 60; i++) run.tick(DT);
    const dps = poisonDps(run.statsOf(tower));
    expect(start[0]! - orc.hp).toBeCloseTo(dps, 0);
    expect(start[1]! - goblin.hp).toBeCloseTo(dps, 0);
    expect(start[2]! - toad.hp).toBeCloseTo(dps * ENEMIES.toad.resist!.poison!, 0);
    expect(orc.poisonTowerId).toBe(tower.id);
  });

  it('poisoned enemies receive less healing', () => {
    const healed = (poisoned: boolean) => {
      const shaman = createEnemy(1, 'shaman', 1, line(10));
      const orc = createEnemy(2, 'orc', 1, line(10));
      orc.hp = 10;
      if (poisoned) {
        orc.poisonLeft = 5;
        orc.healReduction = 0.5;
      }
      updateEnemyAbilities([shaman, orc], 1);
      return orc.hp - 10;
    };
    expect(healed(false)).toBeCloseTo(ENEMIES.shaman.heal!.perSecond);
    expect(healed(true)).toBeCloseTo(ENEMIES.shaman.heal!.perSecond * 0.5);
  });

  it('heals do not stack: an enemy gets the best heal around it', () => {
    const a = createEnemy(1, 'shaman', 1, line(10));
    const b = createEnemy(2, 'shaman', 1, line(10));
    const orc = createEnemy(3, 'orc', 1, line(10));
    orc.hp = 10;
    updateEnemyAbilities([a, b, orc], 1);
    expect(orc.hp - 10).toBeCloseTo(ENEMIES.shaman.heal!.perSecond);
  });
});

describe('starting choice and unlocks', () => {
  it('the first wave waits for the starting towers', () => {
    const run = new Run(1, { towers: 'choice' });
    expect(run.towerChoice).toBe(TOWER_UNLOCK.startingChoices);
    expect(run.unlockedTowers.size).toBe(0);
    expect(run.choicePending).toBe(true);
    expect(run.startWave()).toBe(false);
    expect(run.chooseStartingTowers(['ice', 'fire'])).toBe('count');
    expect(run.chooseStartingTowers(['ice', 'ice', 'fire'])).toBe('count');
    expect(run.checkUnlock('ice')).toBe('choice');
    expect(run.chooseStartingTowers(['ice', 'fire', 'poison'])).toBeNull();
    expect([...run.unlockedTowers]).toEqual(['ice', 'fire', 'poison']);
    expect(run.startWave()).toBe(true);
  });

  it('warns (only) when no tower deals strong direct damage', () => {
    expect(lacksDirectDamage(['ice', 'fire', 'poison'])).toBe(true);
    expect(lacksDirectDamage(['ice', 'fire', 'crossbow'])).toBe(false);
  });

  it('Arsenal: 4 towers to pick', () => {
    const s = newMetaState();
    s.perks = { artillery: 1 };
    const run = new Run(1, { towers: 'choice', perks: runPerks(s) });
    expect(run.towerChoice).toBe(TOWER_UNLOCK.startingChoices + PERK_VALUES.artilleryExtraTowers);
  });

  it('locked towers are bought, the price rises with each unlock', () => {
    const run = new Run(1, { towers: ['crossbow', 'cannon', 'wizard'] });
    run.gold = 10_000;
    expect(run.unlockPrice()).toBe(TOWER_UNLOCK.basePrice);
    expect(run.buyTowerUnlock('crossbow')).toBe('unlocked');
    const spot = run.map.cellList.find((c) => run.checkPlacement('crossbow', c.x, c.z) === null)!;
    expect(run.placeTower('ice', spot.x, spot.z)).toBe('locked');
    const gold = run.gold;
    expect(run.buyTowerUnlock('ice')).toBeNull();
    expect(run.gold).toBe(gold - TOWER_UNLOCK.basePrice);
    expect(run.unlockedTowers.has('ice')).toBe(true);
    expect(typeof run.placeTower('ice', spot.x, spot.z)).toBe('object');
    expect(run.unlockPrice()).toBe(TOWER_UNLOCK.basePrice + TOWER_UNLOCK.priceStep);
    run.gold = 0;
    expect(run.buyTowerUnlock('fire')).toBe('gold');
  });

  it('Cercle des bâtisseurs: the first unlock is cheaper', () => {
    const s = newMetaState();
    s.perks = { mageCircle: 1 };
    const run = new Run(1, { perks: runPerks(s) });
    run.gold = 10_000;
    const first = Math.round(TOWER_UNLOCK.basePrice * (1 - PERK_VALUES.mageCircleDiscount));
    expect(run.unlockPrice()).toBe(first);
    run.buyTowerUnlock('ice');
    expect(run.unlockPrice()).toBe(TOWER_UNLOCK.basePrice + TOWER_UNLOCK.priceStep);
  });

  it('the simulator AI picks its towers and can buy more', () => {
    const run = new Run(3, { towers: 'choice' });
    playRun(run, 'greedy', { trio: ['crossbow', 'cannon', 'ice'] });
    expect(run.startingTowers).toEqual(['crossbow', 'cannon', 'ice']);
    expect(run.wave).toBeGreaterThan(5);
    expect(run.unlockedTowers.size).toBeGreaterThan(3);
  });
});

describe('synergy cards', () => {
  it('every synergy needs both of its towers', () => {
    for (const def of Object.values(CARDS)) {
      if (!def.synergy) continue;
      expect(def.needs).toHaveLength(2);
      expect(def.needs).toContain(def.synergy.attacker);
    }
  });

  it('Glace fragile: Cannons deal more to slowed enemies', () => {
    const { run, tower } = runWith('cannon');
    const e = pinnedEnemy(run, tower, 'orc');
    e.freezeLeft = 0; // a frozen enemy counts as slowed
    expect(run.synergyMult(tower.id, e)).toBe(1);
    run.cardChoice = ['shatter'];
    expect(run.takeCard(0)).toBe(true);
    expect(run.synergyMult(tower.id, e)).toBe(1);
    slowEnemy(e, 0.3, 2);
    const bonus = CARDS.shatter.synergy!.bonus;
    expect(run.synergyMult(tower.id, e)).toBeCloseTo(1 + bonus);
    // Taken twice: the bonus adds up.
    run.cardChoice = ['shatter'];
    run.takeCard(0);
    expect(run.synergyMult(tower.id, e)).toBeCloseTo(1 + 2 * bonus);
  });

  it('Gaz inflammable: burns from Fire towers hurt poisoned enemies more', () => {
    const { run, tower } = runWith('fire');
    run.cardChoice = ['flammableGas'];
    run.takeCard(0);
    const e = pinnedEnemy(run, tower, 'orc');
    expect(run.synergyMult(tower.id, e)).toBe(1);
    e.poisonLeft = 1;
    expect(run.synergyMult(tower.id, e)).toBeCloseTo(1 + CARDS.flammableGas.synergy!.bonus);
    expect(TOWERS.fire.attack).toBe('firebolt');
  });
});
