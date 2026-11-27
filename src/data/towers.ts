import type { DamageType } from './enemies';

/** Tower stats and upgrade paths (ROADMAP 3.4). Range in cells, fire rate in shots/s. */

export type TowerId = 'crossbow' | 'cannon' | 'wizard';

/** How the tower attacks. */
export type AttackKind = 'bolt' | 'cannonball' | 'lightning';

export type TargetMode = 'first' | 'last' | 'strong' | 'close';

export const TARGET_MODES: readonly TargetMode[] = ['first', 'last', 'strong', 'close'];

export const TARGET_MODE_LABELS: Record<TargetMode, string> = {
  first: 'Premier',
  last: 'Dernier',
  strong: 'Plus fort',
  close: 'Plus proche',
};

/**
 * Stat modifiers granted by an upgrade path at a given level.
 * Values are the TOTAL for that level (not added on top of the previous level).
 */
export interface TowerMods {
  /** Added to base damage. */
  readonly damage?: number;
  /** Multiplies the fire rate. */
  readonly fireRateMult?: number;
  /** Added to the range (cells). */
  readonly range?: number;
  /** Added to the splash radius (cells). */
  readonly splashRadius?: number;
  /** Ignores this much armor. */
  readonly armorPierce?: number;
  readonly ignoreArmor?: boolean;
  /** A bolt also hits this many extra enemies near its target. */
  readonly pierceExtra?: number;
  /** Shoots at this many different targets at once. */
  readonly multiShot?: number;
  /** Burn damage per second applied on hit (ignores armor). */
  readonly burnDps?: number;
  /** Total number of enemies hit by a lightning chain. */
  readonly chainTargets?: number;
  /** Chance (0..1) to stun on hit. */
  readonly stunChance?: number;
  /** Can hit anywhere on the map. */
  readonly globalRange?: boolean;
}

export interface UpgradeLevel {
  readonly name: string;
  readonly description: string;
  readonly mods: TowerMods;
}

export interface UpgradePath {
  readonly name: string;
  readonly levels: readonly [UpgradeLevel, UpgradeLevel, UpgradeLevel];
}

export interface TowerDef {
  readonly name: string;
  readonly description: string;
  readonly cost: number;
  readonly damage: number;
  readonly fireRate: number;
  readonly range: number;
  readonly damageType: DamageType;
  readonly attack: AttackKind;
  /** Projectile speed in cells per second (unused for lightning). */
  readonly projectileSpeed: number;
  readonly splashRadius?: number;
  readonly chainTargets?: number;
  /** Damage lost at each lightning bounce (0.3 = -30%). */
  readonly chainFalloff?: number;
  /** Max distance between two lightning bounces (cells). */
  readonly chainRange?: number;
  readonly paths: readonly [UpgradePath, UpgradePath];
}

export const UPGRADE_RULES = {
  /** Cost of upgrade level 1/2/3, as a fraction of the tower price. */
  costFactors: [0.6, 1.2, 2.5] as readonly number[],
  maxLevel: 3,
  /** The path that is NOT the main one can't go above this level. */
  secondaryMaxLevel: 1,
  /** Fraction of the invested gold refunded when selling. */
  sellRefund: 0.7,
  /** Stun duration (seconds). */
  stunDuration: 0.5,
  /** Burn duration (seconds). */
  burnDuration: 3,
  /** Radius (cells) in which a piercing bolt finds extra victims. */
  pierceRadius: 1.2,
} as const;

