import { ENEMIES, ENEMY_RULES, type DamageType, type EnemyId } from '../data/enemies';
import { UPGRADE_RULES } from '../data/towers';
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
  /** Seconds of freeze left (Ice tower): stopped dead like a stun. */
  freezeLeft: number;
  /** Seconds during which no new stun or freeze can land (see UPGRADE_RULES.stunImmunity). */
  stunImmuneLeft: number;
  /** Slow (0.4 = -40 % speed) and its seconds left. */
  slow: number;
  slowLeft: number;
  /** Armor removed by cannon shrapnel and its seconds left. */
  armorShred: number;
  armorShredLeft: number;
  /** Poison: damage per second, seconds left, healing lost, tower credited for a kill. */
  poisonDps: number;
  poisonLeft: number;
  healReduction: number;
  poisonTowerId: number;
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
  /** Id of the soldier blocking this enemy (0 = walking freely). See core/soldiers.ts. */
  blockedBy: number;
  /** Seconds the current block has lasted (bosses break free after EnemyDef.maxBlock). */
  blockTime: number;
  /** Seconds during which no soldier can block it (after breaking free). */
  blockImmuneLeft: number;
  /** Seconds until its next melee hit on the soldier blocking it. */
  meleeCooldown: number;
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
    freezeLeft: 0,
    stunImmuneLeft: 0,
    slow: 0,
    slowLeft: 0,
    armorShred: 0,
    armorShredLeft: 0,
    poisonDps: 0,
    poisonLeft: 0,
    healReduction: 0,
    poisonTowerId: 0,
    enraged: false,
    goldMult,
    jumpTimer: 0,
    jumpLeft: 0,
    magicShield: 0,
    speedBuff: 1,
    reinforced: false,
    blockedBy: 0,
    blockTime: 0,
    blockImmuneLeft: 0,
    meleeCooldown: 0,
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

/** Stunned or frozen: the enemy does not move at all. */
export function isHeld(enemy: Enemy): boolean {
  return enemy.stunLeft > 0 || enemy.freezeLeft > 0;
}

export function isSlowed(enemy: Enemy): boolean {
  return enemy.slowLeft > 0 && enemy.slow > 0;
}

/** Held in melee by a soldier: the enemy stops walking (it may still leap). */
export function isBlocked(enemy: Enemy): boolean {
  return enemy.blockedBy !== 0;
}

/** True if a soldier may block this enemy now (Ram never, bosses not right after breaking free). */
export function canBeBlocked(enemy: Enemy): boolean {
  return ENEMIES[enemy.type].maxBlock !== 0 && enemy.blockImmuneLeft <= 0 && enemy.jumpLeft <= 0;
}

export function currentSpeed(enemy: Enemy): number {
  if (isHeld(enemy) || isBlocked(enemy)) return 0;
  const enrage = ENEMIES[enemy.type].enrage;
  const base = enemy.enraged && enrage ? enemy.baseSpeed * enrage.speedMult : enemy.baseSpeed;
  const slow = isSlowed(enemy) ? enemy.slow : 0;
  return base * enemy.speedBuff * (1 - slow);
}

/** Armor left once cannon shrapnel is taken into account. */
export function effectiveArmor(enemy: Enemy): number {
  const shred = enemy.armorShredLeft > 0 ? enemy.armorShred : 0;
  return Math.max(0, enemy.armor - shred);
}

/** True if a stun or a freeze can land now (not a boss, not in its immunity window). */
export function canBeHeld(enemy: Enemy): boolean {
  return !ENEMIES[enemy.type].stunImmune && enemy.stunImmuneLeft <= 0;
}

/**
 * Stuns (`freeze` = false) or freezes the enemy for `seconds`, then it is immune for
 * UPGRADE_RULES.stunImmunity more seconds. Returns false if it could not be held.
 */
