import type { TowerId } from './towers';

/** Roguelite cards: pick 1 out of 3 every few waves (ROADMAP 3.10). */

export type CardId =
  | 'gold'
  | 'castleHp'
  | 'crossbowRange'
  | 'cannonDamage'
  | 'wizardChain'
  | 'allFireRate'
  | 'forgeKit'
  | 'relic'
  | 'shatter'
  | 'kindling'
  | 'conductor'
  | 'thermalShock'
  | 'flammableGas';

/** A state of an enemy that a synergy card looks at. Slowed includes frozen. */
export type EnemyStatus = 'slowed' | 'burning' | 'poisoned';

/**
 * Synergy between two towers: the damage of `attacker` (its hits and its burns) is
 * multiplied by 1 + `bonus` against enemies in the `when` state. Taking the same card
 * again adds its bonus once more.
 */
export interface Synergy {
  readonly attacker: TowerId;
  readonly when: EnemyStatus;
  readonly bonus: number;
}

export interface CardDef {
  readonly name: string;
  readonly icon: string;
  readonly description: string;
  readonly weight: number;
  /** Only offered when all these towers are unlocked. */
  readonly needs?: readonly TowerId[];
  readonly synergy?: Synergy;
}

export const CARDS: Record<CardId, CardDef> = {
  gold: { name: 'Bourse', icon: ':sack:', description: '+150 or.', weight: 12 },
  castleHp: { name: 'Remparts', icon: ':wall:', description: '+3 PV au château.', weight: 10 },
  crossbowRange: {
    name: 'Lunettes d’arbalétrier',
    icon: ':target:',
    description: 'Toutes les Arbalètes : +10 % de portée.',
    weight: 8,
    needs: ['crossbow'],
  },
  cannonDamage: {
    name: 'Poudre noire',
    icon: ':bomb:',
    description: 'Tous les Canons : +15 % de dégâts.',
    weight: 8,
    needs: ['cannon'],
  },
  wizardChain: {
    name: 'Bâton conducteur',
    icon: ':bolt:',
    description: 'Toutes les Tours de Sorcier : l’éclair touche 1 cible de plus.',
    weight: 8,
    needs: ['wizard'],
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
  // --- synergies between two towers (Phase 10) ---
  shatter: {
    name: 'Glace fragile',
    icon: ':snow:',
    description: 'Les ennemis ralentis ou gelés subissent +20 % de dégâts des Canons.',
    weight: 12,
    needs: ['ice', 'cannon'],
    synergy: { attacker: 'cannon', when: 'slowed', bonus: 0.2 },
  },
  kindling: {
    name: 'Cibles enflammées',
    icon: ':fire:',
    description: 'Les ennemis en feu subissent +25 % de dégâts des Arbalètes.',
    weight: 12,
    needs: ['fire', 'crossbow'],
    synergy: { attacker: 'crossbow', when: 'burning', bonus: 0.25 },
  },
  conductor: {
    name: 'Venin conducteur',
    icon: ':bolt:',
    description: 'Les ennemis empoisonnés subissent +30 % de dégâts des Tours de Sorcier.',
    weight: 12,
    needs: ['poison', 'wizard'],
    synergy: { attacker: 'wizard', when: 'poisoned', bonus: 0.3 },
  },
  thermalShock: {
    name: 'Choc thermique',
    icon: ':burst:',
    description: 'Les ennemis ralentis ou gelés brûlent 40 % plus fort (Tours de feu).',
    weight: 12,
    needs: ['ice', 'fire'],
    synergy: { attacker: 'fire', when: 'slowed', bonus: 0.4 },
  },
  flammableGas: {
    name: 'Gaz inflammable',
    icon: ':poison:',
    description: 'Les ennemis empoisonnés brûlent 40 % plus fort (Tours de feu).',
    weight: 12,
    needs: ['poison', 'fire'],
    synergy: { attacker: 'fire', when: 'poisoned', bonus: 0.4 },
  },
};

export const CARD_RULES = {
  /** Cards offered at each draw. */
  offers: 3,
  /** A card draw happens after every N waves. */
  every: 4,
  /**
   * Rerolling the offered cards: the first reroll of each draw is free, then it costs
   * rerollBaseCost x rerollCostMultiplier^(n - 1) gold (n = paid rerolls so far + 1).
   */
  freeRerolls: 1,
  rerollBaseCost: 40,
  rerollCostMultiplier: 2,
  goldAmount: 150,
  castleHpAmount: 3,
  crossbowRangeMult: 1.1,
  cannonDamageMult: 1.15,
  wizardExtraChain: 1,
  allFireRateMult: 1.08,
  forgeKitTokens: 1,
  forgeKitStones: 1,
} as const;
