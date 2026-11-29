import { describe, expect, it } from 'vitest';
import {
  blackjackPayout,
  compareHands,
  dealBlackjack,
  doubleBlackjack,
  drawCard,
  handValue,
  hitBlackjack,
  resolveRoulette,
  rouletteBetWins,
  rouletteColor,
  rouletteExpectedReturn,
  roulettePayout,
  standBlackjack,
  type Card,
  type RouletteBet,
} from '../src/core/casino';
import { RandomStream } from '../src/core/rng';
import { Run } from '../src/core/runState';
import { CASINO, ROULETTE, type RouletteBetKind } from '../src/data/casino';
import type { WaveDef } from '../src/data/waves';
import { resolveChoices, runWave, spendGold } from '../src/sim/ai';

const card = (rank: number): Card => ({ rank, suit: 0 });

/** A scripted shoe: cards come out in this order. */
function shoe(...ranks: number[]): () => Card {
  const cards = ranks.map(card);
  return () => {
    const c = cards.shift();
    if (!c) throw new Error('shoe empty');
    return c;
  };
}

const quietWaves = (n: number): WaveDef[] =>
  Array.from({ length: n }, () => ({ groups: [{ enemy: 'goblin', count: 2, interval: 1 }] }));

function testRun(): Run {
  const r = new Run(1, { waves: quietWaves(10), expansion: 'none', cards: false });
  r.gold = 1_000;
  r.castleHp = 1_000;
  r.debugCasinoOpen = true;
  return r;
}

/** Plays waves until the next one is `wave` (a real run: tiles, cards and saves work). */
function playUntil(run: Run, wave: number): void {
  while (run.wave + 1 < wave && !run.isOver) {
    resolveChoices(run);
    spendGold(run);
    resolveChoices(run);
    if (!run.startWave()) throw new Error('cannot start');
    runWave(run);
  }
  resolveChoices(run);
}

describe('roulette', () => {
  it('colours of a European wheel: 18 red, 18 black, the 0 green', () => {
    const colors = Array.from({ length: 37 }, (_, n) => rouletteColor(n));
    expect(colors.filter((c) => c === 'red')).toHaveLength(18);
    expect(colors.filter((c) => c === 'black')).toHaveLength(18);
    expect(rouletteColor(0)).toBe('green');
    expect(ROULETTE.wheelOrder).toHaveLength(37);
    expect(new Set(ROULETTE.wheelOrder).size).toBe(37);
  });

  it('pays x2 on even-money bets, x3 on a dozen, x36 on a single number (stake included)', () => {
    expect(roulettePayout({ kind: 'red', stake: 10 }, 1)).toBe(20);
    expect(roulettePayout({ kind: 'black', stake: 10 }, 1)).toBe(0);
    expect(roulettePayout({ kind: 'even', stake: 10 }, 2)).toBe(20);
    expect(roulettePayout({ kind: 'odd', stake: 10 }, 2)).toBe(0);
    expect(roulettePayout({ kind: 'low', stake: 10 }, 18)).toBe(20);
    expect(roulettePayout({ kind: 'high', stake: 10 }, 19)).toBe(20);
    expect(roulettePayout({ kind: 'dozen', value: 2, stake: 10 }, 24)).toBe(30);
    expect(roulettePayout({ kind: 'dozen', value: 2, stake: 10 }, 25)).toBe(0);
    expect(roulettePayout({ kind: 'straight', value: 17, stake: 10 }, 17)).toBe(360);
    expect(roulettePayout({ kind: 'straight', value: 0, stake: 10 }, 0)).toBe(360);
  });

  it('the 0 loses every outside bet', () => {
    for (const kind of ['red', 'black', 'even', 'odd', 'low', 'high'] as RouletteBetKind[]) {
      expect(rouletteBetWins({ kind }, 0)).toBe(false);
    }
    for (const value of [1, 2, 3]) expect(rouletteBetWins({ kind: 'dozen', value }, 0)).toBe(false);
  });

  it('house edge: every bet returns 36/37 of its stake on average', () => {
    for (const kind of ['red', 'black', 'even', 'odd', 'low', 'high'] as RouletteBetKind[]) {
      expect(rouletteExpectedReturn(kind)).toBeCloseTo(36 / 37, 10);
    }
    for (const value of [1, 2, 3])
      expect(rouletteExpectedReturn('dozen', value)).toBeCloseTo(36 / 37, 10);
    for (const value of [0, 7, 36]) {
      expect(rouletteExpectedReturn('straight', value)).toBeCloseTo(36 / 37, 10);
    }
  });

  it('one spin resolves all its bets', () => {
    const bets: RouletteBet[] = [
      { kind: 'red', stake: 10 },
      { kind: 'odd', stake: 25 },
      { kind: 'straight', value: 3, stake: 10 },
    ];
    const spin = resolveRoulette(bets, 3);
    expect(spin.wagered).toBe(45);
    expect(spin.payout).toBe(20 + 50 + 360);
    expect(spin.bets.every((b) => b.won)).toBe(true);
  });
});

