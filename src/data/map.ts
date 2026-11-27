/** Map generation values. */
export const MAP = {
  /** A tile is tileSize x tileSize cells. Must be odd (entries/exits sit in the middle). */
  tileSize: 7,
  /** Max terrain height level for non-path cells. */
  maxHeight: 3,
  /** Height from which a terrain cell is rock. */
  rockFromHeight: 3,
  /** Neighbour smoothing passes applied to the random heights of each tile. */
  smoothingPasses: 2,
  /** Cells within this (Chebyshev) distance of the castle are flat, so it stays visible. */
  castleClearRadius: 1,
} as const;
