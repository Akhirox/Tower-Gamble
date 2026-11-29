/**
 * Simple AI players for tests and the headless simulator (`npm run sim`).
 * Pure logic: only src/core and src/data, no Three.js, no DOM (same rule as core/).
 *
 * Strategies (all of them wager the casino's free chip on Rouge: it costs nothing):
 * - greedy: builds and upgrades, resolves tile / card choices. Never opens chests, never
 *   touches the forge, the bets or the casino with its own gold (the difficulty baseline).
 * - cautious: greedy + opens chests and ruins, spends its free forge tokens and fortune
 *   stones. Never risks gold.
 * - gambler: cautious + forge rolls with spare gold, bets it thinks it can win, and a slot
 *   spin when it has gold to spare, and one small blackjack hand per preparation.
 */
import { availableBets, evaluateBet, type BetOffer, type BetStatus } from '../core/bets';
import { cardPoints, handValue } from '../core/casino';
import { isPathKind, type GridPoint } from '../core/map/grid';
import { findRallyPoint } from '../core/soldiers';
import type { Run } from '../core/runState';
import {
  isMagicTower,
  manaEfficiency,
  manaUpkeep,
  MINE_MAX_LEVEL,
  mineIncome,
  mineUpgradeCost,
} from '../core/mana';
import { MINE } from '../data/tiles';
import { computeStats, towerStats, upgradeBlock, type PathIndex, type Tower } from '../core/towers';
import { buildSpawnSchedule, isBossWave } from '../core/waves';
import { BET_RULES, BETS, type BetId } from '../data/bets';
import type { CardId } from '../data/cards';
import { ENEMIES } from '../data/enemies';
import { FORGE_STATS, type ForgeStat } from '../data/forge';
import { TREASURER } from '../data/loot';
import { SIM_AI } from '../data/sim';
import { CURSE, type ExpansionType } from '../data/tiles';
import { BIOMES } from '../data/biomes';
import { TOWERS, type TowerId } from '../data/towers';

const DT = 1 / 60;

export type Strategy = 'greedy' | 'cautious' | 'gambler';
export const STRATEGIES: readonly Strategy[] = ['greedy', 'cautious', 'gambler'];

const MAIN_PATH = SIM_AI.mainPath;

/**
 * The AI's towers in its order of preference: the starting ones (direct damage first, the
 * cheapest first), then the ones bought during the run.
 */
function towerOrder(run: Run): TowerId[] {
  // Strong direct damage first (cheapest first: it is built most), then the support towers.
  // A barracks comes right after the main damage tower: it holds the enemies in its fire.
  const rank = (t: TowerId) => (TOWERS[t].directDamage ? 0 : 1e6) + TOWERS[t].cost;
  const start = [...run.startingTowers].sort((a, b) => rank(a) - rank(b));
  const barracks = start.indexOf('barracks');
  if (barracks > 1) start.splice(1, 0, ...start.splice(barracks, 1));
  return [...start, ...[...run.unlockedTowers].filter((t) => !start.includes(t))];
}

/** Efficiency the magic towers would settle at with one more tower of this type. */
function manaAfter(run: Run, type: TowerId): number {
  return manaEfficiency(run.manaProduction, run.manaDemand + manaUpkeep(type));
}

/**
 * Next tower type to build: a tower bought during the run first (it was bought for a
 * reason) until SIM_AI.unlock.build copies stand, then SIM_AI.buildPattern over
 * {@link towerOrder}. A magic tower that would drain the mana below
 * SIM_AI.mana.minBuildEfficiency is replaced by a non-magic one; with none, null (the AI
 * upgrades instead: upgrades cost no mana).
 */
