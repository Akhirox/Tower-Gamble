import { describe, expect, it } from 'vitest';
import {
  addRunSkulls,
  buyPerk,
  chestOdds,
  directPrice,
  newMetaState,
  openWarChest,
  parseMetaState,
  perkLevel,
  runPerks,
  skullsForRun,
} from '../src/core/meta';
import { RandomStream } from '../src/core/rng';
import { Run } from '../src/core/runState';
import { ECONOMY } from '../src/data/economy';
import { META, META_RARITIES, PERKS, PERK_ORDER } from '../src/data/meta';
import type { WaveDef } from '../src/data/waves';
import { runWave } from './support/greedyAi';

describe('skulls', () => {
  it('a run pays per wave, boss, victory, treasurer and bet won', () => {
    const r = skullsForRun({
      wavesCompleted: 20,
      bossesKilled: 2,
      victory: true,
      treasurersKilled: 1,
      betsWon: 3,
      biome: 'plains',
      threat: 0,
    });
    expect(r.total).toBe(20 * 2 + 2 * 10 + 40 + 3 + 3 * 2);
    expect(
      skullsForRun({
        wavesCompleted: 0,
        bossesKilled: 0,
        victory: false,
        treasurersKilled: 0,
        betsWon: 0,
        biome: 'plains',
        threat: 0,
      }).total,
    ).toBe(0);
  });

  it('a lost run counts the waves actually finished', () => {
    const waves: WaveDef[] = Array.from({ length: 5 }, () => ({
      groups: [{ enemy: 'goblin', count: 30, interval: 0.2 }],
    }));
    const run = new Run(1, { waves, expansion: 'none', cards: false });
    run.castleHp = 25;
    for (let i = 0; i < 5 && !run.isOver; i++) {
      run.startWave();
      runWave(run);
    }
    expect(run.phase).toBe('defeat');
    expect(run.summary().wavesCompleted).toBe(run.wave - 1);
    expect(run.summary().victory).toBe(false);
  });
});

describe('war chests', () => {
  it('cost 30 skulls and follow 55 / 30 / 12 / 3 % (without pity)', () => {
    const rng = new RandomStream(4);
    const counts = { common: 0, rare: 0, epic: 0, legendary: 0 };
    const n = 10_000;
    for (let i = 0; i < n; i++) {
      const s = newMetaState();
      s.skulls = META.chestCost;
      const r = openWarChest(s, rng);
      if (typeof r === 'string') throw new Error(r);
      expect(s.skulls).toBe(r.refund);
      counts[r.rarity]++;
    }
    for (const k of Object.keys(counts) as (keyof typeof counts)[]) {
      expect(Math.abs(counts[k] / n - META_RARITIES[k].weight / 100), k).toBeLessThan(0.012);
    }
  });

  it('pity: Epic or better after 6 chests without one', () => {
    const s = newMetaState();
    s.chestPity = META.pityAfter;
    const odds = chestOdds(s);
    expect(odds.common).toBe(0);
    expect(odds.rare).toBe(0);
    s.skulls = 1000;
    const r = openWarChest(s, new RandomStream(1));
    if (typeof r === 'string') throw new Error(r);
    expect(['epic', 'legendary']).toContain(r.rarity);
    expect(s.chestPity).toBe(0);
  });

  it('never exceeds max levels; a duplicate gives skulls back', () => {
    const s = newMetaState();
    for (const id of PERK_ORDER) s.perks[id] = PERKS[id].maxLevel;
    s.skulls = META.chestCost;
    const r = openWarChest(s, new RandomStream(2));
    if (typeof r === 'string') throw new Error(r);
    expect(r.perk).toBeNull();
    expect(r.refund).toBe(META.chestCost * META.duplicateRefund);
    expect(s.skulls).toBe(r.refund);
  });

  it('not enough skulls: nothing happens', () => {
    const s = newMetaState();
    s.skulls = META.chestCost - 1;
    expect(openWarChest(s, new RandomStream(1))).toBe('skulls');
    expect(s.skulls).toBe(META.chestCost - 1);
  });

  it('direct purchase (safe option) costs more, respects the max level', () => {
    const s = newMetaState();
    s.skulls = 10_000;
    expect(directPrice('warChest')).toBe(META.chestCost * 2);
    expect(directPrice('heritage')).toBe(META.chestCost * 6);
    for (let i = 0; i < PERKS.warChest.maxLevel; i++) expect(buyPerk(s, 'warChest')).toBeNull();
    expect(buyPerk(s, 'warChest')).toBe('maxed');
    expect(perkLevel(s, 'warChest')).toBe(5);
  });
});

