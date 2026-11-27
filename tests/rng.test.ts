import { describe, expect, it } from 'vitest';
import { createRunRng, normalizeSeed, RandomStream, RNG_STREAMS } from '../src/core/rng';

const draw = (s: RandomStream, n: number) => Array.from({ length: n }, () => s.next());

describe('RandomStream', () => {
  it('is deterministic for a given seed', () => {
    expect(draw(new RandomStream(42), 20)).toEqual(draw(new RandomStream(42), 20));
  });

  it('differs between seeds', () => {
    expect(draw(new RandomStream(1), 5)).not.toEqual(draw(new RandomStream(2), 5));
  });

  it('next() stays in [0, 1) and is roughly uniform', () => {
    const s = new RandomStream(123);
    const buckets = new Array<number>(10).fill(0);
    const n = 100_000;
    for (let i = 0; i < n; i++) {
      const v = s.next();
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
      buckets[Math.floor(v * 10)]!++;
    }
    for (const b of buckets) expect(Math.abs(b / n - 0.1)).toBeLessThan(0.01);
  });

  it('int() covers both bounds inclusively', () => {
    const s = new RandomStream(7);
    const seen = new Set<number>();
    for (let i = 0; i < 1000; i++) {
      const v = s.int(1, 6);
      expect(v).toBeGreaterThanOrEqual(1);
      expect(v).toBeLessThanOrEqual(6);
      seen.add(v);
    }
    expect([...seen].sort()).toEqual([1, 2, 3, 4, 5, 6]);
  });

  it('chance() matches the requested probability', () => {
    const s = new RandomStream(99);
    const n = 50_000;
    let hits = 0;
    for (let i = 0; i < n; i++) if (s.chance(0.3)) hits++;
    expect(Math.abs(hits / n - 0.3)).toBeLessThan(0.01);
    expect(s.chance(0)).toBe(false);
    expect(s.chance(1)).toBe(true);
  });

  it('weighted() respects weights and never picks zero-weight entries', () => {
    const s = new RandomStream(5);
    const entries = [
      { item: 'a', weight: 35 },
      { item: 'b', weight: 0 },
      { item: 'c', weight: 65 },
    ];
    const counts: Record<string, number> = { a: 0, b: 0, c: 0 };
    const n = 50_000;
    for (let i = 0; i < n; i++) counts[s.weighted(entries)]!++;
    expect(counts.b).toBe(0);
    expect(Math.abs(counts.a! / n - 0.35)).toBeLessThan(0.01);
    expect(() => s.weighted([{ item: 'x', weight: 0 }])).toThrow();
  });

  it('shuffle() returns a permutation without mutating the input', () => {
    const s = new RandomStream(3);
    const input = [1, 2, 3, 4, 5, 6, 7, 8];
    const out = s.shuffle(input);
    expect(input).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
    expect([...out].sort()).toEqual(input);
  });

  it('state can be saved and restored', () => {
    const s = new RandomStream(11);
    s.next();
    const saved = s.getState();
    const a = draw(s, 5);
    s.setState(saved);
    expect(draw(s, 5)).toEqual(a);
  });
});

describe('createRunRng', () => {
  it('reproduces the same run from the same seed', () => {
    const a = createRunRng(2024);
    const b = createRunRng(2024);
    for (const name of RNG_STREAMS) expect(draw(a[name], 10)).toEqual(draw(b[name], 10));
  });

  it('streams are independent: using one does not shift another', () => {
    const a = createRunRng(77);
    const b = createRunRng(77);
    draw(a.gamble, 500); // heavy gambling in run A only
    expect(draw(a.map, 10)).toEqual(draw(b.map, 10));
  });

  it('streams produce different sequences', () => {
    const r = createRunRng(1);
    expect(draw(r.map, 5)).not.toEqual(draw(r.loot, 5));
  });

  it('accepts text seeds', () => {
    expect(normalizeSeed('12345')).toBe(12345);
    expect(normalizeSeed('orc')).toBe(normalizeSeed(' orc '));
    expect(draw(createRunRng('orc').map, 3)).toEqual(draw(createRunRng('orc').map, 3));
  });
});
