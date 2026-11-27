import type { DamageType } from './enemies';

/** Tower stats (ROADMAP 3.4). Range is in cells, fire rate in shots per second. */

export type TowerId = 'crossbow';

export interface TowerDef {
  readonly name: string;
  readonly cost: number;
  readonly damage: number;
  readonly fireRate: number;
  readonly range: number;
  readonly damageType: DamageType;
  /** Projectile speed in cells per second. */
  readonly projectileSpeed: number;
}

export const TOWERS: Record<TowerId, TowerDef> = {
  crossbow: {
    name: 'Arbalète',
    cost: 100,
    damage: 8,
    fireRate: 1.2,
    range: 3.5,
    damageType: 'physical',
    projectileSpeed: 12,
  },
};

/** Towers the player can build in this phase, in build-bar order. */
export const AVAILABLE_TOWERS: readonly TowerId[] = ['crossbow'];
