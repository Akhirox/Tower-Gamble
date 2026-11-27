import type { TowerId } from './towers';

/** Roguelite cards: pick 1 out of 3 every few waves (ROADMAP 3.10). */

export type CardId =
  | 'unlockCannon'
  | 'unlockWizard'
  | 'gold'
  | 'castleHp'
  | 'crossbowRange'
  | 'cannonDamage'
  | 'wizardChain'
  | 'allFireRate'
  | 'forgeKit'
  | 'relic';

export interface CardDef {
  readonly name: string;
  readonly icon: string;
  readonly description: string;
  readonly weight: number;
  /** Tower unlocked by this card. */
  readonly unlocks?: TowerId;
  /** Only offered if this tower is unlocked. */
  readonly needsTower?: TowerId;
}

export const CARDS: Record<CardId, CardDef> = {
  unlockCannon: {
    name: 'Canon',
    icon: ':bomb:',
    description: 'Débloque la tour Canon : boulets explosifs, dégâts de zone.',
    weight: 14,
    unlocks: 'cannon',
  },
  unlockWizard: {
    name: 'Tour de Sorcier',
    icon: ':orb:',
    description: 'Débloque la Tour de Sorcier : éclair magique qui rebondit.',
    weight: 14,
    unlocks: 'wizard',
  },
  gold: { name: 'Bourse', icon: ':sack:', description: '+150 or.', weight: 12 },
  castleHp: { name: 'Remparts', icon: ':wall:', description: '+3 PV au château.', weight: 10 },
  crossbowRange: {
    name: 'Lunettes d’arbalétrier',
    icon: ':target:',
    description: 'Toutes les Arbalètes : +10 % de portée.',
    weight: 8,
    needsTower: 'crossbow',
  },
  cannonDamage: {
    name: 'Poudre noire',
    icon: ':bomb:',
    description: 'Tous les Canons : +15 % de dégâts.',
    weight: 8,
    needsTower: 'cannon',
  },
  wizardChain: {
    name: 'Bâton conducteur',
    icon: ':bolt:',
    description: 'Toutes les Tours de Sorcier : l’éclair touche 1 cible de plus.',
    weight: 8,
    needsTower: 'wizard',
  },
  allFireRate: {
    name: 'Tambours de guerre',
    icon: ':drum:',
    description: 'Toutes les tours : +8 % de cadence.',
    weight: 8,
  },
  relic: {
    name: 'Relique',
    icon: ':urn:',
    description: 'Une relique au hasard (voir l’inventaire en haut à gauche).',
    weight: 7,
  },
  forgeKit: {
    name: 'Trousse du forgeron',
    icon: ':hammer:',
    description: '+1 Jeton de forge et +1 Pierre de fortune (prochain roll au moins Rare).',
    weight: 10,
  },
};

export const CARD_RULES = {
  /** Cards offered at each draw. */
  offers: 3,
  /** A card draw happens after every N waves. */
  every: 4,
  goldAmount: 150,
  castleHpAmount: 3,
  crossbowRangeMult: 1.1,
  cannonDamageMult: 1.15,
  wizardExtraChain: 1,
  allFireRateMult: 1.08,
  forgeKitTokens: 1,
  forgeKitStones: 1,
} as const;
