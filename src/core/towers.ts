import { TOWERS, type TowerId } from '../data/towers';
import { remainingDistance, type Enemy } from './enemies';

export interface Tower {
  readonly id: number;
  readonly type: TowerId;
  readonly x: number;
  readonly z: number;
  /** Seconds until the tower can fire again. */
  cooldown: number;
  /** Last point the tower aimed at (grid coordinates), for the render. */
  aimX: number;
  aimZ: number;
  kills: number;
  /** Total gold invested (for selling later). */
  invested: number;
}

export function createTower(id: number, type: TowerId, x: number, z: number): Tower {
  return {
    id,
    type,
    x,
    z,
    cooldown: 0,
    aimX: x,
    aimZ: z - 1,
    kills: 0,
    invested: TOWERS[type].cost,
  };
}

export function towerRange(tower: Tower): number {
  return TOWERS[tower.type].range;
}

export function inRange(tower: Tower, enemy: Enemy, range = towerRange(tower)): boolean {
  const dx = enemy.x - tower.x;
  const dz = enemy.z - tower.z;
  return dx * dx + dz * dz <= range * range;
}

/** "First" targeting: the living enemy in range that is closest to the castle. */
export function findFirstTarget(tower: Tower, enemies: readonly Enemy[]): Enemy | undefined {
  const range = towerRange(tower);
  let best: Enemy | undefined;
  let bestRemaining = Infinity;
  for (const e of enemies) {
    if (!e.alive || !inRange(tower, e, range)) continue;
    const r = remainingDistance(e);
    if (r < bestRemaining) {
      best = e;
      bestRemaining = r;
    }
  }
  return best;
}
