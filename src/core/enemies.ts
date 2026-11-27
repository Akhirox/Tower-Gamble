import { ENEMIES, ENEMY_RULES, type DamageType, type EnemyId } from '../data/enemies';
import type { GridPoint } from './map/grid';

export interface Enemy {
  readonly id: number;
  readonly type: EnemyId;
  readonly maxHp: number;
  hp: number;
  readonly baseSpeed: number;
  readonly armor: number;
  /** Cells from the spawn point to the castle. */
  readonly route: readonly GridPoint[];
  /** Distance travelled along the route, in cells. */
  progress: number;
  /** Position in grid coordinates (floats). prev* = position at the previous tick. */
  x: number;
  z: number;
  prevX: number;
  prevZ: number;
  alive: boolean;
  /** Burning: damage per second, seconds left, tower credited for a burn kill. */
  burnDps: number;
  burnLeft: number;
  burnTowerId: number;
  /** Seconds of stun left (0 = not stunned). */
  stunLeft: number;
  enraged: boolean;
  /** Gold multiplier on kill (x2 on a cursed branch). */
  readonly goldMult: number;
  /** Seconds since the last leap (leaping enemies). */
  jumpTimer: number;
  /** Seconds left in the current leap (0 = walking). */
  jumpLeft: number;
  /** Fraction of magic damage blocked by a nearby Swamp Witch (0 = none), set each tick. */
  magicShield: number;
  /** Speed multiplier from a nearby War Drummer (1 = none), set each tick. */
  speedBuff: number;
  /** The boss already called its reinforcements. */
  reinforced: boolean;
}

/** Changes applied when an enemy is created (Threat level, biome boss). */
export interface EnemyMods {
  readonly hpMult?: number;
  readonly speedMult?: number;
}

export function scaledHp(type: EnemyId, wave: number): number {
  const n = wave - 1;
  const mult = 1 + ENEMY_RULES.hpScalingPerWave * n + ENEMY_RULES.hpScalingPerWaveSquared * n * n;
  return Math.round(ENEMIES[type].hp * mult);
}

export function createEnemy(
  id: number,
  type: EnemyId,
  wave: number,
  route: readonly GridPoint[],
  goldMult = 1,
  mods: EnemyMods = {},
): Enemy {
  const def = ENEMIES[type];
  const start = route[0];
  if (!start) throw new Error('Empty route');
  const hp = Math.round(scaledHp(type, wave) * (mods.hpMult ?? 1));
  return {
    id,
    type,
    maxHp: hp,
    hp,
    baseSpeed: def.speed * (mods.speedMult ?? 1),
    armor: def.armor,
    route,
    progress: 0,
    x: start.x,
    z: start.z,
    prevX: start.x,
    prevZ: start.z,
    alive: true,
    burnDps: 0,
    burnLeft: 0,
    burnTowerId: 0,
    stunLeft: 0,
    enraged: false,
    goldMult,
    jumpTimer: 0,
    jumpLeft: 0,
    magicShield: 0,
    speedBuff: 1,
    reinforced: false,
  };
}

/** Puts the enemy at `progress` cells along its route (used when a boss splits). */
export function setProgress(enemy: Enemy, progress: number): void {
  const end = enemy.route.length - 1;
  enemy.progress = Math.min(end, Math.max(0, progress));
  const i = Math.min(Math.floor(enemy.progress), end);
  const f = enemy.progress - i;
  const a = enemy.route[i] as GridPoint;
  const b = enemy.route[Math.min(i + 1, end)] as GridPoint;
  enemy.x = a.x + (b.x - a.x) * f;
  enemy.z = a.z + (b.z - a.z) * f;
  enemy.prevX = enemy.x;
  enemy.prevZ = enemy.z;
}

/** Cells left before reaching the castle. Smaller = further ahead ("First" target). */
export function remainingDistance(enemy: Enemy): number {
  return enemy.route.length - 1 - enemy.progress;
}

export function currentSpeed(enemy: Enemy): number {
  if (enemy.stunLeft > 0) return 0;
  const enrage = ENEMIES[enemy.type].enrage;
  const base = enemy.enraged && enrage ? enemy.baseSpeed * enrage.speedMult : enemy.baseSpeed;
  return base * enemy.speedBuff;
}

