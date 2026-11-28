/** Relics: permanent run bonuses that bend luck (ROADMAP 3.11). */

export type RelicId =
  | 'horseshoe'
  | 'loadedDie'
  | 'clover'
  | 'compass'
  | 'leakyPurse'
  | 'shamanEye'
  | 'doubleBet'
  | 'dwarfAnvil';

export interface RelicDef {
  readonly name: string;
  readonly icon: string;
  readonly description: string;
  /** False while the system it affects doesn't exist yet (not offered). */
  readonly available: boolean;
}

export const RELICS: Record<RelicId, RelicDef> = {
  horseshoe: {
    name: 'Fer à cheval',
    icon: ':magnet:',
    description: '+1 point de chance sur toutes les forges : meilleurs paliers plus fréquents.',
    available: true,
  },
  loadedDie: {
    name: 'Dé pipé',
    icon: ':dice:',
    description: '+0,25 à toutes les cotes de paris.',
    available: true,
  },
  clover: {
    name: 'Trèfle à 4 feuilles',
    icon: ':clover:',
    description: 'Le Trésorier gobelin apparaît deux fois plus souvent.',
    available: true,
  },
  compass: {
    name: 'Boussole du cartographe',
    icon: ':compass:',
    description: 'Tuiles proposées plus rares, et la première relance de tuiles est gratuite.',
    available: true,
  },
  leakyPurse: {
    name: 'Bourse percée',
    icon: ':sack:',
    description: 'Le premier pari perdu de chaque vague est remboursé à moitié.',
    available: true,
  },
  shamanEye: {
    name: 'Œil du Chaman',
    icon: ':eye:',
    description:
      'Une relance gratuite d’un rouleau de la machine à sous du Casino par préparation.',
    available: true,
  },
  doubleBet: {
    name: 'Double mise',
    icon: ':victory:',
    description: 'Permet de prendre 2 paris par vague.',
    available: true,
  },
  dwarfAnvil: {
    name: 'Enclume naine',
    icon: ':pickaxe:',
    description: 'Les rolls de forge ne donnent jamais le palier Commun.',
    available: true,
  },
};

export const RELIC_RULES = {
  /** Fer à cheval: forge luck points. */
  horseshoeLuck: 1,
  /** Dé pipé: added to every bet's odds. */
  loadedDieOdds: 0.25,
  /** Trèfle: Treasurer chance multiplier. */
  cloverMultiplier: 2,
  /** Boussole: rarity weights shift (rare and better x this). */
  compassRarityBoost: 1.6,
  /** Bourse percée: share of the first lost stake refunded. */
  leakyPurseRefund: 0.5,
  /** Double mise: bets per wave. */
  doubleBetMax: 2,
  /** Enclume naine: minimum forge tier (1 = Peu commun). */
  dwarfAnvilMinTier: 1,
} as const;
