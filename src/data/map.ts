/** Map generation values (ROADMAP 3.1). */

export type TileType = 'castle' | 'straight' | 'turn' | 'serpent' | 'fork' | 'crossroads';

/** Decor placed on terrain cells. Blocking decor prevents building a tower. */
export type DecorId = 'tree' | 'boulder' | 'grave' | 'flowers';

export const MAP = {
  /** A tile is tileSize x tileSize cells. Must be odd (entries/exits sit in the middle). */
  tileSize: 7,
  /** Max terrain height level for non-path cells. */
  maxHeight: 3,
  /** Height from which a terrain cell is rock. */
  rockFromHeight: 3,
  /** Neighbour smoothing passes applied to the random heights of each tile. */
  smoothingPasses: 2,
  /** Cells within this (Chebyshev) distance of the castle are flat and empty. */
  castleClearRadius: 1,
  /** A tower gets +this fraction of range per height level of its cell. */
  rangeBonusPerHeight: 0.1,
  /** The map grows by one random tile after every N waves (Phase 3; player choice in 3b). */
  autoExpandEvery: 2,
} as const;

/** Relative weight of each tile type when a tile is drawn at random. */
export const TILE_WEIGHTS: Record<Exclude<TileType, 'castle'>, number> = {
  straight: 30,
  turn: 30,
  serpent: 20,
  fork: 12,
  crossroads: 3,
};

export interface DecorDef {
  readonly name: string;
  /** Chance per terrain cell (checked in this order, first hit wins). */
  readonly chance: number;
  readonly blocking: boolean;
  /** Gold to clear it (cut the tree…). Absent = cannot be removed. */
  readonly clearCost?: number;
}

export const DECOR: Record<DecorId, DecorDef> = {
  tree: { name: 'Arbre', chance: 0.09, blocking: true, clearCost: 30 },
  boulder: { name: 'Rocher', chance: 0.035, blocking: true },
  grave: { name: 'Pierre tombale', chance: 0.015, blocking: true },
  flowers: { name: 'Fleurs', chance: 0.06, blocking: false },
};

export const DECOR_ORDER: readonly DecorId[] = ['tree', 'boulder', 'grave', 'flowers'];
