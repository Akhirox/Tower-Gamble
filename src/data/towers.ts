import type { DamageType } from './enemies';

/**
 * Tower stats and upgrade paths (ROADMAP 3.4 and Phase 10). Range in cells, fire rate in
 * shots/s. One tower = one clear role: Crossbow single target, Cannon area + stun, Wizard
 * armor-ignoring magic, Ice slow, Fire damage over time on one target, Poison damage over
 * time around the tower, Barracks blocking (soldiers on the path, Phase 14).
 */

export type TowerId = 'crossbow' | 'cannon' | 'wizard' | 'ice' | 'fire' | 'poison' | 'barracks';

/**
 * How the tower attacks. `aura` = no projectile: every enemy in range is affected
 * continuously (Poison: damage per second = damage x fire rate). `melee` = the tower never
 * shoots: its soldiers fight on the path (Barracks; damage and fire rate are a soldier's
 * hit and swings per second, the range is where its rally point can be).
 */
export type AttackKind =
  'bolt' | 'cannonball' | 'lightning' | 'nova' | 'firebolt' | 'aura' | 'melee';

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
  /** Burn damage per second applied on hit (ignores armor). Replaces the base value. */
  readonly burnDps?: number;
  /** Added to the burn duration (seconds). */
  readonly burnDuration?: number;
  /** Total number of enemies hit by a lightning chain. */
  readonly chainTargets?: number;
  /** Chance (0..1) to stun on hit. Replaces the base value if higher. */
  readonly stunChance?: number;
  /** Can hit anywhere on the map. */
  readonly globalRange?: boolean;
  /** Armor removed from the enemies hit, for UPGRADE_RULES.armorShredDuration seconds. */
  readonly armorShred?: number;
  /** Speed lost by the enemies hit (0.4 = -40 %). Replaces the base value if higher. */
  readonly slow?: number;
  /** Added to the slow duration (seconds). */
  readonly slowDuration?: number;
  /** Chance (0..1) to freeze the enemy hit solid (UPGRADE_RULES.freezeDuration). */
  readonly freezeChance?: number;
  /**
   * Cannon: the impact leaves a circle of fire (radius = the splash) that burns the enemies
   * standing in it: damage per second and lifetime (s). Replaces the base values if higher.
   */
  readonly fireFieldDps?: number;
  readonly fireFieldSeconds?: number;
  /** Healing lost by poisoned enemies (0.5 = -50 %). Replaces the base value if higher. */
  readonly healReduction?: number;
  /** Barracks: soldiers added to the base count. */
  readonly soldiers?: number;
  /** Barracks: HP added to each soldier. */
  readonly soldierHp?: number;
  /** Barracks: armor added to each soldier. */
  readonly soldierArmor?: number;
}

