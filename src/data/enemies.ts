/** Enemy stats (ROADMAP 3.2). Speed is in cells per second. */

export type EnemyId = 'goblin' | 'wolf' | 'orc' | 'shaman' | 'troll' | 'warlord';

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
  /** Budget cost in the wave generator (0 = never picked by the generator). */
  readonly cost: number;
  /** First wave where the generator may use it. */
  readonly fromWave: number;
  /** Heals other enemies nearby (HP per second, radius in cells). */
  readonly heal?: { readonly perSecond: number; readonly radius: number };
  /** Regenerates this fraction of max HP per second. */
  readonly regenPerSecond?: number;
  /** Below this HP fraction, speed is multiplied by `speedMult`. */
  readonly enrage?: { readonly belowHpFraction: number; readonly speedMult: number };
  readonly boss?: boolean;
  /** Stuns have no effect. */
  readonly stunImmune?: boolean;
}

export const ENEMIES: Record<EnemyId, EnemyDef> = {
  goblin: {
    name: 'Gobelin',
    hp: 30,
    speed: 1.2,
    armor: 0,
    castleDamage: 1,
    gold: 3,
    cost: 1,
    fromWave: 1,
  },
  wolf: {
    name: 'Loup gobelin',
    hp: 50,
    speed: 2.0,
    armor: 0,
    castleDamage: 1,
    gold: 5,
    cost: 2,
    fromWave: 2,
  },
  orc: {
    name: 'Orc guerrier',
    hp: 90,
    speed: 0.8,
    armor: 3,
    castleDamage: 2,
    gold: 6,
    cost: 3,
    fromWave: 3,
  },
  shaman: {
    name: 'Chaman orc',
    hp: 70,
    speed: 0.9,
    armor: 0,
    castleDamage: 2,
    gold: 8,
    cost: 4,
    fromWave: 5,
    heal: { perSecond: 5, radius: 2 },
  },
  troll: {
    name: 'Troll',
    hp: 400,
    speed: 0.5,
    armor: 5,
    castleDamage: 5,
    gold: 20,
    cost: 10,
    fromWave: 6,
    regenPerSecond: 0.02,
  },
  warlord: {
    name: 'Chef de guerre orc',
    hp: 1800,
    speed: 0.4,
    armor: 8,
    castleDamage: 20,
    gold: 150,
    cost: 0,
    fromWave: 10,
    enrage: { belowHpFraction: 0.5, speedMult: 1.5 },
    boss: true,
    stunImmune: true,
  },
};

export const ENEMY_RULES = {
  /** HP multiplier per wave: hp * (1 + hpScalingPerWave * (wave - 1)). */
  hpScalingPerWave: 0.08,
  /** Armor can never reduce a physical hit below this. */
  minDamage: 1,
} as const;
