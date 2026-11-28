import { BIOMES } from '../data/biomes';
import { ENEMIES, type EnemyId } from '../data/enemies';
import { ENDLESS, GROUP_GAP, WAVE_GEN, type WaveDef, type WaveGroup } from '../data/waves';
import type { RandomStream } from './rng';

export interface SpawnEntry {
  /** Seconds after the wave start. */
  readonly time: number;
  readonly enemy: EnemyId;
  /** Index of the spawn point (portal) used. */
  readonly spawnIndex: number;
}

/** Budget of a wave (ROADMAP 3.3), including the bonus for extra portals. */
export function waveBudget(wave: number, portals: number): number {
  const base =
    WAVE_GEN.budgetBase +
    WAVE_GEN.budgetPerWave * wave +
    WAVE_GEN.budgetPerWaveSquared * wave * wave;
  return Math.round(base * (1 + WAVE_GEN.extraPortalBonus * Math.max(0, portals - 1)));
}

/** Spawn interval range for a wave, blended from the first to the last wave. */
export function intervalRange(wave: number): { min: number; max: number } {
  const t = Math.min(1, Math.max(0, (wave - 1) / Math.max(1, WAVE_GEN.totalWaves - 1)));
  const a = WAVE_GEN.intervalFirstWave;
  const b = WAVE_GEN.intervalLastWave;
  return { min: a.min + (b.min - a.min) * t, max: a.max + (b.max - a.max) * t };
}

/** Boss waves: the fixed ones (10, 20), then every ENDLESS.bossEvery waves in endless mode. */
export function isBossWave(wave: number, totalWaves: number = WAVE_GEN.totalWaves): boolean {
  if (WAVE_GEN.bossWaves.includes(wave)) return true;
  return wave > totalWaves && wave % ENDLESS.bossEvery === 0;
}

/** How many waves past the last normal one (0 outside the endless mode). */
export function endlessDepth(wave: number, totalWaves: number = WAVE_GEN.totalWaves): number {
  return Math.max(0, wave - totalWaves);
}

/** Extra budget multiplier of an endless wave (1 for normal waves). */
export function endlessBudgetMult(wave: number, totalWaves: number = WAVE_GEN.totalWaves): number {
  return 1 + ENDLESS.budgetRampPerWave * endlessDepth(wave, totalWaves);
}

/** Extra enemy HP multiplier of an endless wave (1 for normal waves). */
export function endlessHpMult(wave: number, totalWaves: number = WAVE_GEN.totalWaves): number {
  return 1 + ENDLESS.hpRampPerWave * endlessDepth(wave, totalWaves);
}

/** The biome's last boss (highest wave of its boss table), for the endless boss waves. */
function finalBoss(bosses: Readonly<Record<number, EnemyId>> | undefined): EnemyId | undefined {
  if (!bosses) return undefined;
  const waves = Object.keys(bosses).map(Number);
  return waves.length > 0 ? bosses[Math.max(...waves)] : undefined;
}

/** What changes the generated waves: the biome's enemies and bosses, an elite budget. */
export interface WaveGenOptions {
  readonly enemies?: readonly EnemyId[];
  readonly bosses?: Readonly<Record<number, EnemyId>>;
  readonly budgetMult?: number;
}

/**
 * Builds a wave by spending its budget on groups of enemies unlocked at this wave.
 * Boss waves end with the boss, alone. Deterministic for a given stream state.
 */