/** The soldiers of a Barracks (Phase 14, shared rules in data/soldiers.ts). */
export interface SoldierDef {
  readonly count: number;
  readonly hp: number;
  /** Removed from each enemy melee hit (min ENEMY_RULES.minDamage). */
  readonly armor: number;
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
  /** Short role shown on the starting choice and in the Grimoire. */
  readonly role: string;
  readonly description: string;
  /** Deals strong direct damage (the starting choice warns when no such tower is picked). */
  readonly directDamage: boolean;
  readonly cost: number;
  /** Damage per hit (aura: damage per second, multiplied by the fire rate). */
  readonly damage: number;
  readonly fireRate: number;
  readonly range: number;
  readonly damageType: DamageType;
  readonly attack: AttackKind;
  /** Projectile speed in cells per second (unused for lightning and auras). */
  readonly projectileSpeed: number;
  /**
   * Lobbed shot (cannon): the ball flies this many seconds whatever the distance and lands
   * where the target WAS when it fired (no homing): a moving enemy may dodge it.
   */
  readonly lobSeconds?: number;
  readonly splashRadius?: number;
  readonly chainTargets?: number;
  /** Damage lost at each lightning bounce (0.3 = -30%). */
  readonly chainFalloff?: number;
  /** Max distance between two lightning bounces (cells). */
  readonly chainRange?: number;
  /** Chance (0..1) to stun each enemy hit (UPGRADE_RULES.stunDuration). */
  readonly stunChance?: number;
  /** Burn damage per second applied on hit, for `burnDuration` seconds. */
  readonly burnDps?: number;
  readonly burnDuration?: number;
  /** Slow applied on hit (0.35 = -35 % speed) for `slowDuration` seconds. */
  readonly slow?: number;
  readonly slowDuration?: number;
  /** Poison aura: healing lost by the poisoned enemies (0.5 = -50 %). */
  readonly healReduction?: number;
  /** Barracks: its soldiers. */
  readonly soldiers?: SoldierDef;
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
  stunDuration: 0.6,
  /**
   * After a stun or a freeze ends, the enemy can't be stunned or frozen again for this many
   * seconds (so a group can't be stun-locked forever).
   */
  stunImmunity: 1.5,
  /** Freeze duration (seconds): the enemy stops dead. */
  freezeDuration: 1,
  /** Bosses only feel this share of a slow (they are never frozen nor stunned). */
  bossSlowFactor: 0.5,
  /** Armor shred duration (seconds). */
  armorShredDuration: 3,
  /** A poisoned enemy stays poisoned this long after leaving the cloud (seconds). */
  poisonLinger: 1,
  /** A fire tower prefers targets that are not burning, or whose burn ends within this (s). */
  burnRetarget: 1,
  /** Lobbed shots never fly slower than this (cells per second), even point-blank. */
  minLobSpeed: 1.5,
  /** An enemy leaving a circle of fire keeps burning this long (seconds). */
  fireFieldBurnLinger: 0.5,
  /** Radius (cells) in which a piercing bolt finds extra victims. */
  pierceRadius: 1.2,
} as const;