/** Moves the enemy along its route. Returns true when it reached the castle. */
export function moveEnemy(enemy: Enemy, dt: number): boolean {
  enemy.prevX = enemy.x;
  enemy.prevZ = enemy.z;
  const end = enemy.route.length - 1;
  let step = currentSpeed(enemy) * dt;
  const jump = ENEMIES[enemy.type].jump;
  if (jump && enemy.stunLeft <= 0) {
    if (enemy.jumpLeft > 0) {
      // Mid-leap: covers `cells` extra cells over `duration` seconds.
      const t = Math.min(dt, enemy.jumpLeft);
      step += (jump.cells / jump.duration) * t;
      enemy.jumpLeft -= t;
    } else {
      enemy.jumpTimer += dt;
      if (enemy.jumpTimer >= jump.every) {
        enemy.jumpTimer = 0;
        enemy.jumpLeft = jump.duration;
      }
    }
  }
  enemy.progress = Math.min(end, enemy.progress + step);
  const i = Math.min(Math.floor(enemy.progress), end);
  const f = enemy.progress - i;
  const a = enemy.route[i] as GridPoint;
  const b = enemy.route[Math.min(i + 1, end)] as GridPoint;
  enemy.x = a.x + (b.x - a.x) * f;
  enemy.z = a.z + (b.z - a.z) * f;
  return enemy.progress >= end;
}

/**
 * Damage after armor. Physical hits lose `armor - pierce` (min 1); magic ignores armor.
 */
export function damageAfterArmor(
  amount: number,
  type: DamageType,
  armor: number,
  armorPierce = 0,
  ignoreArmor = false,
  magicResist = 0,
): number {
  if (type === 'magic') return amount * (1 - magicResist);
  if (ignoreArmor) return amount;
  const effectiveArmor = Math.max(0, armor - armorPierce);
  return Math.max(ENEMY_RULES.minDamage, amount - effectiveArmor);
}

export function isBoss(enemy: Enemy): boolean {
  return ENEMIES[enemy.type].boss === true;
}

/** Heals from shamans, troll regeneration, witch shields, stun countdown, enrage trigger. */
export function updateEnemyAbilities(enemies: readonly Enemy[], dt: number): void {
  for (const e of enemies) {
    e.magicShield = 0;
    e.speedBuff = 1;
  }
  for (const e of enemies) {
    if (!e.alive) continue;
    const def = ENEMIES[e.type];
    if (e.stunLeft > 0) e.stunLeft = Math.max(0, e.stunLeft - dt);
    const regenBlocked = def.regenBlockedByBurn === true && e.burnLeft > 0;
    if (def.regenPerSecond && !regenBlocked) {
      e.hp = Math.min(e.maxHp, e.hp + e.maxHp * def.regenPerSecond * dt);
    }
    if (def.speedAura) {
      const { radius, mult } = def.speedAura;
      for (const other of enemies) {
        if (other === e || !other.alive) continue;
        if ((other.x - e.x) ** 2 + (other.z - e.z) ** 2 <= radius * radius) {
          other.speedBuff = Math.max(other.speedBuff, mult);
        }
      }
    }
    if (def.magicShield) {
      const { radius, magicResist } = def.magicShield;
      for (const other of enemies) {
        if (other === e || !other.alive) continue;
        if ((other.x - e.x) ** 2 + (other.z - e.z) ** 2 <= radius * radius) {
          other.magicShield = Math.max(other.magicShield, magicResist);
        }
      }
    }
    if (def.heal) {
      const r2 = def.heal.radius * def.heal.radius;
      for (const other of enemies) {
        if (other === e || !other.alive) continue;
        const dx = other.x - e.x;
        const dz = other.z - e.z;
        if (dx * dx + dz * dz <= r2) {
          other.hp = Math.min(other.maxHp, other.hp + def.heal.perSecond * dt);
        }
      }
    }
    if (def.enrage && !e.enraged && e.hp <= e.maxHp * def.enrage.belowHpFraction) {
      e.enraged = true;
    }
  }
}
