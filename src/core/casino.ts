/**
 * Casino games (pure logic): European roulette and blackjack. The slot machine lives in
 * core/slots.ts. Randomness only comes from the stream given by the caller (the run's
 * `gamble` stream), so a casino draw never shifts another stream.
 */
import { BLACKJACK, CASINO, ROULETTE, type CasinoGame, type RouletteBetKind } from '../data/casino';
import type { RandomStream } from './rng';

// --- roulette ------------------------------------------------------------------------

export type RouletteColor = 'red' | 'black' | 'green';

/** A bet on the roulette table. `value`: the dozen (1..3) or the number (0..36). */
export interface RouletteBet {
  readonly kind: RouletteBetKind;
  readonly value?: number;
  readonly stake: number;
  /** Paid with the free chip (no gold taken). */
  readonly free?: boolean;
}

export interface RouletteBetResult extends RouletteBet {
  readonly won: boolean;
  /** Gold given back (stake included), 0 when lost. */
  readonly payout: number;
}

export interface RouletteSpin {
  readonly number: number;
  readonly bets: RouletteBetResult[];
  /** Total stake (free chip included). */
  readonly wagered: number;
  readonly payout: number;
}

const RED = new Set(ROULETTE.red);

export function rouletteColor(n: number): RouletteColor {
  if (n === 0) return 'green';
  return RED.has(n) ? 'red' : 'black';
}

/** Draws the pocket where the ball lands (0..36, all equally likely). */
export function spinRouletteNumber(rng: RandomStream): number {
  return rng.int(0, ROULETTE.maxNumber);
}

/** The value of a bet is valid for its kind (a dozen 1..3, a number 0..36). */
export function isValidRouletteBet(bet: RouletteBet): boolean {
  if (!Number.isInteger(bet.stake) || bet.stake <= 0) return false;
  if (!(bet.kind in ROULETTE.payout)) return false;
  if (bet.kind === 'dozen')
    return Number.isInteger(bet.value) && bet.value! >= 1 && bet.value! <= 3;
  if (bet.kind === 'straight') {
    return Number.isInteger(bet.value) && bet.value! >= 0 && bet.value! <= ROULETTE.maxNumber;
  }
  return true;
}

/** Whether a bet wins on pocket `n`. The 0 loses every outside bet (the house edge). */
export function rouletteBetWins(bet: Pick<RouletteBet, 'kind' | 'value'>, n: number): boolean {
  switch (bet.kind) {
    case 'straight':
      return n === bet.value;
    case 'red':
      return rouletteColor(n) === 'red';
    case 'black':
      return rouletteColor(n) === 'black';
  }
  if (n === 0) return false;
  switch (bet.kind) {
    case 'even':
      return n % 2 === 0;
    case 'odd':
      return n % 2 === 1;
    case 'low':
      return n <= 18;
    case 'high':
      return n >= 19;
    case 'dozen':
      return Math.ceil(n / 12) === bet.value;
  }
}

/** Gold given back by a bet on pocket `n` (stake included), 0 when lost. */
export function roulettePayout(bet: RouletteBet, n: number): number {
  return rouletteBetWins(bet, n) ? bet.stake * ROULETTE.payout[bet.kind] : 0;
}

/** Resolves every bet of a spin on pocket `n`. */
export function resolveRoulette(bets: readonly RouletteBet[], n: number): RouletteSpin {
  const results = bets.map((b) => ({
    ...b,
    won: rouletteBetWins(b, n),
    payout: roulettePayout(b, n),
  }));
  return {
    number: n,
    bets: results,
    wagered: bets.reduce((s, b) => s + b.stake, 0),
    payout: results.reduce((s, b) => s + b.payout, 0),
  };
}

/** Exact expected return per gold staked on a kind of bet (36/37 for every kind). */
export function rouletteExpectedReturn(kind: RouletteBetKind, value?: number): number {
  let back = 0;
  const bet: RouletteBet = value === undefined ? { kind, stake: 1 } : { kind, value, stake: 1 };
  for (let n = 0; n <= ROULETTE.maxNumber; n++) back += roulettePayout(bet, n);
  return back / (ROULETTE.maxNumber + 1);
}

// --- blackjack -----------------------------------------------------------------------

/** A card: rank 1 (ace) .. 13 (king); the suit (0..3) is only cosmetic. */
export interface Card {
  readonly rank: number;
  readonly suit: number;
}

export type BlackjackStatus = 'playing' | 'blackjack' | 'won' | 'push' | 'lost';

export interface BlackjackHand {
  /** Current stake (doubled by « Doubler »), free chip included. */
  stake: number;
  /** Part of the stake paid with the free chip. */
  readonly freeStake: number;
  readonly player: Card[];
  /** The dealer's cards; the second one stays hidden while the hand is played. */
  readonly dealer: Card[];
  doubled: boolean;
  status: BlackjackStatus;
  /** Gold given back once settled (stake included). */
  payout: number;
}

/** One card of an infinite deck: each of the 52 cards is equally likely (one draw). */
export function drawCard(rng: RandomStream): Card {
  const i = rng.int(0, 51);
  return { rank: (i % 13) + 1, suit: Math.floor(i / 13) };
}

/** Points of a rank: aces count 1 here (see {@link handValue}), faces 10. */
export function cardPoints(rank: number): number {
  return Math.min(rank, 10);
}

