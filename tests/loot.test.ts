import { describe, expect, it } from 'vitest';
import { availableCards } from '../src/core/cards';
import { drawLootKind, openChestLoot, remainingRelics } from '../src/core/loot';
import { orientTemplate } from '../src/core/map/tile';
import { TEMPLATES_BY_TYPE } from '../src/core/map/tileTemplates';
import { drawOffers } from '../src/core/map/tileDeck';
import { createStartMap } from '../src/core/map/expansion';
import { RandomStream } from '../src/core/rng';
import { Run } from '../src/core/runState';
import { TILE_DECK } from '../src/data/tiles';
import { ECONOMY } from '../src/data/economy';
import { LOOT_ORDER, LOOT_RULES, LOOT_TABLE, TREASURER } from '../src/data/loot';
import { RELIC_RULES, RELICS, type RelicId } from '../src/data/relics';
import type { WaveDef } from '../src/data/waves';
import { bestCells, runWave } from './support/greedyAi';

const DT = 1 / 60;
const quietWaves = (n: number): WaveDef[] =>
  Array.from({ length: n }, () => ({ groups: [{ enemy: 'goblin', count: 1, interval: 1 }] }));

function run(seed = 1, waves = 30): Run {
  const r = new Run(seed, { waves: quietWaves(waves), expansion: 'none', cards: false });
  r.gold = 100_000;
  r.castleHp = 1_000;
  return r;
}

/** Plays waves, counting how many had the Treasurer. */
function countTreasurers(r: Run, waves: number): number {
  let seen = 0;
  for (let i = 0; i < waves && !r.isOver; i++) {
    r.startWave();
    let had = false;
    for (let k = 0; k < 60 * 120 && r.phase === 'wave'; k++) {
      r.tick(DT);
      if (r.enemies.some((e) => e.type === 'treasurer')) had = true;
    }
    if (had) seen++;
  }
  return seen;
}

describe('Goblin Treasurer', () => {
  it('appears in about 8 % of the waves from wave 2 (x2 with the Clover)', () => {
    let plain = 0;
    let clover = 0;
    let waves = 0;
    for (let seed = 1; seed <= 25; seed++) {
      const a = run(seed, 40);
      plain += countTreasurers(a, 40);
      const b = run(seed, 40);
      b.gainRelic('clover');
      clover += countTreasurers(b, 40);
      waves += 39; // wave 1 never has it
    }
    expect(Math.abs(plain / waves - TREASURER.chance)).toBeLessThan(0.025);
    expect(Math.abs(clover / waves - TREASURER.chance * 2)).toBeLessThan(0.035);
  });

  it('never appears in wave 1, and can be forced (debug)', () => {
    const r = run();
    r.debugForceTreasurer = true;
    r.startWave();
    for (let k = 0; k < 600; k++) r.tick(DT);
    expect(r.stats.treasurers.spawned).toBe(0);
    runWave(r);
    r.startWave();
    runWave(r);
    expect(r.stats.treasurers.spawned).toBe(1);
  });

  it('escapes without hurting the castle and without counting as a leak', () => {
    const r = run();
    r.startWave();
    runWave(r);
    const hp = r.castleHp;
    r.debugForceTreasurer = true;
    let escaped = 0;
    r.events.on('treasurerEscaped', () => escaped++);
    r.startWave();
    runWave(r);
    expect(escaped).toBe(1);
    // The goblin of the wave leaks (no towers): 1 damage, 1 leak; the Treasurer adds none.
    expect(r.castleHp).toBe(hp - 1);
    expect(r.stats.leaked).toBe(2);
  });

  it('drops a chest where it dies; opening it gives the reward', () => {
    const r = run();
    r.startWave();
    runWave(r);
    r.debugSpawnTreasurer();
    r.startWave();
    for (let k = 0; k < 600 && !r.enemies.some((e) => e.type === 'treasurer'); k++) r.tick(DT);
    r.debugKillAll();
    expect(r.chests).toHaveLength(1);
    const chest = r.chests[0]!;
    expect(r.chestAt(chest.x, chest.z)).toBe(chest);
    r.debugLootKind = 'gold';
    const gold = r.gold;
    const reward = r.openChest(chest.id);
    if (typeof reward === 'string') throw new Error(reward);
    expect(reward.gold).toBe(LOOT_RULES.goldBase + LOOT_RULES.goldPerWave * r.wave);
    expect(r.gold).toBe(gold + reward.gold);
    expect(r.chests).toHaveLength(0);
    expect(r.openChest(chest.id)).toBe('noChest');
  });
});

