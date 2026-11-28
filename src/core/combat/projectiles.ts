import type { DamageType } from '../../data/enemies';

/** bolt = crossbow, cannonball = cannon, firebolt = fire (the ice tower has no projectile). */
export type ProjectileKind = 'bolt' | 'cannonball' | 'firebolt';

/** What happens when a projectile lands. */
export interface HitPayload {
  readonly damage: number;
  readonly damageType: DamageType;
  readonly armorPierce: number;
  readonly ignoreArmor: boolean;
  /** Splash radius in cells (0 = single target). */
  readonly splashRadius: number;
  /** Extra enemies hit near the target (piercing bolt). */
  readonly pierceExtra: number;
  readonly burnDps: number;
  readonly burnDuration: number;
  /** Chance to stun each enemy hit. */
  readonly stunChance: number;
  readonly armorShred: number;
  readonly slow: number;
  readonly slowDuration: number;
  readonly freezeChance: number;
  /** Circle of fire left where a cannonball lands (0 = none). */
  readonly fireFieldDps: number;
  readonly fireFieldSeconds: number;
  /** Chance that the hit is critical (forge bonus). */
  readonly critChance: number;
}

/**
 * A projectile. Bolts and fire bolts home on their target; cannonballs are lobbed at a
 * fixed point. Positions are grid coordinates (floats).
 */
export interface Projectile {
  readonly id: number;
  readonly kind: ProjectileKind;
  readonly towerId: number;
  readonly targetId: number;
  readonly speed: number;
  readonly hit: HitPayload;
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
