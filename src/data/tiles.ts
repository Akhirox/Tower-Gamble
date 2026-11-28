import type { TileType } from './map';
import type { TowerId } from './towers';

/** Tile deck: rarities, special features, Mystery and Cursed tiles (ROADMAP 3.1). */

export type ExpansionType = Exclude<TileType, 'castle'>;

export type Rarity = 'common' | 'uncommon' | 'rare' | 'legendary';

export const RARITY_ORDER: readonly Rarity[] = ['common', 'uncommon', 'rare', 'legendary'];

export const RARITIES: Record<Rarity, { name: string; weight: number; color: string }> = {
  common: { name: 'Commune', weight: 60, color: '#b8b8b8' },
  uncommon: { name: 'Peu commune', weight: 28, color: '#4ade80' },
  rare: { name: 'Rare', weight: 10, color: '#4a9ee0' },
  legendary: { name: 'Légendaire', weight: 2, color: '#e2b53c' },
};

export type FeatureId = 'goldVein' | 'forgeAltar' | 'ruins' | 'promontory' | 'manaSource';

export const FEATURE_ORDER: readonly FeatureId[] = [
  'goldVein',
  'forgeAltar',
  'ruins',
  'promontory',
  'manaSource',
];

export interface FeatureDef {
  readonly name: string;
  readonly icon: string;
  readonly description: string;
  /** Prevents building a tower on the cell. */
  readonly blocksTowers: boolean;
}

export const FEATURES: Record<FeatureId, FeatureDef> = {
  goldVein: {
    name: 'Filon d’or',
    icon: ':pickaxe:',
    description:
      'Une Mine construite ici rapporte tout son or à chaque vague (ailleurs, seulement 60 %).',
    blocksTowers: true,
  },
  forgeAltar: {
    name: 'Autel de forge',
    icon: ':fire:',
    description: 'Les tours à 2 cases ou moins ont +10 % de réussite à la forge.',
    blocksTowers: true,
  },
  ruins: {
    name: 'Ruines',
    icon: ':ruins:',
    description: 'Un coffre scellé dort ici. Il pourra être ouvert une fois (Phase 6).',
    blocksTowers: true,
  },
  promontory: {
    name: 'Promontoire',
    icon: ':mountain:',
    description: 'Case très haute : une tour posée ici gagne +40 % de portée.',
    blocksTowers: false,
  },
  manaSource: {
    name: 'Source de mana',
    icon: ':mana:',
    description:
      'Un Extracteur construit ici produit tout son mana à chaque seconde de vague (ailleurs, seulement la moitié).',
    blocksTowers: true,
  },
};

export const TILE_DECK = {
  /** Tiles offered at each expansion. */
  offers: 3,
  /**
   * The map grows by one chosen tile after every N waves. Slow on purpose: players group
   * their towers, so a long path they never defend adds nothing (playtest feedback).
   */
  expandEvery: 3,
  /** Type weights for common/uncommon/rare tiles (crossroads only comes as a rare). */
  typeWeights: { straight: 16, turn: 36, serpent: 22, fork: 12, crossroads: 0 } as Record<
    ExpansionType,
    number
  >,
  /** Every set of offers contains at least one Turn (when one fits). */
  guaranteeTurn: true,
  /**
   * After this many tiles in a row that go straight through (entry and exit facing each
   * other), Straight tiles are no longer offered until the path bends again.
   */
  maxStraightStreak: 2,
  /** A rare tile is a Crossroads with this chance, otherwise a tile with 2 features. */
  rareCrossroadsChance: 0.5,
  /** Features a tile draws on the map stream (several on one tile are always different). */
  mapFeatures: ['goldVein', 'forgeAltar', 'ruins', 'promontory'] as readonly FeatureId[],
  /**
   * Chance that a tile with features turns its first one into a mana source (Phase 12,
   * rolled on the run's mana stream; every biome).
   */
  manaSourceChance: 0.35,
  /** Features per rarity (rare non-crossroads and legendary use their own rules below). */
  featuresByRarity: { common: 0, uncommon: 1, rare: 2, legendary: 2 } as Record<Rarity, number>,
  /** The legendary tile. */
  legendary: {
    type: 'serpent' as ExpansionType,
    features: ['forgeAltar', 'goldVein'] as FeatureId[],
  },
  /** Chance that an offered tile is a Mystery (face down). */
  mysteryChance: 0.08,
  /** Mystery tiles: rare and legendary weights are multiplied by this. */
  mysteryRareMultiplier: 2,
  /** Mystery tiles: chance to turn out Cursed. */
  mysteryCursedChance: 0.25,
  /** Chance that a visible tile is Cursed. */
  cursedChance: 0.05,
  /** Reroll prices during one preparation: 30, then 60, then 120… */
  rerollBaseCost: 30,
  rerollCostMultiplier: 2,
} as const;

/** Cursed branch (ROADMAP 3.1). */
export const CURSE = {
  /** Enemies from a portal on a cursed branch: x1.5. */
  enemyMultiplier: 1.5,
  /** Gold from enemies that came through a cursed branch: x2. */
  goldMultiplier: 2,
} as const;

/**
 * Mine built on a gold vein (Phase 11): level 1 when built, upgradable to level 3. Gold is
 * paid at the end of every wave.
 */
/** Economy buildings of the build bar (beside the towers). */
export type Structure = 'mine' | 'extractor';
export const STRUCTURES: readonly Structure[] = ['mine', 'extractor'];

/** What the player can place from the build bar. */
export type BuildChoice = TowerId | Structure;

export function isStructure(choice: BuildChoice): choice is Structure {
  return choice === 'mine' || choice === 'extractor';
}

export const MINE = {
  /** Price to build the mine (level 1). */
  cost: 150,
  /**
   * A mine can be built on any free buildable cell; away from a gold vein it only pays this
   * share of its gold (rounded). On a vein it pays in full.
   */
  offVeinMult: 0.6,
  /** Gold per wave at level 1. */
  goldPerWave: 25,
  /** Levels 2 and 3: upgrade price and gold per wave. */
  upgrades: [
    { cost: 125, goldPerWave: 50 },
    { cost: 200, goldPerWave: 80 },
  ] as readonly { readonly cost: number; readonly goldPerWave: number }[],
  /**
   * « Filon instable » (optional, toggled on the mine from `fromLevel`): the mine pays
   * `goldMult` times its gold, but after each wave it collapses with `collapseChance`
   * (rolled on the gamble stream): it falls back to `collapseLevel` and the vein is
   * stabilised again (the option turns off). The safe option stays the default.
   */
  unstable: {
    fromLevel: 2,
    goldMult: 1.6,
    collapseChance: 0.15,
    collapseLevel: 1,
  },
} as const;

/** Height level of a promontory cell (+10 % range per level => +40 %). */
export const PROMONTORY_HEIGHT = 4;