/** Best total of a hand, and whether an ace still counts 11 (a « soft » total). */
export function handValue(cards: readonly Card[]): { total: number; soft: boolean } {
  let total = 0;
  let aces = 0;
  for (const c of cards) {
    total += cardPoints(c.rank);
    if (c.rank === 1) aces++;
  }
  if (aces > 0 && total + 10 <= 21) return { total: total + 10, soft: true };
  return { total, soft: false };
}

export function isBlackjack(cards: readonly Card[]): boolean {
  return cards.length === 2 && handValue(cards).total === 21;
}

/** The dealer draws until 17 or more and stands on every 17 (soft ones included). */
export function dealerPlays(dealer: Card[], draw: () => Card): void {
  while (handValue(dealer).total < BLACKJACK.dealerStandsOn) dealer.push(draw());
}

/** Final status of a finished hand (the dealer has played). */
export function compareHands(player: readonly Card[], dealer: readonly Card[]): BlackjackStatus {
  const p = handValue(player).total;
  const d = handValue(dealer).total;
  if (p > 21) return 'lost';
  if (isBlackjack(player) && !isBlackjack(dealer)) return 'blackjack';
  if (isBlackjack(dealer) && !isBlackjack(player)) return 'lost';
  if (d > 21 || p > d) return 'won';
  return p === d ? 'push' : 'lost';
}

/** Gold given back for a finished hand (stake included). */
export function blackjackPayout(status: BlackjackStatus, stake: number): number {
  switch (status) {
    case 'blackjack':
      return Math.round(stake * BLACKJACK.blackjackPayout);
    case 'won':
      return stake * BLACKJACK.winPayout;
    case 'push':
      return stake * BLACKJACK.pushPayout;
    default:
      return 0;
  }
}

/**
 * Deals a new hand: player, dealer, player, dealer. A blackjack on either side ends the hand
 * at once (the dealer checks his hole card).
 */
export function dealBlackjack(stake: number, freeStake: number, draw: () => Card): BlackjackHand {
  const player = [draw()];
  const dealer = [draw()];
  player.push(draw());
  dealer.push(draw());
  const hand: BlackjackHand = {
    stake,
    freeStake,
    player,
    dealer,
    doubled: false,
    status: 'playing',
    payout: 0,
  };
  if (isBlackjack(player) || isBlackjack(dealer)) settle(hand);
  return hand;
}

function settle(hand: BlackjackHand): void {
  hand.status = compareHands(hand.player, hand.dealer);
  hand.payout = blackjackPayout(hand.status, hand.stake);
}

/** « Tirer »: one more card. A bust loses; 21 stands automatically. */
export function hitBlackjack(hand: BlackjackHand, draw: () => Card): void {
  if (hand.status !== 'playing') return;
  hand.player.push(draw());
  const total = handValue(hand.player).total;
  if (total > 21) settle(hand);
  else if (total === 21) standBlackjack(hand, draw);
}

/** « Rester »: the dealer plays, then the hand is settled. */
export function standBlackjack(hand: BlackjackHand, draw: () => Card): void {
  if (hand.status !== 'playing') return;
  dealerPlays(hand.dealer, draw);
  settle(hand);
}

/** « Doubler » (first two cards only): stake x2, exactly one more card, then stand. */
export function doubleBlackjack(hand: BlackjackHand, draw: () => Card): void {
  if (hand.status !== 'playing' || hand.player.length !== 2) return;
  hand.stake *= 2;
  hand.doubled = true;
  hand.player.push(draw());
  if (handValue(hand.player).total > 21) settle(hand);
  else standBlackjack(hand, draw);
}

// --- casino state ----------------------------------------------------------------------

/** Totals per game: games played, gold wagered (free chip included), gold given back. */
export interface CasinoGameStats {
  games: number;
  wagered: number;
  won: number;
}

export interface CasinoStats {
  games: Record<CasinoGame, CasinoGameStats>;
  /** Casino chips earned, the ones really wagered, and the gold they staked. */
  freeChips: { given: number; used: number; gold: number };
}

export function newCasinoStats(): CasinoStats {
  const game = (): CasinoGameStats => ({ games: 0, wagered: 0, won: 0 });
  return {
    games: { slots: game(), roulette: game(), blackjack: game() },
    freeChips: { given: 0, used: 0, gold: 0 },
  };
}

/** What the casino remembers between two actions (saved with the run). */
export interface CasinoState {
  /** Casino chips owned (each one a free stake of CASINO.chipValue gold). */
  chips: number;
  /** Hand being played (null when none or settled and cleared). */
  hand: BlackjackHand | null;
  /** Last roulette pockets, newest first. */
  rouletteHistory: number[];
}

/** Net gold the player won (positive) or lost at the casino; free chips cost nothing. */
export function casinoNet(stats: CasinoStats, game?: CasinoGame): number {
  const games = game ? [stats.games[game]] : Object.values(stats.games);
  const net = games.reduce((s, g) => s + g.won - g.wagered, 0);
  // Free chips are never wagered at the slot machine.
  return game === 'slots' ? net : net + stats.freeChips.gold;
}

export function newCasinoState(): CasinoState {
  return { chips: 0, hand: null, rouletteHistory: [] };
}

/** The casino opens during the preparation of this wave (4, 8, 12...). */
export function isCasinoWave(wave: number): boolean {
  return wave > 0 && wave % CASINO.openEvery === 0;
}

/** Next wave (from `wave` on) whose preparation opens the casino. */
export function nextCasinoWave(wave: number): number {
  return Math.ceil(Math.max(1, wave) / CASINO.openEvery) * CASINO.openEvery;
}