function plannedTower(run: Run): TowerId | null {
  const order = towerOrder(run);
  const bought = order.find(
    (t) =>
      !run.startingTowers.includes(t) &&
      run.towers.filter((x) => x.type === t).length < SIM_AI.unlock.build,
  );
  const pattern = SIM_AI.buildPattern;
  const slot = pattern[run.towers.length % pattern.length] ?? 0;
  const planned = bought ?? order[slot] ?? order[0] ?? 'crossbow';
  if (!isMagicTower(planned) || manaAfter(run, planned) >= SIM_AI.mana.minBuildEfficiency) {
    return planned;
  }
  return order.find((t) => !isMagicTower(t)) ?? null;
}

/** Buildable cells sorted by how many path cells they cover (best first). */
export function bestCells(run: Run, range = 3.5): { x: number; z: number }[] {
  // Every path cell, counted once (routes from several portals share their end).
  const seen = new Set<string>();
  const route: { x: number; z: number }[] = [];
  for (const portal of run.spawnPoints()) {
    for (const p of run.map.routeFrom(portal)) {
      const k = `${p.x},${p.z}`;
      if (!seen.has(k)) {
        seen.add(k);
        route.push(p);
      }
    }
  }
  return run.map.cellList
    .filter((c) => !isPathKind(c.kind))
    .map((c) => ({
      c,
      cover: route.filter((p) => (p.x - c.x) ** 2 + (p.z - c.z) ** 2 <= range * range).length,
    }))
    .sort((a, b) => b.cover - a.cover || a.c.x - b.c.x || a.c.z - b.c.z)
    .map((e) => e.c);
}

/** True for a path cell where the path turns (its two path neighbours are not in line). */
function isBend(run: Run, p: GridPoint): boolean {
  const n = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ].filter(([dx, dz]) => {
    const c = run.map.getCell(p.x + dx!, p.z + dz!);
    return c !== undefined && isPathKind(c.kind);
  });
  return n.length === 2 && n[0]![0] !== -n[1]![0]! && n[0]![1] !== -n[1]![1]!;
}

/**
 * Where the AI puts a barracks: a buildable cell whose rally point (nearest path cell) is on
 * a bend, covered by many of its towers, away from the other barracks and not right at the
 * castle (enemies must be stopped before they arrive). Best first.
 */
export function barracksCells(run: Run): { x: number; z: number }[] {
  const rules = SIM_AI.barracks;
  const others = run.towers.filter((t) => t.rally).map((t) => t.rally as GridPoint);
  const castle = run.map.castle;
  const scored: { x: number; z: number; score: number }[] = [];
  for (const c of run.map.cellList) {
    if (run.checkPlacement('barracks', c.x, c.z) !== null) continue;
    const rally = findRallyPoint(
      run.map.cellList,
      c.x,
      c.z,
      computeStats('barracks', [0, 0], c.h).range,
    );
    if (!rally) continue;
    if (Math.hypot(rally.x - castle.x, rally.z - castle.z) < rules.minCastleDistance) continue;
    if (others.some((o) => Math.hypot(o.x - rally.x, o.z - rally.z) < rules.minSpacing)) continue;
    const covered = run.towers.filter(
      (t) => !t.rally && Math.hypot(t.x - rally.x, t.z - rally.z) <= TOWERS[t.type].range,
    ).length;
    const score = (isBend(run, rally) ? rules.bendBonus : 0) + covered;
    scored.push({ x: c.x, z: c.z, score });
  }
  return scored.sort((a, b) => b.score - a.score || a.x - b.x || a.z - b.z);
}

/** Towers the AI wants before it starts upgrading (it saves gold for them). */
function wantedTowers(run: Run): number {
  return 2 + Math.floor(run.wave / 2);
}

/** True when the AI is saving its gold for the next tower (gold must not be gambled). */
export function isSavingForTower(run: Run, maxTowers = SIM_AI.maxTowers): boolean {
  return run.towers.length < Math.min(maxTowers, wantedTowers(run));
}