describe('loot table', () => {
  it('10,000 chests follow 45 / 25 / 12 / 15 / 3 %', () => {
    const rng = new RandomStream(5);
    const counts = Object.fromEntries(LOOT_ORDER.map((k) => [k, 0])) as Record<string, number>;
    for (let i = 0; i < 10_000; i++) counts[drawLootKind(rng)]!++;
    for (const k of LOOT_ORDER) {
      expect(Math.abs(counts[k]! / 10_000 - LOOT_TABLE[k].weight / 100), k).toBeLessThan(0.012);
    }
  });

  it('every reward gives what the table says', () => {
    const rng = new RandomStream(1);
    expect(openChestLoot(5, [], rng, 'tokens')).toMatchObject({ tokens: 2 });
    expect(openChestLoot(5, [], rng, 'stone')).toMatchObject({ stones: 1 });
    const relic = openChestLoot(5, [], rng, 'relic');
    expect(relic.relic).not.toBeNull();
    const jackpot = openChestLoot(5, [], rng, 'jackpot');
    expect(jackpot.gold).toBe((100 + 20 * 5) * LOOT_RULES.jackpotGoldMult);
    expect(jackpot.relic).not.toBeNull();
  });

  it('a relic reward becomes gold once every relic is owned', () => {
    const owned = (Object.keys(RELICS) as RelicId[]).filter((id) => RELICS[id].available);
    const r = openChestLoot(3, owned, new RandomStream(1), 'relic');
    expect(r.relic).toBeNull();
    expect(r.gold).toBeGreaterThan(0);
  });

  it('ruins chests open once', () => {
    const r = run();
    r.map.placeOnExit(r.map.openExits()[0]!, orientTemplate(TEMPLATES_BY_TYPE.straight[0]!, 'S'), {
      rarity: 'uncommon',
      features: ['ruins'],
      cursed: false,
      mystery: false,
    });
    const ruins = r.map.cellList.find((c) => c.feature === 'ruins')!;
    expect(r.canOpenRuins(ruins.x, ruins.z)).toBe(true);
    expect(typeof r.openRuins(ruins.x, ruins.z)).toBe('object');
    expect(r.openRuins(ruins.x, ruins.z)).toBe('opened');
    expect(r.canOpenRuins(ruins.x, ruins.z)).toBe(false);
  });
});

