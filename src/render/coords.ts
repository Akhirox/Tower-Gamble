import { WORLD } from '../data/render';

/**
 * The only place that converts grid coordinates to world space.
 * Grid cell (x, z) is centred at world ((x - originX) * cellSize, ?, (z - originZ) * cellSize),
 * so the origin cell (the castle) sits at the world origin.
 */
export class GridSpace {
  constructor(
    readonly originX = 0,
    readonly originZ = 0,
  ) {}

  toWorldX(x: number): number {
    return (x - this.originX) * WORLD.cellSize;
  }

  toWorldZ(z: number): number {
    return (z - this.originZ) * WORLD.cellSize;
  }

  /** Height (world Y) of the top face of a column of level h. */
  topY(h: number): number {
    return WORLD.baseHeight + h * WORLD.levelHeight;
  }

  /** World length of a distance expressed in cells. */
  toWorldLength(cells: number): number {
    return cells * WORLD.cellSize;
  }
}