export const TOWERS: Record<TowerId, TowerDef> = {
  crossbow: {
    name: 'Arbalète',
    description: 'Tir rapide sur une seule cible.',
    cost: 100,
    damage: 8,
    fireRate: 1.2,
    range: 3.5,
    damageType: 'physical',
    attack: 'bolt',
    projectileSpeed: 12,
    paths: [
      {
        name: 'Carreaux lourds',
        levels: [
          {
            name: 'Pointes d’acier',
            description: '+4 dégâts, ignore 2 d’armure',
            mods: { damage: 4, armorPierce: 2 },
          },
          {
            name: 'Carreaux perforants',
            description: '+8 dégâts, ignore 4 d’armure',
            mods: { damage: 8, armorPierce: 4 },
          },
          {
            name: 'Carreau transperçant',
            description: '+14 dégâts, ignore l’armure, traverse 3 ennemis',
            mods: { damage: 14, ignoreArmor: true, pierceExtra: 2 },
          },
        ],
      },
      {
        name: 'Tir en rafale',
        levels: [
          {
            name: 'Rechargement rapide',
            description: '+30 % de cadence',
            mods: { fireRateMult: 1.3 },
          },
          {
            name: 'Double manivelle',
            description: '+60 % de cadence',
            mods: { fireRateMult: 1.6 },
          },
          {
            name: 'Éventail',
            description: '+60 % de cadence, tire 3 carreaux sur 3 cibles',
            mods: { fireRateMult: 1.6, multiShot: 3 },
          },
        ],
      },
    ],
  },
  cannon: {
    name: 'Canon',
    description: 'Boulets explosifs : dégâts de zone.',
    cost: 200,
    damage: 25,
    fireRate: 0.5,
    range: 3,
    damageType: 'physical',
    attack: 'cannonball',
    projectileSpeed: 7,
    splashRadius: 1,
    paths: [
      {
        name: 'Mortier',
        levels: [
          {
            name: 'Fût allongé',
            description: '+1 de portée, explosion plus large',
            mods: { range: 1, splashRadius: 0.25 },
          },
          {
            name: 'Mortier de siège',
            description: '+2 de portée, explosion encore plus large',
            mods: { range: 2, splashRadius: 0.5, damage: 10 },
          },
          {
            name: 'Bombarde',
            description: 'Peut tirer n’importe où sur la carte',
            mods: { range: 2, splashRadius: 0.75, damage: 25, globalRange: true },
          },
        ],
      },
      {
        name: 'Boulets incendiaires',
        levels: [
          { name: 'Poix', description: 'Brûlure : 5 dégâts/s pendant 3 s', mods: { burnDps: 5 } },
          {
            name: 'Huile ardente',
            description: 'Brûlure : 10 dégâts/s pendant 3 s',
            mods: { burnDps: 10 },
          },
          {
            name: 'Feu grégeois',
            description: 'Brûlure : 20 dégâts/s pendant 3 s',
            mods: { burnDps: 20 },
          },
        ],
      },
    ],
  },
  wizard: {
    name: 'Tour de Sorcier',
    description: 'Éclair magique qui rebondit (ignore l’armure).',
    cost: 250,
    damage: 18,
    fireRate: 0.8,
    range: 3,
    damageType: 'magic',
    attack: 'lightning',
    projectileSpeed: 0,
    chainTargets: 3,
    chainFalloff: 0.3,
    chainRange: 2,
    paths: [
      {
        name: 'Tempête',
        levels: [
          {
            name: 'Arc électrique',
            description: 'L’éclair touche 4 cibles',
            mods: { chainTargets: 4 },
          },
          {
            name: 'Orage',
            description: 'L’éclair touche 5 cibles, +6 dégâts',
            mods: { chainTargets: 5, damage: 6 },
          },
          {
            name: 'Tempête',
            description: 'L’éclair touche 7 cibles, +14 dégâts',
            mods: { chainTargets: 7, damage: 14 },
          },
        ],
      },
      {
        name: 'Foudre paralysante',
        levels: [
          {
            name: 'Engourdissement',
            description: '10 % de chances d’étourdir 0,5 s',
            mods: { stunChance: 0.1 },
          },
          {
            name: 'Paralysie',
            description: '20 % de chances d’étourdir 0,5 s',
            mods: { stunChance: 0.2 },
          },
          {
            name: 'Foudre figeante',
            description: '30 % de chances d’étourdir 0,5 s, +30 % de cadence',
            mods: { stunChance: 0.3, fireRateMult: 1.3 },
          },
        ],
      },
    ],
  },
};

/** Build-bar order. */
export const ALL_TOWERS: readonly TowerId[] = ['crossbow', 'cannon', 'wizard'];

/**
 * Towers available at the start of a run. Phase 2: all of them (the card system that
 * unlocks Cannon and Wizard arrives in Phase 3b, which will set this to ['crossbow']).
 */
export const STARTING_TOWERS: readonly TowerId[] = ['crossbow', 'cannon', 'wizard'];
