import { ENEMIES, ENEMY_RULES, type DamageType, type EnemyId } from '../data/enemies';
import type { GridPoint } from './map/grid';

export interface Enemy {
  readonly id: number;
  readonly type: EnemyId;
  readonly maxHp: number;
  hp: number;
  readonly speed: number;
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
}

export function scaledHp(type: EnemyId, wave: number): number {
  return Math.round(ENEMIES[type].hp * (1 + ENEMY_RULES.hpScalingPerWave * (wave - 1)));
}

export function createEnemy(
  id: number,
  type: EnemyId,
  wave: number,
  route: readonly GridPoint[],
): Enemy {
  const def = ENEMIES[type];
  const start = route[0];
  if (!start) throw new Error('Empty route');
  const hp = scaledHp(type, wave);
  return {
    id,
    type,
    maxHp: hp,
    hp,
    speed: def.speed,
    armor: def.armor,
    route,
    progress: 0,
    x: start.x,
    z: start.z,
    prevX: start.x,
    prevZ: start.z,
    alive: true,
  };
}

/** Cells left before reaching the castle. Smaller = further ahead ("First" target). */
export function remainingDistance(enemy: Enemy): number {
  return enemy.route.length - 1 - enemy.progress;
}

/** Moves the enemy along its route. Returns true when it reached the castle. */
export function moveEnemy(enemy: Enemy, dt: number): boolean {
  enemy.prevX = enemy.x;
  enemy.prevZ = enemy.z;
  const end = enemy.route.length - 1;
  enemy.progress = Math.min(end, enemy.progress + enemy.speed * dt);
  const i = Math.min(Math.floor(enemy.progress), end);
  const f = enemy.progress - i;
  const a = enemy.route[i] as GridPoint;
  const b = enemy.route[Math.min(i + 1, end)] as GridPoint;
  enemy.x = a.x + (b.x - a.x) * f;
  enemy.z = a.z + (b.z - a.z) * f;
  return enemy.progress >= end;
}

/** Damage after armor: physical hits lose `armor` (min 1), magic ignores armor. */
export function damageAfterArmor(amount: number, type: DamageType, armor: number): number {
  if (type === 'magic') return amount;
  return Math.max(ENEMY_RULES.minDamage, amount - armor);
}