export function holdEnemy(enemy: Enemy, seconds: number, freeze: boolean): boolean {
  if (!canBeHeld(enemy)) return false;
  if (freeze) enemy.freezeLeft = Math.max(enemy.freezeLeft, seconds);
  else enemy.stunLeft = Math.max(enemy.stunLeft, seconds);
  enemy.stunImmuneLeft = seconds + UPGRADE_RULES.stunImmunity;
  return true;
}

/** Slows the enemy (the strongest slow wins; bosses only feel part of it). */
export function slowEnemy(enemy: Enemy, slow: number, seconds: number): void {
  const felt = ENEMIES[enemy.type].boss ? slow * UPGRADE_RULES.bossSlowFactor : slow;
  if (felt >= enemy.slow || enemy.slowLeft <= 0) enemy.slow = felt;
  enemy.slowLeft = Math.max(enemy.slowLeft, seconds);
}

/** Damage multiplier of an enemy against a damage-over-time element (resistances). */
export function resistMult(type: EnemyId, element: 'fire' | 'poison'): number {
  return ENEMIES[type].resist?.[element] ?? 1;
}

/** Share of the healing an enemy really receives (poison reduces it). */
export function healFactor(enemy: Enemy): number {
  return enemy.poisonLeft > 0 ? Math.max(0, 1 - enemy.healReduction) : 1;
}

/** Moves the enemy along its route. Returns true when it reached the castle. */
export function moveEnemy(enemy: Enemy, dt: number): boolean {
  enemy.prevX = enemy.x;
  enemy.prevZ = enemy.z;
  const end = enemy.route.length - 1;
  let step = currentSpeed(enemy) * dt;
  const jump = ENEMIES[enemy.type].jump;
  if (jump && !isHeld(enemy)) {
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

/**
 * Heals from shamans and witches (the best one around, they don't stack; reduced by poison),
 * regeneration (blocked by any burn, reduced by poison), witch shields,
 * status countdowns (stun, freeze, slow, shrapnel), enrage trigger.
 */
export function updateEnemyAbilities(enemies: readonly Enemy[], dt: number): void {
  for (const e of enemies) {
    e.magicShield = 0;
    e.speedBuff = 1;
  }
  // Like the other auras, heals don't stack: an enemy gets the best heal around it.
  const heals = new Map<Enemy, number>();
  for (const e of enemies) {
    if (!e.alive) continue;
    const def = ENEMIES[e.type];
    if (e.stunLeft > 0) e.stunLeft = Math.max(0, e.stunLeft - dt);
    if (e.freezeLeft > 0) e.freezeLeft = Math.max(0, e.freezeLeft - dt);
    if (e.stunImmuneLeft > 0) e.stunImmuneLeft = Math.max(0, e.stunImmuneLeft - dt);
    if (e.blockImmuneLeft > 0) e.blockImmuneLeft = Math.max(0, e.blockImmuneLeft - dt);
    if (e.slowLeft > 0) {
      e.slowLeft = Math.max(0, e.slowLeft - dt);
      if (e.slowLeft <= 0) e.slow = 0;
    }
    if (e.armorShredLeft > 0) {
      e.armorShredLeft = Math.max(0, e.armorShredLeft - dt);
      if (e.armorShredLeft <= 0) e.armorShred = 0;
    }
    // Fire counters regeneration: no regeneration at all while burning.
    if (def.regenPerSecond && e.burnLeft <= 0) {
      e.hp = Math.min(e.maxHp, e.hp + e.maxHp * def.regenPerSecond * dt * healFactor(e));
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
          heals.set(other, Math.max(heals.get(other) ?? 0, def.heal.perSecond));
        }
      }
    }
    if (def.enrage && !e.enraged && e.hp <= e.maxHp * def.enrage.belowHpFraction) {
      e.enraged = true;
    }
  }
  for (const [e, perSecond] of heals) {
    e.hp = Math.min(e.maxHp, e.hp + perSecond * dt * healFactor(e));
  }
}
