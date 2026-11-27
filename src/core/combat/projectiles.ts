import type { DamageType } from '../../data/enemies';

/** A homing projectile. Positions are grid coordinates (floats). */
export interface Projectile {
  readonly id: number;
  readonly towerId: number;
  readonly targetId: number;
  readonly damage: number;
  readonly damageType: DamageType;
  readonly speed: number;
  readonly originX: number;
  readonly originZ: number;
  x: number;
  z: number;
  prevX: number;
  prevZ: number;
  /** Last known target position (kept if the target dies mid-flight). */
  targetX: number;
  targetZ: number;
  done: boolean;
}

/**
 * Moves the projectile toward its target point.
 * Returns true when it arrives this step.
 */
export function stepProjectile(p: Projectile, dt: number): boolean {
  p.prevX = p.x;
  p.prevZ = p.z;
  const dx = p.targetX - p.x;
  const dz = p.targetZ - p.z;
  const dist = Math.hypot(dx, dz);
  const step = p.speed * dt;
  if (dist <= step) {
    p.x = p.targetX;
    p.z = p.targetZ;
    return true;
  }
  p.x += (dx / dist) * step;
  p.z += (dz / dist) * step;
  return false;
}