export function generateWave(
  wave: number,
  portals: number,
  rng: RandomStream,
  options: WaveGenOptions = {},
): WaveDef {
  const pool = (options.enemies ?? BIOMES.plains.enemies).filter((id) => {
    const def = ENEMIES[id];
    return def.cost > 0 && def.fromWave <= wave;
  });
  let budget = Math.round(waveBudget(wave, portals) * (options.budgetMult ?? 1));
  const groups: WaveGroup[] = [];
  while (budget > 0) {
    const affordable = pool.filter((id) => ENEMIES[id].cost <= budget);
    if (affordable.length === 0) break;
    const enemy = rng.pick(affordable);
    const cost = ENEMIES[enemy].cost;
    const size = cost >= WAVE_GEN.heavyCost ? WAVE_GEN.heavyGroupSize : WAVE_GEN.groupSize;
    const count = Math.min(rng.int(size.min, size.max), Math.floor(budget / cost));
    const range = intervalRange(wave);
    const interval = Math.round(rng.range(range.min, range.max) * 20) / 20;
    groups.push({ enemy, count, interval });
    budget -= count * cost;
  }
  if (isBossWave(wave)) {
    const boss = options.bosses?.[wave] ?? finalBoss(options.bosses) ?? WAVE_GEN.boss;
    groups.push({ enemy: boss, count: 1, interval: 0, gapBefore: WAVE_GEN.bossDelay });
  }
  return { groups };
}

/** Number of enemies of each type in a wave, in order of first appearance. */
export function waveComposition(wave: WaveDef): { enemy: EnemyId; count: number }[] {
  const out: { enemy: EnemyId; count: number }[] = [];
  for (const g of wave.groups) {
    const entry = out.find((e) => e.enemy === g.enemy);
    if (entry) entry.count += g.count;
    else out.push({ enemy: g.enemy, count: g.count });
  }
  return out;
}

/**
 * Turns a wave definition into a timed spawn list. Enemies are dealt round-robin
 * across the open portals. Portals flagged in `cursed` send `curseMultiplier` times more
 * enemies (extra copies spawn shortly after the originals). Bosses are never duplicated.
 */
export function buildSpawnSchedule(
  wave: WaveDef,
  spawnCount: number,
  cursed: readonly boolean[] = [],
  curseMultiplier = 1,
): SpawnEntry[] {
  const base = buildBaseSchedule(wave, spawnCount);
  if (curseMultiplier <= 1 || !cursed.some(Boolean)) return base;
  const out = [...base];
  const extraRatio = curseMultiplier - 1;
  for (let portal = 0; portal < spawnCount; portal++) {
    if (!cursed[portal]) continue;
    const mine = base.filter((e) => e.spawnIndex === portal && !ENEMIES[e.enemy].boss);
    let acc = 0;
    for (const e of mine) {
      acc += extraRatio;
      if (acc >= 1 - 1e-9) {
        acc -= 1;
        out.push({ ...e, time: e.time + CURSE_EXTRA_DELAY });
      }
    }
  }
  return out.sort((a, b) => a.time - b.time);
}

/** Delay (s) between an enemy and its extra copy from a cursed portal. */
const CURSE_EXTRA_DELAY = 0.35;

/**
 * Adds (multiplier - 1) extra copies of the non-boss enemies of a whole schedule, spread
 * evenly (slot machine curse: +30 % enemies).
 */
export function amplifySchedule(entries: readonly SpawnEntry[], multiplier: number): SpawnEntry[] {
  if (multiplier <= 1) return [...entries];
  const out = [...entries];
  let acc = 0;
  for (const e of entries) {
    if (ENEMIES[e.enemy].boss || ENEMIES[e.enemy].treasurer) continue;
    acc += multiplier - 1;
    if (acc >= 1 - 1e-9) {
      acc -= 1;
      out.push({ ...e, time: e.time + CURSE_EXTRA_DELAY * 0.6 });
    }
  }
  return out.sort((a, b) => a.time - b.time);
}

function buildBaseSchedule(wave: WaveDef, spawnCount: number): SpawnEntry[] {
  if (spawnCount < 1) throw new Error('A wave needs at least one spawn point');
  const out: SpawnEntry[] = [];
  let t = 0;
  let n = 0;
  wave.groups.forEach((group, gi) => {
    if (gi > 0) t += group.gapBefore ?? GROUP_GAP;
    for (let i = 0; i < group.count; i++) {
      out.push({ time: t, enemy: group.enemy, spawnIndex: n % spawnCount });
      n++;
      if (i < group.count - 1) t += group.interval;
    }
  });
  return out;
}
