import { describe, expect, it } from 'vitest';
import { drawCards } from '../src/core/cards';
import { createStartMap } from '../src/core/map/expansion';
import { isBlocked } from '../src/core/map/grid';
import {
  drawOffer,
  drawOffers,
  placementsForType,
  rerollCost,
  straightStreak,
} from '../src/core/map/tileDeck';
import { OPPOSITE, orientTemplate } from '../src/core/map/tile';
import { TEMPLATES_BY_TYPE } from '../src/core/map/tileTemplates';
import { RandomStream } from '../src/core/rng';
import { Run } from '../src/core/runState';
import { buildSpawnSchedule } from '../src/core/waves';
import { CARD_RULES, CARDS } from '../src/data/cards';
import { ECONOMY } from '../src/data/economy';
import { MINE, PROMONTORY_HEIGHT, RARITIES, TILE_DECK } from '../src/data/tiles';
import type { WaveDef } from '../src/data/waves';
import { nextWave, playGreedy, runWave } from './support/greedyAi';

const DT = 1 / 60;

/** Plays waves (no towers) until a tile choice is pending. */
function reachTileChoice(seed: number): Run {
  const easy: WaveDef[] = Array.from({ length: 20 }, () => ({
    groups: [{ enemy: 'goblin', count: 1, interval: 1 }],
  }));
  const run = new Run(seed, { waves: easy });
  run.castleHp = 1000;
  while (!run.tileChoice) {
    nextWaveKeepingTiles(run);
    runWave(run);
  }
  return run;
}

/** Starts a wave, resolving cards but never tiles (used to reach a tile choice). */
function nextWaveKeepingTiles(run: Run): void {
  if (run.cardChoice) run.takeCard(0);
  run.startWave();
}

describe('tile deck', () => {
  it('offers 3 placeable tiles after every 2 waves, and blocks the next wave until chosen', () => {
    const run = reachTileChoice(1);
    expect(run.wave).toBe(TILE_DECK.expandEvery);
    expect(run.tileChoice?.offers).toHaveLength(TILE_DECK.offers);
    for (let i = 0; i < 3; i++) expect(run.offerPlacements(i).length).toBeGreaterThan(0);
    expect(run.startWave()).toBe(false);
    const tiles = run.map.tileList.length;
    expect(run.placeOffer(0, 0, 0)).toBeNull();
    expect(run.map.tileList.length).toBe(tiles + 1);
    expect(run.tileChoice).toBeNull();
    expect(run.startWave()).toBe(true);
  });

  it('rarities follow 60 / 28 / 10 / 2 % and ~8 % of tiles are Mystery', () => {
    const map = createStartMap(new RandomStream(3));
    const rng = new RandomStream(99);
    const counts = { common: 0, uncommon: 0, rare: 0, legendary: 0 };
    let mystery = 0;
    const n = 20_000;
    for (let i = 0; i < n; i++) {
      const offer = drawOffer(map, rng)!;
      if (offer.mystery) mystery++;
      else counts[offer.rarity]++;
    }
    const visible = n - mystery;
    for (const r of ['common', 'uncommon', 'rare', 'legendary'] as const) {
      expect(Math.abs(counts[r] / visible - RARITIES[r].weight / 100), r).toBeLessThan(0.015);
    }
    expect(Math.abs(mystery / n - TILE_DECK.mysteryChance)).toBeLessThan(0.01);
  });

  it('feature counts match the rarity; legendary is a serpent with altar and gold vein', () => {
    const map = createStartMap(new RandomStream(3));
    const rng = new RandomStream(7);
    for (let i = 0; i < 3000; i++) {
      const o = drawOffer(map, rng)!;
      if (o.rarity === 'common') expect(o.features).toHaveLength(0);
      if (o.rarity === 'uncommon') expect(o.features).toHaveLength(1);
      if (o.rarity === 'rare')
        expect(o.type === 'crossroads' || o.features.length === 2).toBe(true);
      if (o.rarity === 'legendary' && o.type === 'serpent') {
        expect([...o.features].sort()).toEqual(['forgeAltar', 'goldVein']);
      }
      expect(new Set(o.features).size).toBe(o.features.length);
    }
  });

  it('reroll costs 30, then 60, then 120, and replaces the offers', () => {
    expect([0, 1, 2].map(rerollCost)).toEqual([30, 60, 120]);
    const run = reachTileChoice(2);
    run.gold = 1000;
    expect(run.rerollTiles()).toBeNull();
    expect(run.rerollTiles()).toBeNull();
    expect(run.gold).toBe(1000 - 30 - 60);
    expect(run.rerollPrice).toBe(120);
    run.gold = 100;
    expect(run.rerollTiles()).toBe('gold');
  });

  it('features land on terrain cells; promontory is a tall buildable cell', () => {
    const map = createStartMap(new RandomStream(5));
    const exit = map.openExits()[0]!;
    const layout = orientTemplate(TEMPLATES_BY_TYPE.straight[0]!, 'S');
    map.placeOnExit(exit, layout, {
      rarity: 'legendary',
      features: ['goldVein', 'promontory', 'ruins'],
      cursed: false,
      mystery: false,
    });
    const cells = map.cellList.filter((c) => c.feature);
    expect(cells.map((c) => c.feature).sort()).toEqual(['goldVein', 'promontory', 'ruins']);
    const prom = cells.find((c) => c.feature === 'promontory')!;
    expect(prom.h).toBe(PROMONTORY_HEIGHT);
    expect(isBlocked(prom)).toBe(false);
    expect(isBlocked(cells.find((c) => c.feature === 'goldVein')!)).toBe(true);
  });

  it('a tower on a promontory gets +40 % range', () => {
    const run = new Run(5, { expansion: 'none' });
    const exit = run.map.openExits()[0]!;
    run.map.placeOnExit(exit, orientTemplate(TEMPLATES_BY_TYPE.straight[0]!, 'S'), {
      rarity: 'uncommon',
      features: ['promontory'],
      cursed: false,
      mystery: false,
    });
    const prom = run.map.cellList.find((c) => c.feature === 'promontory')!;
    const tower = run.placeTower('crossbow', prom.x, prom.z);
    if (typeof tower === 'string') throw new Error(tower);
    expect(run.statsOf(tower).range).toBeCloseTo(3.5 * 1.4);
  });

  it('a mine on a gold vein pays every wave', () => {
    const run = new Run(5, { expansion: 'none', waves: [{ groups: [] }, { groups: [] }] });
    run.map.placeOnExit(
      run.map.openExits()[0]!,
      orientTemplate(TEMPLATES_BY_TYPE.straight[0]!, 'S'),
      { rarity: 'uncommon', features: ['goldVein'], cursed: false, mystery: false },
    );
    const vein = run.map.cellList.find((c) => c.feature === 'goldVein')!;
    run.gold = MINE.cost;
    expect(run.buildMine(vein.x, vein.z)).toBeNull();
    expect(run.buildMine(vein.x, vein.z)).toBe('built');
    expect(run.gold).toBe(0);
    run.startWave();
    runWave(run);
    expect(run.gold).toBe(ECONOMY.waveBonusBase + ECONOMY.waveBonusPerWave + MINE.goldPerWave);
  });
});