/** Sells the barracks whose soldiers have all fallen (they never come back). */
function sellEmptyBarracks(run: Run): void {
  if (run.phase !== 'prep') return;
  for (const t of [...run.towers]) {
    if (t.type !== 'barracks') continue;
    const soldiers = run.soldiersOf(t.id);
    if (soldiers.length > 0 && soldiers.every((s) => !s.alive)) run.sellTower(t.id);
  }
}

/** Spends gold: alternates new towers and the cheapest useful upgrade. */
export function spendGold(run: Run, maxTowers: number = SIM_AI.maxTowers): void {
  sellEmptyBarracks(run);
  for (let guard = 0; guard < 100; guard++) {
    let nextType = plannedTower(run);
    // Can't afford the planned tower: the cheapest starting damage tower now beats waiting
    // (a support tower alone does not hold the first waves: then it saves instead).
    if (nextType && run.gold < run.towerPrice(nextType) && run.towers.length < 2) {
      nextType = towerOrder(run)
        .filter((t) => TOWERS[t].directDamage || !TOWERS[nextType!].directDamage)
        .reduce((best, t) => (run.towerPrice(t) < run.towerPrice(best) ? t : best), nextType);
    }
    const buildCost =
      nextType && run.towers.length < maxTowers ? run.towerPrice(nextType) : Infinity;

    let bestUpgrade: { id: number; path: PathIndex; cost: number; weight: number } | undefined;
    for (const t of run.towers) {
      for (const path of [MAIN_PATH[t.type], (1 - MAIN_PATH[t.type]) as PathIndex]) {
        if (upgradeBlock(t, path)) continue;
        if (path !== MAIN_PATH[t.type] && t.levels[path] >= 1) continue;
        const cost = run.upgradePrice(t, path);
        // Support towers (slow, poison...) get their upgrades last.
        const holds = TOWERS[t.type].directDamage || TOWERS[t.type].attack === 'melee';
        const weight = holds ? 1 : SIM_AI.supportUpgradeCostMult;
        if (!bestUpgrade || cost * weight < bestUpgrade.cost * bestUpgrade.weight) {
          bestUpgrade = { id: t.id, path, cost, weight };
        }
      }
    }

    // Early on, more towers beat upgrades: below the target count, save for the next tower.
    const needTower = run.towers.length < wantedTowers(run) && buildCost < Infinity;
    if (needTower && run.gold < buildCost) break;
    const upgradeCostValue = needTower
      ? Infinity
      : bestUpgrade
        ? bestUpgrade.cost * bestUpgrade.weight
        : Infinity;
    if (nextType && buildCost <= upgradeCostValue && run.gold >= buildCost) {
      const range = TOWERS[nextType].range;
      const spot =
        nextType === 'barracks'
          ? barracksCells(run)[0]
          : bestCells(run, range).find((c) => run.checkPlacement(nextType, c.x, c.z) === null);
      if (spot) {
        run.placeTower(nextType, spot.x, spot.z);
        continue;
      }
    }
    if (bestUpgrade && run.gold >= bestUpgrade.cost) {
      if (run.upgradeTower(bestUpgrade.id, bestUpgrade.path) === null) continue;
    }
    break;
  }
}

/**
 * Economy buildings, before the towers: an extractor on a free mana source as soon as the
 * next magic tower would bring the magic towers below SIM_AI.mana.minBuildEfficiency;
 * mines on gold veins and their upgrades while they still have time to pay back, when the
 * gold is not needed for the next tower. The gambler turns the unstable vein on.
 */
