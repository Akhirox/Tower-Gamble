/**
 * Performance bets (ROADMAP 3.8). Odds are the total payout multiplier of the stake.
 * Tuned with the simulator (Phase 9, `npm run sim`): a player who picks bets he can win
 * expects about +5 to +15 % per bet, a blind bettor about break-even or less.
 */

export type BetId =
  'noLeak' | 'blitz' | 'horde' | 'tough' | 'swift' | 'artillery' | 'coupDeGrace' | 'bounty';

/** What must be true for a bet to be offered. */
export type BetRequirement = 'cannon' | 'wizard' | 'heavyEnemy' | 'treasurer';

export interface BetDef {
  readonly name: string;
  readonly icon: string;
  /** Condition shown to the player. `{X}` is replaced by the Blitz time limit. */
  readonly condition: string;
  readonly odds: number;
  readonly requires?: readonly BetRequirement[];
  /**
   * Challenge bets make the wave itself harder while the bet is on (bosses and the Goblin
   * Treasurer are never duplicated): more enemies, more HP, faster.
   */
  readonly waveModifier?: BetWaveModifier;
}

export interface BetWaveModifier {
  /** Non-boss enemies x this (1.5 = +50 % enemies). */
  readonly enemyMult?: number;
  readonly hpMult?: number;
  readonly speedMult?: number;
}

export const BETS: Record<BetId, BetDef> = {
  noLeak: {
    name: 'Sans fuite',
    icon: ':shield:',
    condition: 'Aucun ennemi n’atteint le château.',
    odds: 1.6,
  },
  blitz: {
    name: 'Blitz',
    icon: ':hourglass:',
    condition: 'La vague est terminée en moins de {X} s.',
    odds: 1.6,
  },
  horde: {
    name: 'Horde',
    icon: ':horn:',
    condition: 'Défi : la vague a +50 % d’ennemis. Gagné si aucun n’atteint le château.',
    odds: 1.9,
    waveModifier: { enemyMult: 1.5 },
  },
  tough: {
    name: 'Peau dure',
    icon: ':shield:',
    condition: 'Défi : les ennemis ont +40 % de PV. Gagné si aucun n’atteint le château.',
    odds: 1.7,
    waveModifier: { hpMult: 1.4 },
  },
  swift: {
    name: 'Sprint',
    icon: ':drum:',
    condition: 'Défi : les ennemis vont 25 % plus vite. Gagné si aucun n’atteint le château.',
    odds: 1.45,
    waveModifier: { speedMult: 1.25 },
  },
  artillery: {
    name: 'Artilleur',
    icon: ':bomb:',
    condition: 'Plus de 50 % des ennemis tués le sont par des Canons.',
    odds: 2.2,
    requires: ['cannon'],
  },
  coupDeGrace: {
    name: 'Coup de grâce',
    icon: ':bolt:',
    condition: 'Un Troll ou le Chef de guerre est achevé par une Tour de Sorcier.',
    odds: 3,
    requires: ['wizard', 'heavyEnemy'],
  },
  bounty: {
    name: 'Chasseur de primes',
    icon: ':sack:',
    condition: 'Tuer le Trésorier gobelin s’il apparaît (remboursé s’il ne vient pas).',
    odds: 2.5,
    // The Goblin Treasurer arrives in Phase 6: not offered before that.
    requires: ['treasurer'],
  },
};

export const BET_RULES = {
  /** Bets are offered during the preparation of this wave and later ones. */
  fromWave: 3,
  /** Bets offered at each preparation. */
  offers: 3,
  /** Bets the player may take per wave (2 with the "Double mise" relic, Phase 6). */
  maxPerWave: 1,
  /** Stake choices, as a fraction of the current gold. */
  stakes: [0.25, 0.5, 1] as readonly number[],
  /** Artillery: share of the kills that must come from Cannons (strictly more than). */
  artilleryShare: 0.5,
  /**
   * Blitz time limit = last spawn time + this fraction of the time an average enemy of the
   * wave needs to walk the shortest route. Rounded up to a whole second.
   */
  blitzWalkFraction: 0.65,
} as const;