describe('cursed tiles', () => {
  it('a portal on a cursed branch sends +50 % enemies', () => {
    const wave: WaveDef = { groups: [{ enemy: 'goblin', count: 8, interval: 1 }] };
    const plain = buildSpawnSchedule(wave, 2);
    const cursed = buildSpawnSchedule(wave, 2, [false, true], 1.5);
    const count = (s: typeof plain, portal: number) =>
      s.filter((e) => e.spawnIndex === portal).length;
    expect(count(cursed, 0)).toBe(count(plain, 0));
    expect(count(cursed, 1)).toBe(count(plain, 1) * 1.5);
  });

  it('enemies from a cursed branch give double gold', () => {
    const waves: WaveDef[] = [{ groups: [{ enemy: 'goblin', count: 1, interval: 1 }] }];
    const run = new Run(3, { waves, expansion: 'none' });
    run.map.placeOnExit(
      run.map.openExits()[0]!,
      orientTemplate(TEMPLATES_BY_TYPE.straight[0]!, 'S'),
      { rarity: 'common', features: [], cursed: true, mystery: false },
    );
    expect(run.cursedPortals()).toEqual([true]);
    let gold = 0;
    run.events.on('enemyKilled', (e) => (gold = e.gold));
    run.startWave();
    for (let i = 0; i < 60 && run.enemies.length === 0; i++) run.tick(DT);
    run.debugKillAll();
    expect(gold).toBe(3 * 2);
  });
});