export function investEconomy(run: Run, gambles = false): void {
  const rules = SIM_AI.economy;
  const cells = run.map.cellList;
  const next = towerOrder(run).find(isMagicTower);
  if (next) {
    for (const c of cells) {
      if (manaAfter(run, next) >= SIM_AI.mana.minBuildEfficiency) break;
      if (c.feature === 'manaSource' && run.checkExtractor(c.x, c.z) === null) {
        run.buildExtractor(c.x, c.z);
      }
    }
  }
  const wavesLeft = run.totalWaves - run.wave;
  if (isSavingForTower(run)) return;
  for (const c of cells) {
    if (c.feature !== 'goldVein') continue;
    const mine = run.mineAt(c.x, c.z);
    if (!mine) {
      if (wavesLeft * MINE.goldPerWave >= MINE.cost * rules.minePayback) run.buildMine(c.x, c.z);
      continue;
    }
    if (mine.level < MINE_MAX_LEVEL) {
      const gain = mineIncome(mine.level + 1) - mineIncome(mine.level);
      if (wavesLeft * gain >= mineUpgradeCost(mine.level) * rules.minePayback) {
        run.upgradeMine(c.x, c.z);
      }
    }
    if (gambles && mine.level >= MINE.unstable.fromLevel) run.setMineUnstable(c.x, c.z, true);
  }
}

/** Tile types the AI prefers (long single paths first, extra portals last). */
const TILE_PREFERENCE: readonly ExpansionType[] = [
  'serpent',
  'turn',
  'straight',
  'fork',
  'crossroads',
];
const CARD_PREFERENCE: readonly CardId[] = [
  'shatter',
  'thermalShock',
  'flammableGas',
  'conductor',
  'kindling',
  'allFireRate',
  'wizardChain',
  'cannonDamage',
  'crossbowRange',
  'castleHp',
  'gold',
];

/**
 * Starting towers: `trio` (default SIM_AI.defaultTrio), completed with the AI's preferred
 * towers when more can be picked (Arsenal perk).
 */
export function chooseStartingTowers(
  run: Run,
  trio: readonly TowerId[] = SIM_AI.defaultTrio,
): void {
  const count = run.towerChoice;
  if (count === null) return;
  const picks = [...new Set([...trio, ...SIM_AI.unlockPreference])].slice(0, count);
  run.chooseStartingTowers(picks);
}

/** True when some enemy of the biome resists this tower's element (fire / poison). */
function resistedInBiome(run: Run, type: TowerId): boolean {
  const element = type === 'fire' ? 'fire' : type === 'poison' ? 'poison' : null;
  if (!element) return false;
  const biome = BIOMES[run.biome];
  return [...biome.enemies, ...Object.values(biome.bosses)].some(
    (e) => (ENEMIES[e].resist?.[element] ?? 1) < 1,
  );
}

/**
 * Buys a locked tower once the run is going (SIM_AI.unlock rules), when the gold is not
 * needed for the next planned tower.
 */
export function maybeBuyUnlock(run: Run): void {
  const rules = SIM_AI.unlock;
  // Without a cheap damage tower, the Crossbow is the first buy (cheap towers fill the map).
  const cheap = run.startingTowers.some(
    (t) => TOWERS[t].directDamage && TOWERS[t].cost <= TOWERS.crossbow.cost,
  );
  if (run.wave < rules.fromWave || run.unlocksBought >= rules.max) return;
  if (isSavingForTower(run)) return;
  const preference = cheap
    ? SIM_AI.unlockPreference
    : (['crossbow', ...SIM_AI.unlockPreference] as const);
  const type = preference.find((t) => !run.unlockedTowers.has(t) && !resistedInBiome(run, t));
  if (!type) return;
  if (run.gold < run.unlockPrice() + rules.goldReserve) return;
  run.buyTowerUnlock(type);
}

