import { describe, expect, it } from 'vitest';
import { Run } from '../src/core/runState';
import { TILE_DECK } from '../src/data/tiles';
import {
  addEndlessSkulls,
  newMetaState,
  parseMetaState,
  recordEndlessWave,
} from '../src/core/meta';
import { scaledHp } from '../src/core/enemies';
import { createRunRng } from '../src/core/rng';
import {
  endlessBudgetMult,
  endlessHpMult,
  generateWave,
  isBossWave,
  waveBudget,
} from '../src/core/waves';
import { BIOMES } from '../src/data/biomes';
import { ENEMIES } from '../src/data/enemies';
import { META } from '../src/data/meta';
import { ENDLESS, WAVE_GEN } from '../src/data/waves';
import { resolveChoices } from '../src/sim/ai';

const DT = 1 / 60;

/** Plays the next wave, killing every enemy as soon as it shows up (no leak). */
function winWave(run: Run): void {
  resolveChoices(run);
  expect(run.startWave()).toBe(true);
  for (let i = 0; i < 60 * 600 && run.phase === 'wave'; i++) {
    run.tick(DT);
    run.debugKillAll();
  }
}

/** A run that just won its last wave (wave 20). */
function wonRun(seed = 1, biome: 'plains' | 'swamp' = 'plains'): Run {
  const run = new Run(seed, { biome, towers: ['crossbow'] });
  expect(run.debugSkipToBossWave()).toBe(true);
  expect(run.wave + 1).toBe(WAVE_GEN.totalWaves);
  winWave(run);
  expect(run.phase).toBe('victory');
  return run;
}

