import { WORLD } from '../data/render';

/**
 * The only place that converts grid coordinates to world space.
 * Grid cell (x, z) is centred at world (x * cellSize - offsetX, ?, z * cellSize - offsetZ),
 * where the offset centres the map on the origin.
 */
export class GridSpace {
  readonly offsetX: number;
  readonly offsetZ: number;

  constructor(width: number, depth: number) {
    this.offsetX = ((width - 1) * WORLD.cellSize) / 2;
    this.offsetZ = ((depth - 1) * WORLD.cellSize) / 2;
  }

  toWorldX(x: number): number {
    return x * WORLD.cellSize - this.offsetX;
  }

  toWorldZ(z: number): number {
    return z * WORLD.cellSize - this.offsetZ;
  }

  /** Height (world Y) of the top face of a column of level h. */
  topY(h: number): number {
    return WORLD.baseHeight + h * WORLD.levelHeight;
  }
}
