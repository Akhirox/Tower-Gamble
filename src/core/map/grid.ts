import { TEST_GRID } from '../../data/testGrid';
import type { RandomStream } from '../rng';

export type CellKind = 'grass' | 'path' | 'rock';

/** A grid cell. Logic only knows integer grid coordinates and a height level. */
export interface GridCell {
  readonly x: number;
  readonly z: number;
  readonly h: number;
  readonly kind: CellKind;
}

export interface Grid {
  readonly width: number;
  readonly depth: number;
  /** Row-major: index = z * width + x. */
  readonly cells: readonly GridCell[];
}

export function cellIndex(grid: Grid, x: number, z: number): number {
  return z * grid.width + x;
}

export function getCell(grid: Grid, x: number, z: number): GridCell | undefined {
  if (x < 0 || z < 0 || x >= grid.width || z >= grid.depth) return undefined;
  return grid.cells[cellIndex(grid, x, z)];
}

/**
 * Phase 0 test grid: smoothed random heights with a cross-shaped sand path through the
 * centre (where the castle will sit). Deterministic for a given stream state.
 */
export function generateTestGrid(rng: RandomStream, config = TEST_GRID): Grid {
  const { size, maxHeight, rockFromHeight, smoothingPasses, castleClearRadius } = config;
  const centre = Math.floor(size / 2);
  const isPath = (x: number, z: number) => x === centre || z === centre;

  let heights: number[] = [];
  for (let i = 0; i < size * size; i++) heights.push(rng.range(0, maxHeight + 1));

  for (let pass = 0; pass < smoothingPasses; pass++) {
    const next: number[] = [];
    for (let z = 0; z < size; z++) {
      for (let x = 0; x < size; x++) {
        let sum = 0;
        let n = 0;
        for (let dz = -1; dz <= 1; dz++) {
          for (let dx = -1; dx <= 1; dx++) {
            const nx = x + dx;
            const nz = z + dz;
            if (nx < 0 || nz < 0 || nx >= size || nz >= size) continue;
            sum += heights[nz * size + nx] ?? 0;
            n++;
          }
        }
        next.push(sum / n);
      }
    }
    heights = next;
  }

  // Stretch the smoothed values back over the full 0..maxHeight range.
  const min = Math.min(...heights);
  const max = Math.max(...heights);
  const span = max - min || 1;

  const cells: GridCell[] = [];
  for (let z = 0; z < size; z++) {
    for (let x = 0; x < size; x++) {
      if (isPath(x, z)) {
        cells.push({ x, z, h: 0, kind: 'path' });
        continue;
      }
      if (Math.max(Math.abs(x - centre), Math.abs(z - centre)) <= castleClearRadius) {
        cells.push({ x, z, h: 0, kind: 'grass' });
        continue;
      }
      const raw = ((heights[z * size + x] ?? 0) - min) / span;
      const h = Math.min(maxHeight, Math.floor(raw * (maxHeight + 1)));
      cells.push({ x, z, h, kind: h >= rockFromHeight ? 'rock' : 'grass' });
    }
  }
  return { width: size, depth: size, cells };
}