describe('blackjack rules', () => {
  it('counts aces as 11 when it does not bust', () => {
    expect(handValue([card(1), card(6)])).toEqual({ total: 17, soft: true });
    expect(handValue([card(1), card(6), card(10)])).toEqual({ total: 17, soft: false });
    expect(handValue([card(1), card(1), card(9)])).toEqual({ total: 21, soft: true });
    expect(handValue([card(13), card(12)]).total).toBe(20);
  });

  it('a natural blackjack pays x2.5 at once; against a dealer blackjack it is a push', () => {
    // player A, dealer 9, player K, dealer 7
    const bj = dealBlackjack(20, 0, shoe(1, 9, 13, 7));
    expect(bj.status).toBe('blackjack');
    expect(bj.payout).toBe(50);
    const both = dealBlackjack(20, 0, shoe(1, 1, 13, 12));
    expect(both.status).toBe('push');
    expect(both.payout).toBe(20);
    const dealer = dealBlackjack(20, 0, shoe(10, 1, 9, 13));
    expect(dealer.status).toBe('lost');
    expect(dealer.payout).toBe(0);
  });

  it('the dealer draws to 16 and stands on every 17, soft ones included', () => {
    // player 10+9 = 19; dealer 10 + 6 = 16, draws a 2 -> 18: player wins x2.
    const h2 = dealBlackjack(10, 0, shoe(10, 10, 9, 6));
    standBlackjack(h2, shoe(2));
    expect(handValue(h2.dealer).total).toBe(18);
    expect(h2.status).toBe('won');
    expect(h2.payout).toBe(20);
    // Soft 17 (A + 6): the dealer stands.
    const soft = dealBlackjack(10, 0, shoe(10, 1, 7, 6));
    standBlackjack(soft, shoe(5));
    expect(soft.dealer).toHaveLength(2);
    expect(soft.status).toBe('push');
    expect(soft.payout).toBe(10);
  });

  it('a bust loses, 21 stands by itself', () => {
    const bust = dealBlackjack(10, 0, shoe(10, 10, 6, 7));
    hitBlackjack(bust, shoe(9));
    expect(bust.status).toBe('lost');
    expect(bust.dealer).toHaveLength(2);
    const twentyOne = dealBlackjack(10, 0, shoe(5, 10, 6, 7));
    hitBlackjack(twentyOne, shoe(10, 10));
    expect(handValue(twentyOne.player).total).toBe(21);
    expect(twentyOne.status).toBe('won');
  });

  it('« Doubler » doubles the stake and draws exactly one card', () => {
    const hand = dealBlackjack(10, 0, shoe(5, 10, 6, 7));
    doubleBlackjack(hand, shoe(10, 10));
    expect(hand.player).toHaveLength(3);
    expect(hand.stake).toBe(20);
    expect(hand.status).toBe('won');
    expect(hand.payout).toBe(40);
  });

  it('payouts and comparisons', () => {
    expect(blackjackPayout('blackjack', 10)).toBe(25);
    expect(blackjackPayout('won', 10)).toBe(20);
    expect(blackjackPayout('push', 10)).toBe(10);
    expect(blackjackPayout('lost', 10)).toBe(0);
    expect(compareHands([card(10), card(8)], [card(10), card(9)])).toBe('lost');
    expect(compareHands([card(10), card(8)], [card(10), card(6), card(9)])).toBe('won');
  });

  it('an infinite deck: every rank is equally likely', () => {
    const rng = new RandomStream(4);
    const counts = new Array<number>(14).fill(0);
    const n = 26_000;
    for (let i = 0; i < n; i++) counts[drawCard(rng).rank]!++;
    for (let r = 1; r <= 13; r++) expect(Math.abs(counts[r]! / n - 1 / 13)).toBeLessThan(0.01);
  });
});