describe('cards', () => {
  it('draws distinct cards, never a boost or synergy for a locked tower', () => {
    for (let seed = 1; seed <= 200; seed++) {
      const owned = new Set(['crossbow', 'cannon', 'ice'] as const);
      const cards = drawCards(owned, new RandomStream(seed));
      expect(cards).toHaveLength(3);
      expect(new Set(cards).size).toBe(3);
      for (const c of cards) {
        for (const t of CARDS[c].needs ?? []) expect(owned.has(t as 'crossbow')).toBe(true);
      }
    }
  });

  it('no card unlocks a tower anymore (towers are bought)', () => {
    for (const def of Object.values(CARDS)) expect('unlocks' in def).toBe(false);
  });

  it('card reroll: the first one is free, then the price doubles', () => {
    const run = new Run(4, { expansion: 'none' });
    run.castleHp = 1000;
    while (!run.cardChoice) {
      run.startWave();
      runWave(run);
    }
    run.gold = 1000;
    expect(run.cardRerollPrice).toBe(0);
    expect(run.rerollCards()).toBeNull();
    expect(run.gold).toBe(1000);
    expect(run.cardRerollPrice).toBe(CARD_RULES.rerollBaseCost);
    expect(run.rerollCards()).toBeNull();
    expect(run.gold).toBe(1000 - CARD_RULES.rerollBaseCost);
    expect(run.cardRerollPrice).toBe(CARD_RULES.rerollBaseCost * CARD_RULES.rerollCostMultiplier);
    run.gold = 0;
    expect(run.rerollCards()).toBe('gold');
    expect(run.cardChoice).toHaveLength(CARD_RULES.offers);
    run.takeCard(0);
    expect(run.rerollCards()).toBe('noChoice');
  });

  it('cards are offered every 4 waves and their effects apply', () => {
    const run = new Run(4, { expansion: 'none' });
    run.castleHp = 1000;
    while (!run.cardChoice) {
      run.startWave();
      runWave(run);
    }
    expect(run.wave).toBe(4);
    const goldIndex = run.cardChoice.indexOf('gold');
    const index = Math.max(0, goldIndex);
    const gold = run.gold;
    run.takeCard(index);
    if (goldIndex >= 0) expect(run.gold).toBe(gold + 150);
    expect(run.stats.cards).toHaveLength(1);
    expect(run.cardChoice).toBeNull();
  });
});

describe('roguelite loop', () => {
  it('a full 20-wave run places one chosen tile every few waves', () => {
    const run = new Run(11);
    playGreedy(run);
    expect(run.isOver).toBe(true);
    // One tile after every expandEvery waves, none after the final victory.
    const every = TILE_DECK.expandEvery;
    if (run.phase === 'victory') expect(run.stats.tilesPlaced).toBe(Math.floor(19 / every));
    expect(run.stats.tilesPlaced).toBeGreaterThanOrEqual(Math.floor(run.wave / every) - 1);
  });

  it('same seed + different choices => different maps; same choices => same map', () => {
    const play = (placement: number, layout: number) => {
      const run = reachTileChoice(21);
      run.placeOffer(0, placement, layout);
      return run.map.tileList
        .map(
          (t) => `${t.tx},${t.tz},${t.layout.templateId},${t.layout.rotation},${t.layout.mirrored}`,
        )
        .join('|');
    };
    expect(play(0, 0)).toBe(play(0, 0));
    // Every other placement/orientation of the same tile gives another map.
    const run = reachTileChoice(21);
    const options = run.offerPlacements(0).flatMap((p, pi) => p.layouts.map((_, li) => [pi, li]));
    expect(options.length).toBeGreaterThan(1);
    for (const [pi, li] of options.slice(1)) expect(play(pi!, li!)).not.toBe(play(0, 0));
  });

  it('a mystery tile reveals its real type once placed', () => {
    for (let seed = 1; seed <= 300; seed++) {
      const run = reachTileChoice(seed);
      const i = run.tileChoice!.offers.findIndex((o) => o.mystery);
      if (i < 0) continue;
      const offer = run.tileChoice!.offers[i]!;
      let placed: string | undefined;
      run.events.on('tilePlaced', (e) => (placed = e.type));
      expect(run.placeOffer(i, 0)).toBeNull();
      expect(placed).toBe(offer.type);
      expect(placementsForType(run.map, offer.type)).toBeDefined();
      return;
    }
    throw new Error('No mystery tile in 300 seeds');
  });

  it('greedy helper always resolves choices', () => {
    const run = reachTileChoice(8);
    expect(nextWave(run)).toBe(true);
  });
});

describe('fewer long straight lines', () => {
  it('every set of offers contains a visible Turn when one fits', () => {
    for (let seed = 1; seed <= 300; seed++) {
      const rng = new RandomStream(seed);
      const map = createStartMap(rng);
      const offers = drawOffers(map, rng);
      expect(
        offers.some((o) => o.type === 'turn' && !o.mystery),
        `seed ${seed}`,
      ).toBe(true);
    }
  });

  it('after 2 straight-through tiles in a row, no Straight tile is offered', () => {
    for (let seed = 1; seed <= 100; seed++) {
      const rng = new RandomStream(seed);
      const map = createStartMap(rng); // castle + 1 straight = streak 1
      const exit = map.openExits()[0]!;
      map.placeOnExit(exit, orientTemplate(TEMPLATES_BY_TYPE.straight[0]!, OPPOSITE[exit.dir]));
      expect(straightStreak(map)).toBeGreaterThanOrEqual(2);
      for (const o of drawOffers(map, rng)) expect(o.type).not.toBe('straight');
    }
  });

  it('a turn breaks the streak', () => {
    const rng = new RandomStream(1);
    const map = createStartMap(rng);
    const exit = map.openExits()[0]!;
    map.placeOnExit(exit, orientTemplate(TEMPLATES_BY_TYPE.turn[0]!, OPPOSITE[exit.dir]));
    expect(straightStreak(map)).toBe(0);
  });
});
