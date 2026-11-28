/**
 * Seeded random number generation.
 *
 * A run owns one {@link RunRng} holding independent streams (map, waves, combat, gamble, loot,
 * mana: which new tiles carry a mana source):
 * drawing from one stream never shifts the sequence of another, so e.g. opening the slot
 * machine does not change which tiles are proposed later. Same seed => same run.
 */

export type RngStreamName = 'map' | 'waves' | 'combat' | 'gamble' | 'loot' | 'mana';

export const RNG_STREAMS: readonly RngStreamName[] = [
  'map',
  'waves',
  'combat',
  'gamble',
  'loot',
  'mana',
];

/** 32-bit FNV-1a hash, used to derive stream seeds and to turn text seeds into numbers. */
export function hashString(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** Normalises a user-facing seed (number or text) to an unsigned 32-bit integer. */
export function normalizeSeed(seed: number | string): number {
  if (typeof seed === 'string') {
    const trimmed = seed.trim();
    if (/^\d+$/.test(trimmed)) return Number(trimmed) >>> 0;
    return hashString(trimmed);
  }
  return seed >>> 0;
}

/** Returns a fresh seed for a new run (not reproducible, uses Math.random on purpose). */
export function randomSeed(): number {
  return Math.floor(Math.random() * 0x100000000) >>> 0;
}

export class RandomStream {
  private state: number;

  constructor(seed: number) {
    this.state = seed >>> 0;
  }

  /** mulberry32: float in [0, 1). */
  next(): number {
    this.state = (this.state + 0x6d2b79f5) >>> 0;
    let t = this.state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  /** Float in [min, max). */
  range(min: number, max: number): number {
    return min + (max - min) * this.next();
  }

  /** Integer in [min, max], both inclusive. */
  int(min: number, max: number): number {
    if (max < min) throw new RangeError(`int(${min}, ${max}): max < min`);
    return min + Math.floor(this.next() * (max - min + 1));
  }

  /** True with probability p (clamped to [0, 1]). */
  chance(p: number): boolean {
    if (p <= 0) return false;
    if (p >= 1) return true;
    return this.next() < p;
  }

  pick<T>(items: readonly T[]): T {
    if (items.length === 0) throw new RangeError('pick() on an empty array');
    return items[Math.floor(this.next() * items.length)] as T;
  }

  /** Picks an entry according to its weight. Weights must be >= 0 with a positive sum. */
  weighted<T>(entries: readonly { readonly item: T; readonly weight: number }[]): T {
    let total = 0;
    for (const e of entries) {
      if (e.weight < 0) throw new RangeError('weighted(): negative weight');
      total += e.weight;
    }
    if (total <= 0) throw new RangeError('weighted(): total weight must be > 0');
    let roll = this.next() * total;
    for (const e of entries) {
      roll -= e.weight;
      if (roll < 0) return e.item;
    }
    // Floating point safety net: return the last entry with a positive weight.
    for (let i = entries.length - 1; i >= 0; i--) {
      const e = entries[i];
      if (e && e.weight > 0) return e.item;
    }
    throw new Error('unreachable');
  }

  /** Fisher-Yates shuffle, returns a new array. */
  shuffle<T>(items: readonly T[]): T[] {
    const out = items.slice();
    for (let i = out.length - 1; i > 0; i--) {
      const j = Math.floor(this.next() * (i + 1));
      const tmp = out[i] as T;
      out[i] = out[j] as T;
      out[j] = tmp;
    }
    return out;
  }

  /** Internal state, for save/restore. */
  getState(): number {
    return this.state;
  }

  setState(state: number): void {
    this.state = state >>> 0;
  }
}

export type RunRng = { readonly seed: number } & { readonly [K in RngStreamName]: RandomStream };

export function createRunRng(seed: number | string): RunRng {
  const s = normalizeSeed(seed);
  const stream = (name: RngStreamName) => new RandomStream(hashString(`${s}:${name}`));
  return {
    seed: s,
    map: stream('map'),
    waves: stream('waves'),
    combat: stream('combat'),
    gamble: stream('gamble'),
    loot: stream('loot'),
    mana: stream('mana'),
  };
}