describe('casino in a run', () => {
  it('only between two waves', () => {
    const run = testRun();
    expect(run.startWave()).toBe(true);
    expect(run.casinoRoulette([{ kind: 'red', stake: 10 }])).toBe('notNow');
    expect(run.blackjackDeal(10)).toBe('notNow');
    runWave(run);
    expect(run.phase).toBe('prep');
    expect(typeof run.casinoRoulette([{ kind: 'red', stake: 10 }])).toBe('object');
  });

  it('roulette: stakes are taken, winnings paid, statistics kept', () => {
    const run = testRun();
    run.debugRouletteNumber = 7; // red, odd
    const spin = run.casinoRoulette([
      { kind: 'red', stake: 25 },
      { kind: 'even', stake: 10 },
    ]);
    if (typeof spin === 'string') throw new Error(spin);
    expect(spin.number).toBe(7);
    expect(run.gold).toBe(1_000 - 35 + 50);
    expect(run.casino.rouletteHistory[0]).toBe(7);
    expect(run.stats.casino.games.roulette).toEqual({ games: 1, wagered: 35, won: 50 });
    expect(run.casinoRoulette([])).toBe('noBet');
    expect(run.casinoRoulette([{ kind: 'dozen', value: 4, stake: 10 }])).toBe('stake');
    expect(run.casinoRoulette([{ kind: 'red', stake: CASINO.rouletteTableLimit + 1 }])).toBe(
      'limit',
    );
    run.gold = 5;
    expect(run.casinoRoulette([{ kind: 'red', stake: 10 }])).toBe('gold');
  });

  it('blackjack through the run: gold, double price, errors', () => {
    const run = testRun();
    expect(run.blackjackHit()).toBe('noHand');
    expect(run.blackjackDeal(CASINO.blackjackMaxStake + 1)).toBe('stake');
    let hand = run.blackjackDeal(10);
    // Deal until a hand is really played (no natural blackjack).
    for (let i = 0; i < 20 && typeof hand !== 'string' && hand.status !== 'playing'; i++) {
      hand = run.blackjackDeal(10);
    }
    if (typeof hand === 'string') throw new Error(hand);
    expect(run.blackjackInProgress).toBe(true);
    expect(run.blackjackDeal(10)).toBe('handInProgress');
    const before = run.gold;
    expect(run.blackjackDoublePrice).toBe(10);
    run.blackjackDouble();
    expect(run.blackjackInProgress).toBe(false);
    expect(hand.player).toHaveLength(3);
    expect(run.gold).toBe(before - 10 + hand.payout);
  });

  it('the casino opens only before waves 4, 8, 12...', () => {
    const run = new Run(11, { towers: ['crossbow', 'wizard', 'cannon'] });
    run.gold = 1_000;
    expect(run.casinoOpen).toBe(false);
    expect(run.casinoRoulette([{ kind: 'red', stake: 10 }])).toBe('closed');
    expect(run.checkSpin()).toBe('closed');
    playUntil(run, CASINO.openEvery);
    expect(run.casinoOpen).toBe(true);
    expect(run.checkCasino()).toBeNull();
    spendGold(run);
    expect(run.startWave()).toBe(true);
    expect(run.casinoOpen).toBe(false);
  });

  it('chips: earned by the challenges, kept, wagered one by one for free', () => {
    const run = testRun();
    expect(run.casino.chips).toBe(0);
    let earned = 0;
    run.events.on('casinoChipsEarned', ({ amount }) => (earned += amount));
    // A wave without any leak gives a chip (none if an enemy got through).
    run.debugCasinoOpen = false;
    expect(run.startWave()).toBe(true);
    runWave(run);
    const perfect = run.waveTracker.leaks === 0 ? CASINO.chipRewards.perfectWave : 0;
    expect(run.casino.chips).toBe(perfect);
    expect(earned).toBe(perfect);
    run.debugCasinoOpen = true;
    run.debugAddChips(2);
    const chips = run.casino.chips;
    expect(run.casinoChipValue).toBe(CASINO.chipValue);
    // A wrong stake cannot use a chip.
    expect(run.casinoRoulette([{ kind: 'red', stake: CASINO.chipValue + 5, free: true }])).toBe(
      'freeChip',
    );
    const gold = run.gold;
    run.debugRouletteNumber = 1; // red
    const spin = run.casinoRoulette([{ kind: 'red', stake: CASINO.chipValue, free: true }]);
    if (typeof spin === 'string') throw new Error(spin);
    expect(run.gold).toBe(gold + 2 * CASINO.chipValue);
    expect(run.casino.chips).toBe(chips - 1);
    expect(run.stats.casino.freeChips.used).toBe(1);
    // Chips are kept through the waves.
    run.debugCasinoOpen = false;
    expect(run.startWave()).toBe(true);
    runWave(run);
    expect(run.casino.chips).toBeGreaterThanOrEqual(chips - 1);
  });

  it('a won challenge bet gives more chips than a plain bet', () => {
    const plain = testRun();
    plain.debugBetOutcome = 'won';
    plain.betOffers = [{ id: 'noLeak', odds: 1.6 }];
    plain.placeBet(0, 0.25);
    plain.startWave();
    runWave(plain);
    const challenge = testRun();
    challenge.debugBetOutcome = 'won';
    challenge.betOffers = [{ id: 'horde', odds: 1.9 }];
    challenge.placeBet(0, 0.25);
    challenge.startWave();
    runWave(challenge);
    const r = CASINO.chipRewards;
    const perfect = (run: Run) => (run.waveTracker.leaks === 0 ? r.perfectWave : 0);
    expect(plain.casino.chips).toBe(r.betWon + perfect(plain));
    expect(challenge.casino.chips).toBe(r.challengeWon + perfect(challenge));
  });

  it('a hand in progress when the wave starts stands automatically (the stake is not lost)', () => {
    const run = testRun();
    let hand = run.blackjackDeal(20);
    for (let i = 0; i < 20 && typeof hand !== 'string' && hand.status !== 'playing'; i++) {
      hand = run.blackjackDeal(20);
    }
    if (typeof hand === 'string') throw new Error(hand);
    const gold = run.gold;
    expect(run.startWave()).toBe(true);
    expect(hand.status).not.toBe('playing');
    expect(run.gold).toBe(gold + hand.payout);
  });

  it('the casino draws on the gamble stream only', () => {
    const a = new Run(21);
    const b = new Run(21);
    a.gold = b.gold = 1_000;
    a.debugCasinoOpen = true;
    a.casinoRoulette([{ kind: 'red', stake: 10 }]);
    a.blackjackDeal(10);
    for (const name of ['map', 'waves', 'combat', 'loot', 'mana'] as const) {
      expect(a.rng[name].getState()).toBe(b.rng[name].getState());
    }
    expect(a.rng.gamble.getState()).not.toBe(b.rng.gamble.getState());
  });

  it('save / resume keeps the chips, the hand in progress and the history', () => {
    const run = new Run(12, { towers: ['crossbow', 'wizard', 'cannon'] });
    playUntil(run, CASINO.openEvery);
    run.debugAddChips(3);
    run.gold += 500;
    run.casinoRoulette([{ kind: 'black', stake: 10 }]);
    let hand = run.blackjackDeal(25);
    for (let i = 0; i < 30 && typeof hand !== 'string' && hand.status !== 'playing'; i++) {
      hand = run.blackjackDeal(25);
    }
    expect(run.blackjackInProgress).toBe(true);
    const snap = run.toSnapshot();
    const resumed = Run.fromSnapshot(JSON.parse(JSON.stringify(snap)));
    expect(resumed.casino).toEqual(run.casino);
    expect(resumed.stats.casino).toEqual(run.stats.casino);
    expect(resumed.casino.chips).toBe(run.casino.chips);
    // Both go on identically.
    const x = run.blackjackStand();
    const y = resumed.blackjackStand();
    expect(y).toEqual(x);
    expect(resumed.gold).toBe(run.gold);
  });

  it('old saves without a casino still load', () => {
    const run = new Run(13);
    const snap = JSON.parse(JSON.stringify(run.toSnapshot())) as Record<string, unknown>;
    delete snap.casino;
    delete (snap.stats as Record<string, unknown>).casino;
    const resumed = Run.fromSnapshot(snap as never);
    expect(resumed.casino.chips).toBe(0);
    expect(resumed.stats.casino.games.roulette.games).toBe(0);
  });
});
