/** Phase 0 test grid (replaced by the tile map in Phase 1/3). */
export const TEST_GRID = {
  /** Width and depth in cells. */
  size: 21,
  /** Max terrain height level for non-path cells. */
  maxHeight: 3,
  /** Height from which a non-path cell becomes rock. */
  rockFromHeight: 3,
  /** Neighbour smoothing passes applied to the random heights. */
  smoothingPasses: 2,
  /** Cells within this (Chebyshev) distance of the castle are flat grass, so it stays visible. */
  castleClearRadius: 1,
} as const;
