/** Enemy stats (ROADMAP 3.2). Speed is in cells per second. */

export type EnemyId = 'goblin';

export type DamageType = 'physical' | 'magic';

export interface EnemyDef {
  readonly name: string;
  readonly hp: number;
  readonly speed: number;
  readonly armor: number;
  /** Damage dealt to the castle when it gets through. */
  readonly castleDamage: number;
  /** Gold earned when killed. */
  readonly gold: number;
}

export const ENEMIES: Record<EnemyId, EnemyDef> = {
  goblin: { name: 'Gobelin', hp: 30, speed: 1.2, armor: 0, castleDamage: 1, gold: 3 },
};

export const ENEMY_RULES = {
  /** HP multiplier per wave: hp * (1 + hpScalingPerWave * (wave - 1)). */
  hpScalingPerWave: 0.12,
  /** Armor can never reduce a physical hit below this. */
  minDamage: 1,
} as const;