/** Picks a tile (safe and long paths first) and a card, so the next wave can start. */
export function resolveChoices(run: Run, trio?: readonly TowerId[]): void {
  chooseStartingTowers(run, trio);
  if (run.relicChoice) run.takeStartingRelic(0);
  if (run.tileChoice) {
    const offers = run.tileChoice.offers;
    // A mana source is worth a detour only when the next magic tower would lack mana.
    const nextMagic = towerOrder(run).find(isMagicTower);
    const needMana = nextMagic !== undefined && manaAfter(run, nextMagic) < 1;
    const score = (i: number) => {
      const o = offers[i]!;
      const bonus =
        (needMana && o.features.includes('manaSource') ? SIM_AI.economy.manaTileBonus : 0) +
        (o.features.includes('goldVein') ? SIM_AI.economy.veinTileBonus : 0);
      return (o.cursed ? 100 : 0) + (o.mystery ? 50 : 0) + TILE_PREFERENCE.indexOf(o.type) - bonus;
    };
    const best = offers.map((_, i) => i).sort((a, b) => score(a) - score(b))[0]!;
    run.placeOffer(best, 0, 0);
  }
  if (run.cardChoice) {
    const cards = run.cardChoice;
    const best = cards
      .map((id, i) => ({ i, rank: CARD_PREFERENCE.indexOf(id) }))
      .sort((a, b) => a.rank - b.rank)[0]!;
    run.takeCard(best.i);
  }
}

/** Resolves pending choices, then starts the next wave. */
export function nextWave(run: Run): boolean {
  resolveChoices(run);
  return run.startWave();
}

/** Plays the current wave to its end. Returns the simulated seconds. */
export function runWave(run: Run, maxSeconds = 600): number {
  let i = 0;
  for (; i < maxSeconds * 60 && run.phase === 'wave'; i++) run.tick(DT);
  return i * DT;
}

/** Plays a full run with the greedy strategy. */
export function playGreedy(run: Run): void {
  playRun(run, 'greedy');
}

/** Sum of the damage-per-second of all towers (rough strength indicator). */
export function totalDps(run: Run): number {
  return run.towers.reduce((sum, t) => {
    const s = towerStats(t);
    return sum + s.damage * s.fireRate * s.multiShot;
  }, 0);
}

// --- cautious / gambler helpers ---------------------------------------------------

/** Opens every chest on the map and every unopened ruins cell (free loot). */
export function openLoot(run: Run): void {
  for (const chest of [...run.chests]) run.openChest(chest.id);
  for (const c of run.map.cellList) {
    if (run.canOpenRuins(c.x, c.z)) run.openRuins(c.x, c.z);
  }
}

/** The tower that deserves forge bonuses: the one with the most kills (then the priciest). */
function forgeTarget(run: Run): Tower | undefined {
  return [...run.towers].sort(
    (a, b) => b.kills - a.kills || b.invested - a.invested || a.id - b.id,
  )[0];
}

/** Slot to roll on a tower: the lowest tier first, in the order damage > rate > crit > range. */
function forgeSlot(tower: Tower): ForgeStat {
  let best: ForgeStat = FORGE_STATS[0] as ForgeStat;
  let bestTier = Infinity;
  for (const stat of FORGE_STATS) {
    const tier = tower.forge[stat].tier ?? -1;
    if (tier < bestTier) {
      bestTier = tier;
      best = stat;
    }
  }
  return best;
}

/** Rolls once and applies the result at once (no reveal animation in the simulator). */
function forgeOnce(run: Run, tower: Tower, pay: 'gold' | 'token', useStone: boolean): boolean {
  const roll = run.rollForge(tower.id, forgeSlot(tower), pay, useStone);
  if (typeof roll === 'string') return false;
  run.resolveForgeRoll();
  return true;
}

/** Spends the free forge items: tokens (with a fortune stone if there is one), then stones. */
export function useForgeItems(run: Run): void {
  for (let guard = 0; guard < 50 && run.forgeTokens > 0; guard++) {
    const tower = forgeTarget(run);
    if (!tower || !forgeOnce(run, tower, 'token', run.fortuneStones > 0)) break;
  }
}

