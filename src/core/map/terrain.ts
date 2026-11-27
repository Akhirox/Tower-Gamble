import { MAP } from '../../data/map';
import type { RandomStream } from '../rng';
import type { CellKind } from './grid';
import type { TileLayout } from './tile';

export interface TerrainCell {
  readonly x: number;
  readonly z: number;
  readonly h: number;
  readonly kind: CellKind;
}

/**
 * Gives every cell of a tile its height and kind (local coordinates).
 * Path and castle cells are at height 0; terrain gets smoothed random heights.
 */
export function generateTileTerrain(layout: TileLayout, rng: RandomStream): TerrainCell[] {
  const size = MAP.tileSize;
  let heights: number[] = [];
  for (let i = 0; i < size * size; i++) heights.push(rng.range(0, MAP.maxHeight + 1));

  for (let pass = 0; pass < MAP.smoothingPasses; pass++) {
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
  const span = Math.max(...heights) - min || 1;

  const castle = layout.cells.find((c) => c.kind === 'castle');
  return layout.cells.map((c) => {
    if (c.kind === 'path') return { x: c.x, z: c.z, h: 0, kind: 'path' };
    if (c.kind === 'castle') return { x: c.x, z: c.z, h: 0, kind: 'castle' };
    if (
      castle &&
      Math.max(Math.abs(c.x - castle.x), Math.abs(c.z - castle.z)) <= MAP.castleClearRadius
    ) {
      return { x: c.x, z: c.z, h: 0, kind: 'grass' };
    }
    const raw = ((heights[c.z * size + c.x] ?? 0) - min) / span;
    const h = Math.min(MAP.maxHeight, Math.floor(raw * (MAP.maxHeight + 1)));
    return { x: c.x, z: c.z, h, kind: h >= MAP.rockFromHeight ? 'rock' : 'grass' };
  });
}