describe('endless mode (Phase 13)', () => {
  it('goes on after the victory with wave 21, once', () => {
    const run = wonRun();
    expect(run.nextWave).toBeNull();
    expect(run.isOver).toBe(true);
    let started = 0;
    run.events.on('endlessStarted', ({ wave }) => {
      started++;
      expect(wave).toBe(WAVE_GEN.totalWaves + 1);
    });
    expect(run.continueEndless()).toBe(true);
    expect(run.continueEndless()).toBe(false);
    expect(started).toBe(1);
    expect(run.endless).toBe(true);
    expect(run.isOver).toBe(false);
    expect(run.phase).toBe('prep');
    expect(run.displayWave).toBe(WAVE_GEN.totalWaves + 1);
    expect(run.nextWave?.groups.length).toBeGreaterThan(0);
    // The choices of wave 20 (tile if it is a tile wave, card) are offered now.
    expect(run.tileChoice !== null).toBe(WAVE_GEN.totalWaves % TILE_DECK.expandEvery === 0);
    expect(run.cardChoice).not.toBeNull();
    winWave(run);
    expect(run.wave).toBe(WAVE_GEN.totalWaves + 1);
    expect(run.phase).toBe('prep');
    expect(run.nextWave).not.toBeNull();
  });

  it('cannot continue a defeat or a run in progress', () => {
    const run = new Run(1, { towers: ['crossbow'] });
    expect(run.continueEndless()).toBe(false);
    run.phase = 'defeat';
    expect(run.continueEndless()).toBe(false);
  });

  it('puts the biome final boss every ENDLESS.bossEvery waves', () => {
    const last = WAVE_GEN.totalWaves;
    expect(isBossWave(last + 1)).toBe(false);
    expect(isBossWave(30)).toBe(30 % ENDLESS.bossEvery === 0);
    expect(isBossWave(40)).toBe(true);
    expect(isBossWave(35)).toBe(false);
    for (const biome of ['plains', 'swamp', 'fortress'] as const) {
      const bosses = BIOMES[biome].bosses;
      const wave = generateWave(40, 2, createRunRng(4).waves, {
        enemies: BIOMES[biome].enemies,
        bosses,
      });
      const lastGroup = wave.groups.at(-1)!;
      expect(ENEMIES[lastGroup.enemy].boss).toBe(true);
      expect(lastGroup.enemy).toBe(bosses[last]);
      const plain = generateWave(41, 2, createRunRng(4).waves, { bosses });
      expect(plain.groups.some((g) => ENEMIES[g.enemy].boss)).toBe(false);
    }
  });

  it('ramps the budget and the enemy HP gently after the last wave', () => {
    const last = WAVE_GEN.totalWaves;
    expect(endlessBudgetMult(last)).toBe(1);
    expect(endlessHpMult(last - 5)).toBe(1);
    expect(endlessBudgetMult(last + 10)).toBeCloseTo(1 + 10 * ENDLESS.budgetRampPerWave);
    expect(endlessHpMult(last + 10)).toBeCloseTo(1 + 10 * ENDLESS.hpRampPerWave);
    // The generator's own growth goes on too.
    expect(waveBudget(last + 10, 1)).toBeGreaterThan(waveBudget(last, 1));

    const run = wonRun(2);
    run.continueEndless();
    resolveChoices(run);
    run.startWave();
    for (let i = 0; i < 60 * 60 && run.enemies.length === 0; i++) run.tick(DT);
    const enemy = run.enemies.find((e) => !ENEMIES[e.type].boss && !ENEMIES[e.type].treasurer);
    expect(enemy).toBeDefined();
    const wave = run.wave;
    expect(enemy!.maxHp).toBe(
      Math.round(scaledHp(enemy!.type, wave) * BIOMES[run.biome].enemyHpMult * endlessHpMult(wave)),
    );
  });

  it('gives a few skulls per endless wave, capped per run', () => {
    const run = wonRun(3);
    run.continueEndless();
    let total = 0;
    run.events.on('endlessWaveCleared', ({ skulls, totalSkulls }) => {
      total += skulls;
      expect(totalSkulls).toBe(total);
    });
    const waves = Math.ceil(META.endlessSkullCap / META.endlessSkullsPerWave) + 2;
    for (let i = 0; i < waves; i++) winWave(run);
    expect(run.wave).toBe(WAVE_GEN.totalWaves + waves);
    expect(total).toBe(META.endlessSkullCap);
    expect(run.endlessSkulls).toBe(META.endlessSkullCap);
  });

  it('keeps going through an endless boss wave and saves the endless state', () => {
    const run = wonRun(5, 'swamp');
    run.continueEndless();
    expect(run.debugSkipToBossWave()).toBe(true);
    expect(run.wave + 1).toBe(30);
    expect(run.nextWave?.groups.at(-1)?.enemy).toBe(BIOMES.swamp.bosses[WAVE_GEN.totalWaves]);
    const restored = Run.fromSnapshot(run.toSnapshot());
    expect(restored.endless).toBe(true);
    expect(restored.displayWave).toBe(30);
    winWave(restored);
    expect(restored.stats.bossesKilled).toBeGreaterThan(0);
    expect(restored.phase).toBe('prep');
  });
});

describe('endless records in the Camp save', () => {
  it('records the best endless wave per biome', () => {
    const state = newMetaState();
    expect(recordEndlessWave(state, 'swamp', 24)).toBe(true);
    expect(recordEndlessWave(state, 'swamp', 22)).toBe(false);
    expect(recordEndlessWave(state, 'swamp', 31)).toBe(true);
    expect(state.biomes.swamp).toEqual({ bestThreatWon: -1, bestWave: 0, bestEndlessWave: 31 });
    const again = parseMetaState(JSON.stringify(state));
    expect(again.biomes.swamp?.bestEndlessWave).toBe(31);
  });

  it('reads old saves (no endless record) without losing anything', () => {
    const v1 = JSON.stringify({ version: 1, skulls: 12, runs: 2, perks: { warChest: 1 } });
    const a = parseMetaState(v1);
    expect(a.skulls).toBe(12);
    expect(a.perks.warChest).toBe(1);
    const v2 = JSON.stringify({
      version: 2,
      skulls: 5,
      biomes: { plains: { bestThreatWon: 0, bestWave: 20 } },
    });
    expect(parseMetaState(v2).biomes.plains).toEqual({
      bestThreatWon: 0,
      bestWave: 20,
      bestEndlessWave: 0,
    });
  });

  it('endless skulls do not count as an extra run', () => {
    const state = newMetaState();
    addEndlessSkulls(state, 4);
    expect(state.skulls).toBe(4);
    expect(state.totalSkulls).toBe(4);
    expect(state.runs).toBe(0);
  });
});
