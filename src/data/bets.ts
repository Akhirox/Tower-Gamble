/**
 * Performance bets (ROADMAP 3.8). Odds are the total payout multiplier of the stake.
 * Tuned with the simulator (Phase 9, `npm run sim`): a player who picks bets he can win
 * expects about +5 to +15 % per bet, a blind bettor about break-even or less.
 */

export type BetId =
  'noLeak' | 'blitz' | 'lazyBuilder' | 'artillery' | 'massacre' | 'coupDeGrace' | 'bounty';

/** What must be true for a bet to be offered. */
export type BetRequirement = 'cannon' | 'wizard' | 'heavyEnemy' | 'treasurer';

export interface BetDef {
  readonly name: string;
  readonly icon: string;
  /** Condition shown to the player. `{X}` is replaced by the Blitz time limit. */
  readonly condition: string;
  readonly odds: number;
  readonly requires?: readonly BetRequirement[];
}

export const BETS: Record<BetId, BetDef> = {
  noLeak: {
    name: 'Sans fuite',
    icon: ':shield:',
    condition: 'Aucun ennemi n’atteint le château.',
    odds: 1.35,
  },
  blitz: {
    name: 'Blitz',
    icon: ':hourglass:',
    condition: 'La vague est terminée en moins de {X} s.',
    odds: 1.6,
  },
  lazyBuilder: {
    name: 'Bâtisseur paresseux',
    icon: ':sleep:',
    condition: 'Aucune construction, amélioration ni forge pendant la vague.',
    odds: 1.12,
  },
  artillery: {
    name: 'Artilleur',
    icon: ':bomb:',
    condition: 'Plus de 50 % des ennemis tués le sont par des Canons.',
    odds: 2.2,
    requires: ['cannon'],
  },
  massacre: {
    name: 'Massacre',
    icon: ':skull:',
    condition: 'Tuer 6 ennemis en moins de 3 secondes.',
    odds: 2.7,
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
  /** Massacre: kills needed inside the time window (seconds). */
  massacreKills: 6,
  massacreWindow: 3,
  /** Artillery: share of the kills that must come from Cannons (strictly more than). */
  artilleryShare: 0.5,
  /**
   * Blitz time limit = last spawn time + this fraction of the time an average enemy of the
   * wave needs to walk the shortest route. Rounded up to a whole second.
   */
  blitzWalkFraction: 0.65,
} as const;
