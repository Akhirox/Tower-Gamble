/** Map generation values (ROADMAP 3.1). */

export type TileType = 'castle' | 'straight' | 'turn' | 'serpent' | 'fork' | 'crossroads';

/** Decor placed on terrain cells. Blocking decor prevents building a tower. */
export type DecorId =
  | 'tree'
  | 'boulder'
  | 'grave'
  | 'flowers'
  | 'bog'
  | 'islet'
  | 'mist'
  | 'reeds'
  | 'lava'
  | 'rampart'
  | 'orcForge';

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
  /** Range multiplier of a tower built on this cell (islet, mist). */
  readonly rangeMult?: number;
  /** Explanation for the cell panel / tooltips. */
  readonly description?: string;
  /** Forge luck of a tower built on this cell (orc forge). */
  readonly forgeLuck?: number;
  /** Burns enemies walking on a neighbouring cell (lava): damage per second. */
  readonly burnDps?: number;
}

export const DECOR: Record<DecorId, DecorDef> = {
  tree: { name: 'Arbre', chance: 0.09, blocking: true, clearCost: 30 },
  boulder: { name: 'Rocher', chance: 0.035, blocking: true },
  grave: { name: 'Pierre tombale', chance: 0.015, blocking: true },
  flowers: { name: 'Fleurs', chance: 0.06, blocking: false },
  bog: {
    name: 'Tourbière',
    chance: 0,
    blocking: true,
    description: 'Sol gorgé d’eau : impossible de construire dessus.',
  },
  islet: {
    name: 'Îlot',
    chance: 0,
    blocking: false,
    rangeMult: 1.15,
    description: 'Une tour posée sur un îlot gagne +15 % de portée.',
  },
  mist: {
    name: 'Nappe de brume',
    chance: 0,
    blocking: false,
    rangeMult: 0.85,
    description: 'Une tour posée dans la brume perd 15 % de portée.',
  },
  reeds: { name: 'Roseaux', chance: 0, blocking: false },
  lava: {
    name: 'Coulée de lave',
    chance: 0,
    blocking: true,
    burnDps: 3,
    description:
      'Brûle les ennemis qui passent à côté (3 dégâts/s). Impossible de construire dessus.',
  },
  rampart: {
    name: 'Rempart',
    chance: 0,
    blocking: false,
    rangeMult: 1.1,
    description: 'Une tour posée sur le rempart est surélevée : +10 % de portée.',
  },
  orcForge: {
    name: 'Forge orque',
    chance: 0,
    blocking: false,
    forgeLuck: 1,
    description: 'Une tour posée sur la forge orque gagne +1 point de chance de forge.',
  },
};

/** Seconds of burn given by lava each time an enemy passes next to it. */
export const LAVA_BURN_SECONDS = 1;

/** Plains decor order (each biome has its own list in data/biomes). */
export const DECOR_ORDER: readonly DecorId[] = ['tree', 'boulder', 'grave', 'flowers'];
