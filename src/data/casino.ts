/**
 * The Casino: it opens its doors every few waves (the preparation of waves 4, 8, 12...) and
 * gathers the slot machine (data/slots.ts), a European roulette and a blackjack table. Gold
 * only (never real money), odds always shown, and closing it is always possible.
 */

export type CasinoGame = 'slots' | 'roulette' | 'blackjack';

export const CASINO_GAMES: readonly CasinoGame[] = ['slots', 'roulette', 'blackjack'];

export const CASINO_GAME_DEFS: Record<CasinoGame, { name: string; icon: string }> = {
  slots: { name: 'Machine à sous', icon: ':slots:' },
  roulette: { name: 'Roulette', icon: ':wheel:' },
  blackjack: { name: 'Blackjack', icon: ':cards:' },
};

export const CASINO = {
  /** Chip values (gold) the player can stake; only those he can afford are offered. */
  chips: [10, 25, 50, 100] as readonly number[],
  /** The casino is open during the preparation of every wave that is a multiple of this. */
  openEvery: 4,
  /**
   * Casino chips (« jetons ») are earned by the challenges of the waves and kept until they
   * are wagered (roulette or blackjack only): each one is a free stake of `chipValue` gold,
   * a win pays like a normal stake.
   */
  chipValue: 10,
  chipRewards: {
    /** A wave with no enemy reaching the castle. */
    perfectWave: 1,
    /** A won bet (Sans fuite, Blitz, Artilleur...). */
    betWon: 1,
    /** A won challenge bet (Horde, Peau dure, Sprint): they make the wave harder. */
    challengeWon: 2,
  },
  /** Roulette results kept for the history strip. */
  rouletteHistory: 12,
  /** Roulette: total stake allowed on one spin (table limit). */
  rouletteTableLimit: 200,
  /** Blackjack: biggest initial stake (doubling may go beyond). */
  blackjackMaxStake: 100,
} as const;

/** European roulette: numbers 0..36, 0 is green. */
export const ROULETTE = {
  maxNumber: 36,
  /** Red numbers of a European wheel (the others, except 0, are black). */
  red: [1, 3, 5, 7, 9, 12, 14, 16, 18, 19, 21, 23, 25, 27, 30, 32, 34, 36] as readonly number[],
  /** Order of the pockets around the wheel (for the animation). */
  wheelOrder: [
    0, 32, 15, 19, 4, 21, 2, 25, 17, 34, 6, 27, 13, 36, 11, 30, 8, 23, 10, 5, 24, 16, 33, 1, 20, 14,
    31, 9, 22, 18, 29, 7, 28, 12, 35, 3, 26,
  ] as readonly number[],
  /** Total payout (stake included) per kind of bet. */
  payout: {
    red: 2,
    black: 2,
    even: 2,
    odd: 2,
    low: 2,
    high: 2,
    dozen: 3,
    straight: 36,
  },
} as const;

export type RouletteBetKind = keyof typeof ROULETTE.payout;

/** Names shown on the table. */
export const ROULETTE_BET_NAMES: Record<RouletteBetKind, string> = {
  red: 'Rouge',
  black: 'Noir',
  even: 'Pair',
  odd: 'Impair',
  low: 'Manque (1-18)',
  high: 'Passe (19-36)',
  dozen: 'Douzaine',
  straight: 'Plein',
};

/** Blackjack rules (infinite deck: every card is drawn with the same odds). */
export const BLACKJACK = {
  /** The dealer draws below this total and stands on every 17 (soft ones included). */
  dealerStandsOn: 17,
  /** Total payouts, stake included. */
  blackjackPayout: 2.5,
  winPayout: 2,
  pushPayout: 1,
} as const;

/** Casino animations (seconds). */
export const CASINO_ANIM = {
  rouletteSpin: 3.2,
  /** Delay between two dealt cards. */
  cardDelay: 0.32,
} as const;
