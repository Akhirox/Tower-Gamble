/** Meta-progression between runs: the Camp and the Crânes d'or (ROADMAP 3.12). */

export type PerkId =
  | 'warChest'
  | 'ramparts'
  | 'smithReserve'
  | 'stoneBag'
  | 'cartographer'
  | 'artillery'
  | 'mageCircle'
  | 'heritage'
  | 'strategist';

export type MetaRarity = 'common' | 'rare' | 'epic' | 'legendary';

export const META_RARITY_ORDER: readonly MetaRarity[] = ['common', 'rare', 'epic', 'legendary'];

export const META_RARITIES: Record<MetaRarity, { name: string; weight: number; color: string }> = {
  common: { name: 'Commun', weight: 55, color: '#b8b8b8' },
  rare: { name: 'Rare', weight: 30, color: '#4a9ee0' },
  epic: { name: 'Épique', weight: 12, color: '#b56cff' },
  legendary: { name: 'Légendaire', weight: 3, color: '#ffb020' },
};

export interface PerkDef {
  readonly name: string;
  readonly icon: string;
  readonly rarity: MetaRarity;
  readonly maxLevel: number;
  /** Effect at a given level (1..max), for the Camp. */
  readonly effect: (level: number) => string;
}

export const PERK_VALUES = {
  startGoldPerLevel: 25,
  castleHpPerLevel: 2,
  tokensPerLevel: 1,
  stonesPerLevel: 1,
  /** Cartographer: discount on the first tile reroll of each preparation. */
  cartographerDiscount: 0.5,
  /** Heritage: relics offered at the start. */
  heritageChoices: 3,
  /** Strategist: cards offered instead of 3. */
  strategistCards: 4,
  /** Artilleurs: extra towers picked at the start (3 + 1 = 4). */
  artilleryExtraTowers: 1,
  /** Cercle des mages: discount on the first tower unlock bought during the run. */
  mageCircleDiscount: 0.5,
} as const;

export const PERKS: Record<PerkId, PerkDef> = {
  warChest: {
    name: 'Trésor de guerre',
    icon: ':sack:',
    rarity: 'common',
    maxLevel: 5,
    effect: (l) => `+${l * PERK_VALUES.startGoldPerLevel} or de départ`,
  },
  ramparts: {
    name: 'Remparts renforcés',
    icon: ':wall:',
    rarity: 'common',
    maxLevel: 5,
    effect: (l) => `+${l * PERK_VALUES.castleHpPerLevel} PV au château`,
  },
  smithReserve: {
    name: 'Réserve du forgeron',
    icon: ':hammer:',
    rarity: 'rare',
    maxLevel: 3,
    effect: (l) => `+${l} Jeton${l > 1 ? 's' : ''} de forge au départ`,
  },
  stoneBag: {
    name: 'Bourse de pierres',
    icon: ':gem:',
    rarity: 'rare',
    maxLevel: 2,
    effect: (l) => `+${l} Pierre${l > 1 ? 's' : ''} de fortune au départ`,
  },
  cartographer: {
    name: 'Cartographe',
    icon: ':map:',
    rarity: 'rare',
    maxLevel: 1,
    effect: () => 'Première relance de tuiles de chaque préparation à −50 %',
  },
  // Ids kept from before Phase 10 so the saves stay valid; the effects changed.
  artillery: {
    name: 'Arsenal',
    icon: ':castle:',
    rarity: 'epic',
    maxLevel: 1,
    effect: () => '4 tours au choix au départ au lieu de 3',
  },
  mageCircle: {
    name: 'Cercle des bâtisseurs',
    icon: ':key:',
    rarity: 'epic',
    maxLevel: 1,
    effect: () => 'Premier déblocage de tour de chaque partie à −50 %',
  },
  heritage: {
    name: 'Héritage',
    icon: ':urn:',
    rarity: 'legendary',
    maxLevel: 1,
    effect: () => 'Choisir 1 relique parmi 3 en début de partie',
  },
  strategist: {
    name: 'Grand stratège',
    icon: ':pawn:',
    rarity: 'legendary',
    maxLevel: 1,
    effect: () => 'Les cartes proposent 4 choix au lieu de 3',
  },
};

export const PERK_ORDER = Object.keys(PERKS) as PerkId[];

export const META = {
  /** Skulls earned at the end of a run. */
  skullsPerWave: 2,
  skullsPerBoss: 10,
  skullsVictory: 40,
  skullsPerTreasurer: 3,
  skullsPerBetWon: 2,
  /**
   * Endless mode: skulls per bonus wave cleared after the victory, with a cap per run so a
   * long endless run can't farm skulls (granted wave by wave, the victory reward stays once).
   */
  endlessSkullsPerWave: 2,
  endlessSkullCap: 30,
  /** War chest price. */
  chestCost: 30,
  /** A chest is at least Epic after this many chests without Epic or Legendary. */
  pityAfter: 6,
  /** Skulls given back when the drawn perk is already maxed (fraction of the chest price). */
  duplicateRefund: 0.5,
  /** Direct purchase of one level = chest price x this, by rarity (the safe option). */
  directBuyMult: { common: 2, rare: 3, epic: 4, legendary: 6 } as Record<MetaRarity, number>,
} as const;

/** Local save key (versioned). */
export const META_SAVE_KEY = 'tour-de-chance.meta.v1';

/** Local key of the run in progress (auto-save between waves, separate from the Camp). */
export const RUN_SAVE_KEY = 'tour-de-chance.run.v1';