/** Gambler: forge rolls paid with gold the AI does not need for its next tower. */
export function forgeWithGold(run: Run): void {
  if (isSavingForTower(run)) return;
  for (let i = 0; i < SIM_AI.goldForgeRollsPerPrep; i++) {
    const tower = forgeTarget(run);
    if (!tower) return;
    const cost = run.forgeRollCost(tower, forgeSlot(tower));
    if (run.gold - cost < SIM_AI.goldForgeReserve) return;
    if (!forgeOnce(run, tower, 'gold', run.fortuneStones > 0)) return;
  }
}

/**
 * Gambler: one spin every few preparations (before spending, so it really risks its gold),
 * or whenever gold is plentiful.
 */
export function maybeSpin(run: Run): void {
  // The casino only opens every CASINO.openEvery waves: the gambler spins at each opening.
  if (!run.casinoOpen) return;
  const spin = run.spinSlots();
  if (typeof spin !== 'string' && !spin.collected) run.collectSpin();
}

/** Casino (when open): every casino chip goes on Rouge at the roulette, one spin each. */
export function useFreeChip(run: Run): void {
  for (let guard = 0; guard < 100 && run.casinoOpen && run.casino.chips > 0; guard++) {
    const spin = run.casinoRoulette([{ kind: 'red', stake: run.casinoChipValue, free: true }]);
    if (typeof spin === 'string') return;
  }
}

/** Gambler: one small blackjack hand, simple strategy (hit below 17, double on 10-11). */
export function playBlackjack(run: Run): void {
  const c = SIM_AI.casino;
  if (run.gold < c.blackjackStake + c.blackjackReserve) return;
  let hand = run.blackjackDeal(c.blackjackStake);
  for (
    let guard = 0;
    guard < 12 && typeof hand !== 'string' && hand.status === 'playing';
    guard++
  ) {
    const total = handValue(hand.player).total;
    const up = cardPoints(hand.dealer[0]?.rank ?? 10);
    const canDouble = hand.player.length === 2 && up >= 2 && up <= 9 && run.gold >= hand.stake;
    if (canDouble && (c.doubleOn as readonly number[]).includes(total))
      hand = run.blackjackDouble();
    else hand = total < c.hitBelow ? run.blackjackHit() : run.blackjackStand();
  }
}

/** What the AI remembers about the last wave, to judge the bets of the next one. */
export interface WaveMemory {
  /** Waves played. */
  waves: number;
  leaks: number;
  /** Wave time / its Blitz limit (below 1 = the Blitz would have been won). */
  blitzRatio: number;
  cannonShare: number;
  heavyKilledByWizard: boolean;
  /** The wave had a heavy enemy (Troll, boss...). */
  hadHeavy: boolean;
  treasurersSpawned: number;
  treasurersKilled: number;
}

export function newWaveMemory(): WaveMemory {
  return {
    waves: 0,
    leaks: 0,
    blitzRatio: Infinity,
    cannonShare: 0,
    heavyKilledByWizard: false,
    hadHeavy: false,
    treasurersSpawned: 0,
    treasurersKilled: 0,
  };
}

/**
 * Estimated chance to win a bet on the next wave, from what happened in the last one.
 * This is the "competent player" judgement: it only uses what a player can see.
 */
export function betConfidence(run: Run, id: BetId, mem: WaveMemory): number {
  const c = SIM_AI.confidence;
  if (mem.waves === 0) return c.unknown;
  const next = run.wave + 1;
  const boss = isBossWave(next);
  switch (id) {
    case 'noLeak':
      return mem.leaks === 0 && !boss ? c.likely : c.unlikely;
    case 'blitz':
      return mem.blitzRatio <= SIM_AI.blitzSafeRatio && !boss ? c.likely : c.unlikely;
    case 'horde':
    case 'tough':
    case 'swift':
      // Challenges: only worth it when the last wave was clean (and no boss is coming).
      return mem.leaks === 0 && !boss ? c.likely : c.unlikely;
    case 'artillery':
      return mem.cannonShare > SIM_AI.artilleryShare ? c.likely : c.unlikely;
    case 'coupDeGrace':
      return mem.hadHeavy && mem.heavyKilledByWizard ? c.likely : c.unlikely;
    case 'bounty': {
      // Refunded when he does not come: only the kill rate matters.
      const killRate = (mem.treasurersKilled + 1) / (mem.treasurersSpawned + 2);
      return killRate >= SIM_AI.bountyKillRate ? c.likely : c.unlikely;
    }
  }
}

