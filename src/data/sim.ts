import type { TowerId } from './towers';

/** Settings of the simulator's AI players (src/sim/ai.ts). Not used by the game itself. */
export const SIM_AI = {
  /** Starting towers when none is given (first = main damage dealer). */
  defaultTrio: ['crossbow', 'wizard', 'cannon'] as readonly TowerId[],
  /** Trios tried by `npm run sim -- --trio all` (first = main damage dealer). */
  trios: [
    ['crossbow', 'wizard', 'cannon'],
    ['crossbow', 'cannon', 'ice'],
    ['crossbow', 'fire', 'poison'],
    ['wizard', 'ice', 'fire'],
    ['cannon', 'poison', 'crossbow'],
    ['crossbow', 'wizard', 'ice'],
    ['wizard', 'cannon', 'poison'],
    ['crossbow', 'fire', 'ice'],
    ['crossbow', 'barracks', 'wizard'],
    ['wizard', 'barracks', 'fire'],
    ['cannon', 'barracks', 'ice'],
    ['barracks', 'fire', 'poison'],
  ] as readonly (readonly TowerId[])[],
  /**
   * Build order: each number is an index in the AI's towers (starting ones in their
   * order, then the bought ones); an index it does not have falls back to the first.
   */
  buildPattern: [0, 0, 1, 2, 0, 1, 3, 0, 2] as readonly number[],
  /** Preferred main upgrade path per tower. */
  mainPath: {
    crossbow: 0,
    cannon: 0,
    wizard: 0,
    ice: 0,
    fire: 0,
    poison: 1,
    barracks: 1,
  } as Record<TowerId, 0 | 1>,
  /**
   * Barracks placement: a rally point on a bend scores `bendBonus` (plus 1 per tower covering
   * it); never closer than `minCastleDistance` cells to the castle nor `minSpacing` cells
   * to another barracks' rally point.
   */
  barracks: { bendBonus: 2, minCastleDistance: 3, minSpacing: 2 },
  /** Towers bought during the run, in this order of preference. */
  unlockPreference: [
    'wizard',
    'crossbow',
    'cannon',
    'fire',
    'ice',
    'poison',
    'barracks',
  ] as readonly TowerId[],
  /**
   * Buys an unlock from this wave on (the Crossbow first when no starting damage tower is as
   * cheap), at most `max` times, keeping `goldReserve` aside,
   * then builds `build` copies of the bought tower before anything else.
   */
  unlock: { fromWave: 5, max: 1, goldReserve: 0, build: 1 },
  /** Upgrades of support towers (no strong direct damage) count as this much more costly. */
  supportUpgradeCostMult: 2,
  /**
   * Mana: the AI does not build a magic tower that would bring the magic towers below this
   * efficiency (it builds a non-magic one, or upgrades instead).
   */
  mana: { minBuildEfficiency: 0.8 },
  /**
   * Economy: a mine or a mine upgrade is bought when the gold it will still earn reaches
   * `minePayback` times its price; tiles with a mana source (when the next magic tower
   * would lack mana) or a gold vein are preferred by this many places of TILE_PREFERENCE
   * (a bigger detour costs the AI more than the mana or the gold brings).
   */
  economy: { minePayback: 2, manaTileBonus: 1, veinTileBonus: 0 },
  /** Towers the AI builds at most. */
  maxTowers: 14,
  /** Gambler: forge rolls paid with gold per preparation, and gold always kept aside. */
  goldForgeRollsPerPrep: 2,
  goldForgeReserve: 0,
  /** Gambler: spins once every this many waves, or when its gold is this many times the price. */
  spinEveryWaves: 3,
  spinWhenGoldTimesPrice: 3,
  /**
   * Casino: every strategy wagers the free chip (it costs nothing) on Rouge. The gambler also
   * plays one blackjack hand of `blackjackStake` gold per preparation when it has that much
   * gold beyond `blackjackReserve`, hitting below `hitBelow` (and doubling on 10 or 11 when the
   * dealer shows 2 to 9).
   */
  casino: { blackjackStake: 25, blackjackReserve: 0, hitBelow: 17, doubleOn: [10, 11] },
  /** Gambler: takes a bet only if its expected payout (stake = 1) reaches this. */
  minBetValue: 1,
  /** Chance levels the AI assigns to a bet, from what it saw in the last wave. */
  confidence: { unknown: 0.3, unlikely: 0.2, likely: 0.75, sure: 0.95 },
  /** Blitz looks safe when the last wave ended before this share of its limit. */
  blitzSafeRatio: 0.85,
  /** Artillery looks safe when Cannons made more than this share of the last kills. */
  artilleryShare: 0.6,
  /** Bounty looks safe when the Treasurer kill rate so far reaches this. */
  bountyKillRate: 0.6,
} as const;
