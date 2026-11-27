/** Settings of the simulator's AI players (src/sim/ai.ts). Not used by the game itself. */
export const SIM_AI = {
  /** Towers the AI builds at most. */
  maxTowers: 14,
  /** Gambler: forge rolls paid with gold per preparation, and gold always kept aside. */
  goldForgeRollsPerPrep: 2,
  goldForgeReserve: 0,
  /** Gambler: spins once every this many waves, or when its gold is this many times the price. */
  spinEveryWaves: 3,
  spinWhenGoldTimesPrice: 3,
  /** Gambler: takes a bet only if its expected payout (stake = 1) reaches this. */
  minBetValue: 1,
  /** Chance levels the AI assigns to a bet, from what it saw in the last wave. */
  confidence: { unknown: 0.3, unlikely: 0.2, likely: 0.75, sure: 0.95 },
  /** Blitz looks safe when the last wave ended before this share of its limit. */
  blitzSafeRatio: 0.85,
  /** Lazy builder is "sure" while the castle has more than this share of its HP. */
  lazyMinCastleShare: 0.5,
  /** Artillery looks safe when Cannons made more than this share of the last kills. */
  artilleryShare: 0.6,
  /** Bounty looks safe when the Treasurer kill rate so far reaches this. */
  bountyKillRate: 0.6,
} as const;