export const TOWERS: Record<TowerId, TowerDef> = {
  crossbow: {
    name: 'Arbalète',
    role: 'Cible unique rapide',
    description: 'Tir rapide sur une seule cible.',
    directDamage: true,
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
    role: 'Dégâts de zone + étourdissement',
    description:
      'Tir en cloche : le boulet met ~1 s à tomber là où était sa cible (un ennemi rapide peut l’éviter). Grosse explosion de zone, 10 % de chances d’étourdir chaque ennemi touché.',
    directDamage: true,
    cost: 200,
    damage: 19,
    fireRate: 0.5,
    range: 3,
    damageType: 'physical',
    attack: 'cannonball',
    projectileSpeed: 7,
    lobSeconds: 0.9,
    splashRadius: 1.2,
    stunChance: 0.1,
    paths: [
      {
        name: 'Mortier',
        levels: [
          {
            name: 'Fût allongé',
            description: '+1 de portée, explosion plus large',
            mods: { range: 1, splashRadius: 0.15 },
          },
          {
            name: 'Mortier de siège',
            description:
              '+2 de portée, explosion plus large, +7 dégâts. L’impact laisse un cercle de feu (4 dégâts/s pendant 2 s)',
            mods: {
              range: 2,
              splashRadius: 0.3,
              damage: 7,
              fireFieldDps: 4,
              fireFieldSeconds: 2,
            },
          },
          {
            name: 'Bombarde',
            description:
              'Peut tirer n’importe où sur la carte, +16 dégâts, cercle de feu plus fort (8 dégâts/s pendant 2,5 s)',
            mods: {
              range: 2,
              splashRadius: 0.45,
              damage: 16,
              globalRange: true,
              fireFieldDps: 8,
              fireFieldSeconds: 2.5,
            },
          },
        ],
      },
      {
        name: 'Éclats',
        levels: [
          {
            name: 'Mitraille',
            description: 'Les ennemis touchés perdent 2 d’armure pendant 3 s',
            mods: { armorShred: 2 },
          },
          {
            name: 'Éclats d’acier',
            description: '−3 d’armure pendant 3 s, +8 dégâts',
            mods: { armorShred: 3, damage: 8 },
          },
          {
            name: 'Boulet à fragmentation',
            description: '−5 d’armure pendant 3 s, +15 dégâts, 30 % d’étourdir',
            mods: { armorShred: 5, damage: 15, stunChance: 0.3 },
          },
        ],
      },
    ],
  },
  wizard: {
    name: 'Tour de Sorcier',
    role: 'Magie qui ignore l’armure',
    description: 'Éclair magique qui rebondit (ignore l’armure).',
    directDamage: true,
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
        name: 'Haute tension',
        levels: [
          {
            name: 'Surtension',
            description: '+25 % de cadence',
            mods: { fireRateMult: 1.25 },
          },
          {
            name: 'Foudre en boule',
            description: '+40 % de cadence, +6 dégâts',
            mods: { fireRateMult: 1.4, damage: 6 },
          },
          {
            name: 'Jugement',
            description: '+60 % de cadence, +16 dégâts',
            mods: { fireRateMult: 1.6, damage: 16 },
          },
        ],
      },
    ],
  },
  ice: {
    name: 'Tour de glace',
    role: 'Ralentissement',
    description:
      'Onde de givre toutes les 2 s : TOUS les ennemis autour de la tour sont touchés et ralentis de 30 % pendant 2,5 s.',
    directDamage: false,
    cost: 125,
    damage: 4,
    fireRate: 0.5,
    range: 2.6,
    damageType: 'physical',
    attack: 'nova',
    projectileSpeed: 0,
    slow: 0.3,
    slowDuration: 2.5,
    paths: [
      {
        name: 'Givre',
        levels: [
          {
            name: 'Froid mordant',
            description: 'Ralentit de 40 %',
            mods: { slow: 0.4 },
          },
          {
            name: 'Givre profond',
            description: 'Ralentit de 50 %, onde plus large (+0,4 case)',
            mods: { slow: 0.5, range: 0.4 },
          },
          {
            name: 'Blizzard',
            description: 'Ralentit de 55 %, onde bien plus large (+0,9 case), +4 dégâts',
            mods: { slow: 0.55, range: 0.9, damage: 4 },
          },
        ],
      },
      {
        name: 'Gel',
        levels: [
          {
            name: 'Engelure',
            description: 'Chaque ennemi touché a 6 % de chances d’être gelé net (1 s)',
            mods: { freezeChance: 0.06 },
          },
          {
            name: 'Gel net',
            description: '10 % de chances de geler net (1 s), +4 dégâts',
            mods: { freezeChance: 0.1, damage: 4 },
          },
          {
            name: 'Cœur de glace',
            description: '15 % de chances de geler net (1 s), +8 dégâts, +30 % de cadence',
            mods: { freezeChance: 0.15, damage: 8, fireRateMult: 1.3 },
          },
        ],
      },
    ],
  },
  fire: {
    name: 'Tour de feu',
    role: 'Brûlure sur une cible',
    description:
      'Trait de feu : la cible brûle (10 dégâts/s pendant 3 s, ignore l’armure). La brûlure bloque toute régénération.',
    directDamage: false,
    cost: 175,
    damage: 4,
    fireRate: 0.6,
    range: 3,
    damageType: 'physical',
    attack: 'firebolt',
    projectileSpeed: 8,
    burnDps: 10,
    burnDuration: 3,
    paths: [
      {
        name: 'Brasier',
        levels: [
          {
            name: 'Braises',
            description: 'Brûlure de 14 dégâts/s',
            mods: { burnDps: 14 },
          },
          {
            name: 'Fournaise',
            description: 'Brûlure de 20 dégâts/s pendant 4 s',
            mods: { burnDps: 20, burnDuration: 1 },
          },
          {
            name: 'Feu infernal',
            description: 'Brûlure de 32 dégâts/s pendant 4 s',
            mods: { burnDps: 32, burnDuration: 1 },
          },
        ],
      },
      {
        name: 'Gerbe de feu',
        levels: [
          {
            name: 'Souffle',
            description: '+25 % de cadence',
            mods: { fireRateMult: 1.25 },
          },
          {
            name: 'Boule de feu',
            description: 'Enflamme aussi les ennemis proches de la cible, +25 % de cadence',
            mods: { fireRateMult: 1.25, splashRadius: 0.7 },
          },
          {
            name: 'Pluie de feu',
            description: 'Deux boules de feu sur deux cibles, zone plus large',
            mods: { fireRateMult: 1.25, splashRadius: 0.9, multiShot: 2 },
          },
        ],
      },
    ],
  },
  poison: {
    name: 'Tour de poison',
    role: 'Nuage toxique autour de la tour',
    description:
      'Nuage permanent : 6 dégâts/s à tous les ennemis dedans (ignore l’armure). Les ennemis empoisonnés reçoivent 50 % de soins en moins.',
    directDamage: false,
    cost: 175,
    damage: 6,
    fireRate: 1,
    range: 2,
    damageType: 'physical',
    attack: 'aura',
    projectileSpeed: 0,
    healReduction: 0.5,
    paths: [
      {
        name: 'Nuage toxique',
        levels: [
          {
            name: 'Vapeurs',
            description: '+0,5 de portée',
            mods: { range: 0.5 },
          },
          {
            name: 'Brouillard vert',
            description: '+1 de portée, +3 dégâts/s',
            mods: { range: 1, damage: 3 },
          },
          {
            name: 'Miasme',
            description: '+1,5 de portée, +8 dégâts/s',
            mods: { range: 1.5, damage: 8 },
          },
        ],
      },
      {
        name: 'Venin',
        levels: [
          {
            name: 'Venin',
            description: '+4 dégâts/s',
            mods: { damage: 4 },
          },
          {
            name: 'Venin noir',
            description: '+9 dégâts/s, soins reçus −75 %',
            mods: { damage: 9, healReduction: 0.75 },
          },
          {
            name: 'Peste',
            description: '+18 dégâts/s, plus aucun soin reçu',
            mods: { damage: 18, healReduction: 1 },
          },
        ],
      },
    ],
  },
  barracks: {
    name: 'Caserne',
    role: 'Blocage au corps à corps',
    description:
      'Des soldats gardent le chemin près de la caserne : chacun bloque un ennemi et le combat à l’épée. Un soldat tombé ne revient pas (les blessés guérissent entre les vagues) : une caserne vide ne sert plus à rien.',
    directDamage: false,
    cost: 150,
    damage: 7,
    fireRate: 1,
    range: 2.5,
    damageType: 'physical',
    attack: 'melee',
    projectileSpeed: 0,
    soldiers: { count: 3, hp: 150, armor: 3 },
    paths: [
      {
        name: 'Garnison',
        levels: [
          {
            name: 'Recrues',
            description: '+1 soldat (une nouvelle recrue arrive)',
            mods: { soldiers: 1 },
          },
          {
            name: 'Escouade',
            description: '+1 soldat (5 en tout), +50 PV chacun',
            mods: { soldiers: 1, soldierHp: 50 },
          },
          {
            name: 'Compagnie',
            description: '+120 PV et +3 armure pour chaque soldat',
            mods: { soldierHp: 120, soldierArmor: 3 },
          },
        ],
      },
      {
        name: 'Vétérans',
        levels: [
          {
            name: 'Épées affûtées',
            description: '+5 dégâts, +2 armure',
            mods: { damage: 5, soldierArmor: 2 },
          },
          {
            name: 'Cottes de mailles',
            description: '+12 dégâts, +4 armure, +40 PV',
            mods: { damage: 12, soldierArmor: 4, soldierHp: 40 },
          },
          {
            name: 'Champions',
            description: '+25 dégâts, +7 armure, +100 PV',
            mods: { damage: 25, soldierArmor: 7, soldierHp: 100 },
          },
        ],
      },
    ],
  },
};

/** Build-bar order. */
export const ALL_TOWERS: readonly TowerId[] = [
  'crossbow',
  'cannon',
  'wizard',
  'ice',
  'fire',
  'poison',
  'barracks',
];

/**
 * Towers of a run created without a starting choice (tests, simulator presets).
 * A real game uses the starting choice instead (RunOptions.towers = 'choice').
 */
export const STARTING_TOWERS: readonly TowerId[] = ['crossbow', 'wizard', 'cannon'];

/** Starting choice and purchase of the other towers during the run (Phase 10). */
export const TOWER_UNLOCK = {
  /** Towers picked before the first wave (the Artilleurs perk raises it). */
  startingChoices: 3,
  /** Price of the first unlock bought during the run, then + `priceStep` per unlock. */
  basePrice: 200,
  priceStep: 100,
} as const;
