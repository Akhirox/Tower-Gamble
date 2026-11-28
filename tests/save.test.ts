import { describe, expect, it } from 'vitest';
import { Run } from '../src/core/runState';
import { TILE_DECK } from '../src/data/tiles';
import {
  parseSavedRun,
  restoreMap,
  resumeLabel,
  RUN_SAVE_VERSION,
  serializeSavedRun,
  snapshotMap,
  type SavedRun,
} from '../src/core/save';
import { createRunRng } from '../src/core/rng';
import { DECOR } from '../src/data/map';
import { BIOMES, type BiomeId } from '../src/data/biomes';
import {
  forgeWithGold,
  investEconomy,
  maybeBuyUnlock,
  maybeSpin,
  newWaveMemory,
  openLoot,
  placeBets,
  resolveChoices,
  runWave,
  spendGold,
  useForgeItems,
} from '../src/sim/ai';

/** The simulator's gambler, without memory between waves: the same run state => same moves. */
function prepare(run: Run): void {
  resolveChoices(run);
  openLoot(run);
  maybeSpin(run);
  maybeBuyUnlock(run);
  investEconomy(run, true);
  spendGold(run);
  resolveChoices(run);
  useForgeItems(run);
  placeBets(run, newWaveMemory());
  forgeWithGold(run);
}

function playWaves(run: Run, waves: number): void {
  for (let i = 0; i < waves && !run.isOver; i++) {
    prepare(run);
    if (!run.startWave()) break;
    runWave(run);
  }
}

/** Everything comparable about a run, saved or not. */
function state(run: Run): unknown {
  if (run.canSave) return JSON.parse(JSON.stringify(run.toSnapshot()));
  return JSON.parse(
    JSON.stringify({
      phase: run.phase,
      wave: run.wave,
      gold: run.gold,
      castleHp: run.castleHp,
      stats: run.stats,
      towers: run.towers,
      bets: run.betHistory,
      relics: run.relics,
    }),
  );
}

/** Saves through the real text format (JSON) and restores into a brand new Run. */
function roundTrip(run: Run): Run {
  const saved: SavedRun = {
    version: RUN_SAVE_VERSION,
    playTime: { real: 123, fast: 45 },
    run: run.toSnapshot(),
  };
  const parsed = parseSavedRun(serializeSavedRun(saved));
  if (!parsed) throw new Error('save not readable');
  expect(parsed.playTime).toEqual({ real: 123, fast: 45 });
  return Run.fromSnapshot(parsed.run);
}

/** Cuts the first clearable tree/rock it finds (so the save must keep cleared decor). */
function clearSomeDecor(run: Run): boolean {
  const cell = run.map.cellList.find((c) => c.decor && DECOR[c.decor].clearCost !== undefined);
  if (!cell) return false;
  run.debugAddGold(1000);
  return run.clearDecor(cell.x, cell.z) === null;
}

describe('save and resume (Phase 13)', () => {
  const cases: { seed: number; biome: BiomeId; threat: number }[] = [
    { seed: 7, biome: 'plains', threat: 0 },
    { seed: 21, biome: 'swamp', threat: 2 },
    { seed: 5, biome: 'fortress', threat: 0 },
  ];

  for (const c of cases) {
    it(`a resumed run plays exactly like an uninterrupted one (${c.biome})`, () => {
      const a = new Run(c.seed, { biome: c.biome, threat: c.threat, towers: 'choice' });
      playWaves(a, 6);
      expect(a.phase).toBe('prep');
      // Cleared decor must survive the save (the fortress has nothing to cut).
      const cleared = clearSomeDecor(a);
      if (c.biome === 'plains') expect(cleared).toBe(true);
      const b = roundTrip(a);
      expect(state(b)).toEqual(state(a));
      playWaves(a, 7);
      playWaves(b, 7);
      expect(a.wave).toBeGreaterThan(6);
      expect(state(b)).toEqual(state(a));
    });
  }

  it('a save taken mid-preparation (choices made, bets placed) resumes exactly', () => {
    const a = new Run(11, { biome: 'plains', towers: 'choice' });
    playWaves(a, 5);
    prepare(a);
    const b = roundTrip(a);
    expect(b.activeBets).toEqual(a.activeBets);
    for (const run of [a, b]) {
      run.startWave();
      runWave(run);
    }
    playWaves(a, 4);
    playWaves(b, 4);
    expect(state(b)).toEqual(state(a));
  });

  it('pending choices are saved (tiles, cards, starting towers)', () => {
    const fresh = new Run(3, { towers: 'choice' });
    // Before the starting choice the run can be saved too (the game waits for wave 1).
    const restoredFresh = Run.fromSnapshot(fresh.toSnapshot());
    expect(restoredFresh.towerChoice).toBe(fresh.towerChoice);
    const a = new Run(3, { towers: 'choice' });
    playWaves(a, TILE_DECK.expandEvery);
    expect(a.tileChoice).not.toBeNull();
    const b = roundTrip(a);
    expect(b.tileChoice).toEqual(a.tileChoice);
    expect(b.offerPlacements(0).length).toBe(a.offerPlacements(0).length);
    expect(b.choicePending).toBe(true);
  });

  it('the map is rebuilt cell for cell, with its paths and portals', () => {
    const a = new Run(9, { biome: 'swamp', towers: 'choice' });
    playWaves(a, 8);
    const snap = JSON.parse(JSON.stringify(snapshotMap(a.map)));
    const map = restoreMap(snap, createRunRng(1).map, BIOMES.swamp.decor);
    expect(map.cellList).toEqual(a.map.cellList);
    expect(map.tileList).toEqual(a.map.tileList);
    expect(map.openExits().map((e) => e.cell)).toEqual(a.map.openExits().map((e) => e.cell));
    for (const p of a.spawnPoints()) expect(map.routeFrom(p)).toEqual(a.map.routeFrom(p));
  });

  it('only saves between two waves', () => {
    const run = new Run(4, { towers: 'choice' });
    resolveChoices(run);
    run.startWave();
    expect(run.canSave).toBe(false);
    expect(() => run.toSnapshot()).toThrow();
    runWave(run);
    expect(run.canSave).toBe(run.phase === 'prep');
  });

  it('a forge roll still being revealed is applied on resume', () => {
    const run = new Run(6, { towers: ['crossbow'] });
    spendGold(run);
    const tower = run.towers[0]!;
    run.debugAddGold(500);
    run.rollForge(tower.id, 'damage');
    expect(run.pendingRoll).not.toBeNull();
    const restored = Run.fromSnapshot(run.toSnapshot());
    expect(restored.pendingRoll).toBeNull();
    expect(restored.towers[0]!.forge.damage.tier).toBe(run.pendingRoll!.tier);
  });

  it('reads only valid saves of its own version', () => {
    expect(parseSavedRun(null)).toBeNull();
    expect(parseSavedRun('not json')).toBeNull();
    expect(parseSavedRun('{"version":99,"run":{}}')).toBeNull();
    const run = new Run(2, { biome: 'swamp', threat: 1, towers: 'choice' });
    playWaves(run, 3);
    const raw = serializeSavedRun({
      version: RUN_SAVE_VERSION,
      playTime: { real: 10, fast: 0 },
      run: run.toSnapshot(),
    });
    const saved = parseSavedRun(raw);
    expect(saved?.run.wave).toBe(3);
    expect(resumeLabel(saved!)).toBe('Reprendre la partie (Vague 4, Marais des trolls, Menace 1)');
  });
});