describe('save', () => {
  it('round-trips and survives garbage', () => {
    const s = newMetaState();
    addRunSkulls(s, 42);
    s.perks.ramparts = 2;
    expect(parseMetaState(JSON.stringify(s))).toEqual(s);
    expect(parseMetaState(null)).toEqual(newMetaState());
    expect(parseMetaState('{nope')).toEqual(newMetaState());
    expect(parseMetaState(JSON.stringify({ version: 9 }))).toEqual(newMetaState());
    const tampered = parseMetaState(JSON.stringify({ ...s, skulls: -5, perks: { ramparts: 99 } }));
    expect(tampered.skulls).toBe(0);
    expect(tampered.perks.ramparts).toBe(PERKS.ramparts.maxLevel);
  });
});

describe('perks in a run', () => {
  it('start gold, castle HP, items, towers', () => {
    const s = newMetaState();
    s.perks = {
      warChest: 2,
      ramparts: 3,
      smithReserve: 1,
      stoneBag: 2,
      artillery: 1,
      mageCircle: 1,
    };
    const run = new Run(1, { perks: runPerks(s) });
    expect(run.gold).toBe(ECONOMY.startingGold + 50);
    expect(run.castleHp).toBe(ECONOMY.castleHp + 6);
    expect(run.maxCastleHp).toBe(ECONOMY.castleHp + 6);
    expect(run.forgeTokens).toBe(1);
    expect(run.fortuneStones).toBe(2);
    // Arsenal and Cercle des bâtisseurs (ids artillery / mageCircle kept for old saves).
    expect(run.perks.extraStartingTowers).toBe(1);
    expect(run.perks.firstUnlockDiscount).toBe(0.5);
  });

  it('Héritage: choose 1 relic among 3 before the first wave', () => {
    const s = newMetaState();
    s.perks = { heritage: 1 };
    const run = new Run(1, { perks: runPerks(s) });
    expect(run.relicChoice).toHaveLength(3);
    expect(new Set(run.relicChoice).size).toBe(3);
    expect(run.startWave()).toBe(false);
    const chosen = run.relicChoice![1]!;
    expect(run.takeStartingRelic(1)).toBe(true);
    expect(run.relics).toEqual([chosen]);
    expect(run.startWave()).toBe(true);
  });

  it('Grand stratège: 4 cards; Cartographe: first tile reroll at -50 %', () => {
    const s = newMetaState();
    s.perks = { strategist: 1, cartographer: 1 };
    const waves: WaveDef[] = Array.from({ length: 6 }, () => ({
      groups: [{ enemy: 'goblin', count: 1, interval: 1 }],
    }));
    const run = new Run(1, { perks: runPerks(s), waves });
    run.castleHp = 1000;
    for (let i = 0; i < 4; i++) {
      if (run.tileChoice) {
        expect(run.rerollPrice).toBe(15);
        run.placeOffer(0, 0, 0);
      }
      run.startWave();
      runWave(run);
    }
    expect(run.cardChoice).toHaveLength(4);
  });

  it('no perks: the normal start', () => {
    const run = new Run(1, { perks: runPerks(newMetaState()) });
    expect(run.gold).toBe(ECONOMY.startingGold);
    expect(run.relicChoice).toBeNull();
  });
});