/** Expected payout of a bet (stake = 1), counting the Bounty refund. */
export function betValue(run: Run, offer: BetOffer, p: number): number {
  if (offer.id !== 'bounty') return p * offer.odds;
  const spawn = run.treasurerChance;
  return 1 - spawn + spawn * p * offer.odds;
}

/** Gambler: takes the bet(s) it expects to win, with a stake sized by its confidence. */
export function placeBets(run: Run, mem: WaveMemory): void {
  for (let guard = 0; guard < 3; guard++) {
    const offers = run.betOffers;
    if (!offers || offers.length === 0 || run.activeBets.length >= run.maxBetsPerWave) return;
    const scored = offers
      .map((o, i) => {
        const p = betConfidence(run, o.id, mem);
        return { i, p, value: betValue(run, o, p) };
      })
      .sort((a, b) => b.value - a.value);
    const best = scored[0];
    if (!best || best.value < SIM_AI.minBetValue) return;
    const stake =
      best.p >= SIM_AI.confidence.sure ? 1 : best.p >= SIM_AI.confidence.likely ? 0.5 : 0.25;
    if (run.placeBet(best.i, stake) !== null) return;
  }
}

/** Learns from the wave that just ended (for the next bets). */
export function rememberWave(
  run: Run,
  mem: WaveMemory,
  blitzLimit: number,
  hadHeavy: boolean,
): void {
  const t = run.waveTracker;
  mem.waves++;
  mem.leaks = t.leaks;
  mem.blitzRatio = blitzLimit > 0 ? run.waveTime / blitzLimit : Infinity;
  mem.cannonShare = t.kills > 0 ? t.cannonKills / t.kills : 0;
  if (hadHeavy) mem.heavyKilledByWizard = t.heavyKilledByWizard;
  mem.hadHeavy = mem.hadHeavy || hadHeavy;
  if (t.treasurerSpawned) mem.treasurersSpawned++;
  if (t.treasurerKilled) mem.treasurersKilled++;
}

// --- full runs ----------------------------------------------------------------------

/** One bet as it would have gone on a wave (whether or not it was placed). */
export interface VirtualBet {
  wave: number;
  id: BetId;
  /** Offered to the player this wave. */
  offered: boolean;
  /** The AI's estimated chance to win, before the wave. */
  confidence: number;
  status: BetStatus;
  /** What the bet measures, for tuning: Blitz = wave time / limit, Artillery = Cannon share
   * of the kills, Bounty = 1 if the Treasurer came, the others = leaks. Challenge bets (they
   * change the wave) are only recorded when really placed. */
  metric: number;
}

export interface RunReport {
  strategy: Strategy;
  towersBuilt: number;
  /** Simulated seconds of waves. */
  seconds: number;
  /** Every bet available at each wave, judged at the end of the wave (bet odds study). */
  virtualBets: VirtualBet[];
}

/** Bets that could be offered for the next wave (same rules as the game's draw). */
function possibleBets(run: Run): BetId[] {
  const nextWaveDef = run.nextWave;
  if (!nextWaveDef || run.wave + 1 < BET_RULES.fromWave) return [];
  return availableBets({
    unlocked: run.unlockedTowers,
    heavyEnemy: nextWaveDef.groups.some((g) => ENEMIES[g.enemy].heavy === true),
    treasurer: run.wave + 1 >= TREASURER.fromWave,
    blitzSeconds: 0,
    oddsBonus: 0,
  });
}