describe('relics', () => {
  it('no duplicates; every relic can be won', () => {
    expect(remainingRelics([])).toContain('shamanEye');
    const r = run();
    r.gainRelic('clover');
    r.gainRelic('clover');
    expect(r.relics).toEqual(['clover']);
  });

  it('Fer à cheval: +1 forge luck', () => {
    const r = run();
    const spot = bestCells(r).find((c) => r.checkPlacement('crossbow', c.x, c.z) === null)!;
    const t = r.placeTower('crossbow', spot.x, spot.z);
    if (typeof t === 'string') throw new Error(t);
    const before = r.forgeOdds(t)[4]!;
    r.gainRelic('horseshoe');
    expect(r.forgeLuck(t).total).toBe(RELIC_RULES.horseshoeLuck);
    expect(r.forgeOdds(t)[4]!).toBeGreaterThan(before);
  });

  it('Enclume naine: forge rolls are never Common', () => {
    const r = run();
    const spot = bestCells(r).find((c) => r.checkPlacement('crossbow', c.x, c.z) === null)!;
    const t = r.placeTower('crossbow', spot.x, spot.z);
    if (typeof t === 'string') throw new Error(t);
    r.gainRelic('dwarfAnvil');
    expect(r.forgeOdds(t)[0]).toBe(0);
    r.debugAddForgeItems(50);
    for (let i = 0; i < 50; i++) {
      const roll = r.rollForge(t.id, 'damage', 'token');
      if (typeof roll === 'string') throw new Error(roll);
      expect(roll.tier).toBeGreaterThanOrEqual(1);
      r.resolveForgeRoll();
    }
  });

  it('Dé pipé: +0.25 to every bet odd (even the ones on screen)', () => {
    const r = run();
    for (let i = 0; i < 2; i++) {
      r.startWave();
      runWave(r);
    }
    const before = r.betOffers!.map((b) => b.odds);
    r.gainRelic('loadedDie');
    expect(r.betOffers!.map((b) => b.odds)).toEqual(before.map((o) => o + 0.25));
  });

  it('Double mise: 2 bets per wave', () => {
    const r = run();
    for (let i = 0; i < 2; i++) {
      r.startWave();
      runWave(r);
    }
    r.gainRelic('doubleBet');
    expect(r.placeBet(0, 0.25)).toBeNull();
    expect(r.placeBet(0, 0.25)).toBeNull();
    expect(r.activeBets).toHaveLength(2);
  });

  it('Bourse percée: the first lost bet of the wave refunds half the stake', () => {
    const r = run();
    for (let i = 0; i < 2; i++) {
      r.startWave();
      runWave(r);
    }
    r.gainRelic('leakyPurse');
    r.gainRelic('doubleBet');
    r.gold = 1000;
    r.placeBet(0, 0.5); // 500
    r.placeBet(0, 0.5); // 250
    r.debugBetOutcome = 'lost';
    r.startWave();
    runWave(r);
    const [a, b] = r.betHistory;
    expect(a!.payout).toBe(250);
    expect(b!.payout).toBe(0);
  });

  it('Boussole: first reroll free and rarer tiles', () => {
    const r = new Run(1, { waves: quietWaves(6), cards: false });
    r.castleHp = 1000;
    for (let i = 0; i < TILE_DECK.expandEvery; i++) {
      if (r.tileChoice) r.placeOffer(0, 0, 0);
      r.startWave();
      runWave(r);
    }
    expect(r.tileChoice).not.toBeNull();
    r.gainRelic('compass');
    expect(r.rerollPrice).toBe(0);
    const gold = r.gold;
    r.rerollTiles();
    expect(r.gold).toBe(gold);
    expect(r.rerollPrice).toBeGreaterThan(0);
    // Statistically rarer offers.
    const count = (boost: number) => {
      const rng = new RandomStream(3);
      const map = createStartMap(new RandomStream(3));
      let rare = 0;
      for (let i = 0; i < 2000; i++) {
        for (const o of drawOffers(map, rng, boost))
          if (o.rarity === 'rare' || o.rarity === 'legendary') rare++;
      }
      return rare;
    };
    expect(count(RELIC_RULES.compassRarityBoost)).toBeGreaterThan(count(1) * 1.3);
  });

  it('the relic card is only offered while relics are left; the bounty bet is now on', () => {
    const owned = new Set(['crossbow'] as const);
    expect(availableCards(owned, true)).toContain('relic');
    expect(availableCards(owned, false)).not.toContain('relic');
    const r = run();
    for (let i = 0; i < 2; i++) {
      r.startWave();
      runWave(r);
    }
    // 'bounty' is in the pool now (refunded if the Treasurer never comes).
    let found = false;
    for (let seed = 1; seed <= 30 && !found; seed++) {
      const x = run(seed);
      for (let i = 0; i < 2; i++) {
        x.startWave();
        runWave(x);
      }
      found = x.betOffers!.some((b) => b.id === 'bounty');
    }
    expect(found).toBe(true);
    expect(ECONOMY.startingGold).toBeGreaterThan(0);
  });
});
