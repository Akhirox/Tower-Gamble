import { describe, expect, it } from 'vitest';
import { generateTestGrid, getCell } from '../src/core/map/grid';
import { RandomStream } from '../src/core/rng';
import { TEST_GRID } from '../src/data/testGrid';

describe('generateTestGrid', () => {
  it('is deterministic for a seed', () => {
    expect(generateTestGrid(new RandomStream(9))).toEqual(generateTestGrid(new RandomStream(9)));
  });

  it('has the configured size, valid heights and kinds', () => {
    const grid = generateTestGrid(new RandomStream(4));
    expect(grid.cells).toHaveLength(TEST_GRID.size * TEST_GRID.size);
    for (const c of grid.cells) {
      expect(c.h).toBeGreaterThanOrEqual(0);
      expect(c.h).toBeLessThanOrEqual(TEST_GRID.maxHeight);
      if (c.kind === 'path') expect(c.h).toBe(0);
      if (c.kind === 'rock') expect(c.h).toBeGreaterThanOrEqual(TEST_GRID.rockFromHeight);
      expect(getCell(grid, c.x, c.z)).toBe(c);
    }
  });

  it('uses the whole height range', () => {
    const heights = new Set(generateTestGrid(new RandomStream(12)).cells.map((c) => c.h));
    expect(heights.size).toBeGreaterThanOrEqual(3);
  });

  it('keeps the castle surroundings flat', () => {
    const grid = generateTestGrid(new RandomStream(8));
    const c = Math.floor(TEST_GRID.size / 2);
    const r = TEST_GRID.castleClearRadius;
    for (let z = c - r; z <= c + r; z++) {
      for (let x = c - r; x <= c + r; x++) expect(getCell(grid, x, z)?.h).toBe(0);
    }
  });

  it('getCell returns undefined outside the grid', () => {
    const grid = generateTestGrid(new RandomStream(1));
    expect(getCell(grid, -1, 0)).toBeUndefined();
    expect(getCell(grid, 0, grid.depth)).toBeUndefined();
  });
});