/**
 * Blitz parts of the coming wave: its last spawn time and the walk time of an average enemy
 * on the shortest route (same formula as Run.blitzLimit, kept apart to tune the fraction).
 */
function blitzParts(run: Run): { last: number; walk: number } {
  if (!run.nextWave) return { last: 0, walk: 0 };
  const portals = run.spawnPoints();
  const schedule = buildSpawnSchedule(
    run.nextWave,
    portals.length,
    run.cursedPortals(),
    CURSE.enemyMultiplier,
  );
  const last = schedule.reduce((m, e) => Math.max(m, e.time), 0);
  const shortest = Math.min(...portals.map((p) => run.map.routeFrom(p).length - 1));
  const speed =
    schedule.reduce((sum, e) => sum + ENEMIES[e.enemy].speed, 0) / Math.max(1, schedule.length);
  return { last, walk: speed > 0 ? shortest / speed : 0 };
}

function betMetric(run: Run, id: BetId, blitz: { last: number; walk: number }): number {
  const t = run.waveTracker;
  switch (id) {
    case 'blitz':
      // Smallest walk fraction that would have won the Blitz.
      return blitz.walk > 0 ? (run.waveTime - blitz.last) / blitz.walk : 0;
    case 'artillery':
      return t.kills > 0 ? t.cannonKills / t.kills : 0;
    case 'bounty':
      return t.treasurerSpawned ? 1 : 0;
    default:
      return t.leaks;
  }
}

/** Plays a whole run with a strategy and reports what the simulator needs. */
export function playRun(
  run: Run,
  strategy: Strategy,
  opts: { trio?: readonly TowerId[] } = {},
): RunReport {
  let towersBuilt = 0;
  const off = run.events.on('towerPlaced', () => towersBuilt++);
  const report: RunReport = { strategy, towersBuilt: 0, seconds: 0, virtualBets: [] };
  const mem = newWaveMemory();
  const usesLoot = strategy !== 'greedy';
  const gambles = strategy === 'gambler';

  for (let guard = 0; !run.isOver && guard < 100; guard++) {
    chooseStartingTowers(run, opts.trio);
    if (usesLoot) openLoot(run);
    if (gambles) maybeSpin(run);
    if (gambles) playBlackjack(run);
    useFreeChip(run);
    maybeBuyUnlock(run);
    investEconomy(run, gambles);
    spendGold(run);
    resolveChoices(run, opts.trio);
    if (usesLoot) useForgeItems(run);
    // Bets as the game offers them, once the tile is placed (it redraws them).
    const blitzLimit = run.blitzLimit();
    const blitz = blitzParts(run);
    const candidates = possibleBets(run).map((id) => ({
      id,
      confidence: betConfidence(run, id, mem),
      offered: run.betOffers?.some((o) => o.id === id) ?? false,
    }));
    if (gambles) {
      placeBets(run, mem);
      forgeWithGold(run);
    }
    const hadHeavy = run.nextWave?.groups.some((g) => ENEMIES[g.enemy].heavy === true) ?? false;
    const placed = new Set(run.activeBets.map((b) => b.id));
    if (!run.startWave()) break;
    report.seconds += runWave(run);

    const defeat = run.phase === 'defeat';
    for (const c of candidates) {
      if (BETS[c.id].waveModifier && !placed.has(c.id)) continue;
      const offer: BetOffer = { id: c.id, odds: BETS[c.id].odds, blitzSeconds: blitzLimit };
      let status = evaluateBet(offer, run.waveTracker, run.waveTime, true);
      if (defeat && status !== 'refunded') status = 'lost';
      report.virtualBets.push({
        wave: run.wave,
        ...c,
        status,
        metric: betMetric(run, c.id, blitz),
      });
    }
    rememberWave(run, mem, blitzLimit, hadHeavy);
  }
  off();
  report.towersBuilt = towersBuilt;
  return report;
}
