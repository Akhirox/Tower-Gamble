import { isPathKind } from '../../src/core/map/grid';
import type { Run } from '../../src/core/runState';
import { towerStats, upgradeBlock, upgradeCost, type PathIndex } from '../../src/core/towers';
import type { CardId } from '../../src/data/cards';
import type { ExpansionType } from '../../src/data/tiles';
import { TOWERS, type TowerId } from '../../src/data/towers';

const DT = 1 / 60;

/** Preferred main upgrade path per tower. */
const MAIN_PATH: Record<TowerId, PathIndex> = { crossbow: 0, cannon: 1, wizard: 0 };
const BUILD_ORDER: readonly TowerId[] = [
  'crossbow',
  'crossbow',
  'wizard',
  'cannon',
  'crossbow',
  'wizard',
];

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

/** Spends gold: alternates new towers and the cheapest useful upgrade. */
export function spendGold(run: Run, maxTowers = 14): void {
  for (let guard = 0; guard < 100; guard++) {
    let nextType = BUILD_ORDER[run.towers.length % BUILD_ORDER.length] as TowerId;
    if (!run.unlockedTowers.has(nextType)) nextType = 'crossbow';
    // Can't afford the planned tower: a cheap crossbow now beats waiting.
    if (run.gold < TOWERS[nextType].cost && run.towers.length < 2) nextType = 'crossbow';
    const buildCost = run.towers.length < maxTowers ? TOWERS[nextType].cost : Infinity;

    let bestUpgrade: { id: number; path: PathIndex; cost: number } | undefined;
    for (const t of run.towers) {
      for (const path of [MAIN_PATH[t.type], (1 - MAIN_PATH[t.type]) as PathIndex]) {
        if (upgradeBlock(t, path)) continue;
        if (path !== MAIN_PATH[t.type] && t.levels[path] >= 1) continue;
        const cost = upgradeCost(t.type, t.levels[path] + 1);
        if (!bestUpgrade || cost < bestUpgrade.cost) bestUpgrade = { id: t.id, path, cost };
      }
    }

    // Early on, more towers beat upgrades: below the target count, save for the next tower.
    const wantedTowers = 2 + Math.floor(run.wave / 2);
    const needTower = run.towers.length < wantedTowers && buildCost < Infinity;
    if (needTower && run.gold < buildCost) break;
    const upgradeCostValue = needTower ? Infinity : (bestUpgrade?.cost ?? Infinity);
    if (buildCost <= upgradeCostValue && run.gold >= buildCost) {
      const range = TOWERS[nextType].range;
      const spot = bestCells(run, range).find(
        (c) => run.checkPlacement(nextType, c.x, c.z) === null,
      );
      if (spot) {
        run.placeTower(nextType, spot.x, spot.z);
        continue;
      }
    }
    if (bestUpgrade && run.gold >= bestUpgrade.cost) {
      run.upgradeTower(bestUpgrade.id, bestUpgrade.path);
      continue;
    }
    break;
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
  'unlockWizard',
  'unlockCannon',
  'allFireRate',
  'wizardChain',
  'cannonDamage',
  'crossbowRange',
  'castleHp',
  'gold',
];

/** Picks a tile (safe and long paths first) and a card, so the next wave can start. */
export function resolveChoices(run: Run): void {
  if (run.relicChoice) run.takeStartingRelic(0);
  if (run.tileChoice) {
    const offers = run.tileChoice.offers;
    const score = (i: number) => {
      const o = offers[i]!;
      return (o.cursed ? 100 : 0) + (o.mystery ? 50 : 0) + TILE_PREFERENCE.indexOf(o.type);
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

export function runWave(run: Run, maxSeconds = 600): void {
  for (let i = 0; i < maxSeconds * 60 && run.phase === 'wave'; i++) run.tick(DT);
}

/** Plays a full run with the greedy strategy. */
export function playGreedy(run: Run): void {
  for (let guard = 0; !run.isOver && guard < 100; guard++) {
    spendGold(run);
    nextWave(run);
    runWave(run);
  }
}

/** Sum of the damage-per-second of all towers (rough strength indicator). */
export function totalDps(run: Run): number {
  return run.towers.reduce((sum, t) => {
    const s = towerStats(t);
    return sum + s.damage * s.fireRate * s.multiShot;
  }, 0);
}
