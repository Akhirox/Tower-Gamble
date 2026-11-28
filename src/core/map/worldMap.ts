import { MAP } from '../../data/map';
import { PROMONTORY_HEIGHT, type FeatureId, type Rarity } from '../../data/tiles';
import type { RandomStream } from '../rng';
import { cellKey, isPathKind, type GridCell, type GridPoint } from './grid';
import { generateTileTerrain, type DecorTable } from './terrain';
import {
  DIR_VECTORS,
  DIRS,
  edgeMidpoint,
  OPPOSITE,
  orientTemplate,
  type Dir,
  type TileLayout,
  type TileTemplate,
} from './tile';

export interface TileSlot {
  readonly tx: number;
  readonly tz: number;
}

/** What the tile deck decided about a tile (rarity, features, curse). */
export interface TileMeta {
  readonly rarity: Rarity;
  readonly features: readonly FeatureId[];
  readonly cursed: boolean;
  readonly mystery: boolean;
}

export const PLAIN_TILE: TileMeta = {
  rarity: 'common',
  features: [],
  cursed: false,
  mystery: false,
};

export interface PlacedTile extends TileSlot {
  readonly layout: TileLayout;
  /** Order of placement (0 = castle). */
  readonly index: number;
  readonly meta: TileMeta;
}

/**
 * An exit of a placed tile that no tile has been connected to. Enemies spawn here
 * (orc portal). If no tile can ever be placed on it, it is a dead end (cul-de-sac).
 */
export interface MapExit {
  readonly tile: PlacedTile;
  readonly dir: Dir;
  /** Path cell on the tile edge. */
  readonly cell: GridPoint;
  /** Tile slot in front of the exit. */
  readonly slot: TileSlot;
}

export interface MapBounds {
  readonly minX: number;
  readonly maxX: number;
  readonly minZ: number;
  readonly maxZ: number;
}

const slotKey = (tx: number, tz: number) => `${tx},${tz}`;
const exitKey = (tx: number, tz: number, dir: Dir) => `${tx},${tz},${dir}`;

/**
 * The world: tiles on a tile grid, flattened into a sparse cell grid.
 * Tiles always connect entry-to-exit, so the tiles form a tree: each path cell has exactly
 * one "next" cell toward the castle and enemies simply follow that chain (no pathfinding).
 */
export class WorldMap {
  private readonly tiles = new Map<string, PlacedTile>();
  private readonly cells = new Map<string, GridCell>();
  private readonly next = new Map<string, GridPoint | null>();
  /** Exits that already have a child tile. */
  private readonly connected = new Set<string>();
  private _castle: GridPoint | null = null;

  constructor(
    private readonly rng: RandomStream,
    /** Decor of the biome (plains by default). */
    private readonly decorTable?: DecorTable,
  ) {}

  get castle(): GridPoint {
    if (!this._castle) throw new Error('No castle tile placed');
    return this._castle;
  }

  get tileList(): readonly PlacedTile[] {
    return [...this.tiles.values()];
  }

  get cellList(): readonly GridCell[] {
    return [...this.cells.values()];
  }

  tileAt(tx: number, tz: number): PlacedTile | undefined {
    return this.tiles.get(slotKey(tx, tz));
  }

  /** The tile a cell belongs to. */
  tileOfCell(x: number, z: number): PlacedTile | undefined {
    return this.tileAt(Math.floor(x / MAP.tileSize), Math.floor(z / MAP.tileSize));
  }

  hasTile(tx: number, tz: number): boolean {
    return this.tiles.has(slotKey(tx, tz));
  }

  getCell(x: number, z: number): GridCell | undefined {
    return this.cells.get(cellKey(x, z));
  }

  /** Removes the decor of a cell. Returns the new cell, or undefined if there was none. */
  removeDecor(x: number, z: number): GridCell | undefined {
    const key = cellKey(x, z);
    const cell = this.cells.get(key);
    if (!cell?.decor) return undefined;
    const cleared: GridCell = { x: cell.x, z: cell.z, h: cell.h, kind: cell.kind };
    this.cells.set(key, cleared);
    return cleared;
  }

  /** Next path cell toward the castle; null on the castle itself; undefined if not a path. */
  nextOf(x: number, z: number): GridPoint | null | undefined {
    return this.next.get(cellKey(x, z));
  }

  /** Places the castle tile (first tile, at slot 0,0). */
  placeCastle(layout: TileLayout): PlacedTile {
    if (this.tiles.size > 0) throw new Error('The castle must be the first tile');
    return this.addTile(0, 0, layout, PLAIN_TILE);
  }

  /** Every exit without a child tile, in placement order. These are the portals. */
  openExits(): MapExit[] {
    const out: MapExit[] = [];
    for (const tile of this.tiles.values()) {
      for (const dir of DIRS) {
        if (!tile.layout.exits.includes(dir)) continue;
        if (this.connected.has(exitKey(tile.tx, tile.tz, dir))) continue;
        const v = DIR_VECTORS[dir];
        const mid = edgeMidpoint(dir);
        out.push({
          tile,
          dir,
          cell: { x: tile.tx * MAP.tileSize + mid.x, z: tile.tz * MAP.tileSize + mid.z },
          slot: { tx: tile.tx + v.dx, tz: tile.tz + v.dz },
        });
      }
    }
    return out;
  }

  /**
   * A layout fits on an exit when its entry faces the exit, the slot is free, and each of
   * its own exits opens onto a free slot.
   */
  canPlace(exit: MapExit, layout: TileLayout): boolean {
    if (this.connected.has(exitKey(exit.tile.tx, exit.tile.tz, exit.dir))) return false;
    if (layout.entry !== OPPOSITE[exit.dir]) return false;
    if (this.hasTile(exit.slot.tx, exit.slot.tz)) return false;
    for (const d of layout.exits) {
      const v = DIR_VECTORS[d];
      if (this.hasTile(exit.slot.tx + v.dx, exit.slot.tz + v.dz)) return false;
    }
    return true;
  }

  /** Every valid layout of these templates on this exit (each template plain and mirrored). */
  validLayouts(exit: MapExit, templates: readonly TileTemplate[]): TileLayout[] {
    const out: TileLayout[] = [];
    for (const t of templates) {
      for (const mirrored of [false, true]) {
        const layout = orientTemplate(t, OPPOSITE[exit.dir], mirrored);
        if (this.canPlace(exit, layout)) out.push(layout);
      }
    }
    return out;
  }

  /** Open exits where at least one of the templates fits. The others are dead ends. */
  expandableExits(templates: readonly TileTemplate[]): MapExit[] {
    return this.openExits().filter((e) => this.validLayouts(e, templates).length > 0);
  }

  /** Connects a new tile to an open exit. Throws if it does not fit. */
  placeOnExit(exit: MapExit, layout: TileLayout, meta: TileMeta = PLAIN_TILE): PlacedTile {
    if (!this.canPlace(exit, layout)) {
      throw new Error(`Tile ${layout.templateId} does not fit on exit ${exit.dir}`);
    }
    this.connected.add(exitKey(exit.tile.tx, exit.tile.tz, exit.dir));
    return this.addTile(exit.slot.tx, exit.slot.tz, layout, meta);
  }

  /** Cells from `start` to the castle (both included), following the "next" chain. */
  routeFrom(start: GridPoint): GridPoint[] {
    const route: GridPoint[] = [];
    let current: GridPoint | null | undefined = { x: start.x, z: start.z };
    const limit = this.cells.size + 1;
    while (current) {
      route.push(current);
      if (route.length > limit) throw new Error('Path loop detected');
      current = this.next.get(cellKey(current.x, current.z));
    }
    if (current === undefined) throw new Error(`No path from ${cellKey(start.x, start.z)}`);
    return route;
  }

  bounds(): MapBounds {
    let minX = Infinity;
    let maxX = -Infinity;
    let minZ = Infinity;
    let maxZ = -Infinity;
    for (const c of this.cells.values()) {
      minX = Math.min(minX, c.x);
      maxX = Math.max(maxX, c.x);
      minZ = Math.min(minZ, c.z);
      maxZ = Math.max(maxZ, c.z);
    }
    return { minX, maxX, minZ, maxZ };
  }

  /** Exits already connected to a child tile (save: see core/save.ts). */
  get connectedExits(): readonly string[] {
    return [...this.connected];
  }

  /**
   * Rebuilds a saved map as it was: tiles (in placement order), cells (with their decor,
   * features and cleared trees) and connected exits. Draws nothing from the RNG.
   */
  static restore(
    rng: RandomStream,
    decorTable: DecorTable | undefined,
    tiles: readonly PlacedTile[],
    cells: readonly GridCell[],
    connected: readonly string[],
  ): WorldMap {
    const map = new WorldMap(rng, decorTable);
    for (const tile of [...tiles].sort((a, b) => a.index - b.index)) {
      map.tiles.set(slotKey(tile.tx, tile.tz), tile);
    }
    for (const cell of cells) {
      map.cells.set(cellKey(cell.x, cell.z), cell);
      if (cell.kind === 'castle') map._castle = { x: cell.x, z: cell.z };
    }
    for (const key of connected) map.connected.add(key);
    map.rebuildPathTree();
    return map;
  }

  private addTile(tx: number, tz: number, layout: TileLayout, meta: TileMeta): PlacedTile {
    const key = slotKey(tx, tz);
    if (this.tiles.has(key)) throw new Error(`Tile slot ${key} is already used`);
    const tile: PlacedTile = { tx, tz, layout, index: this.tiles.size, meta };
    this.tiles.set(key, tile);

    const ox = tx * MAP.tileSize;
    const oz = tz * MAP.tileSize;
    for (const c of generateTileTerrain(layout, this.rng, this.decorTable)) {
      const cell: GridCell = { ...c, x: ox + c.x, z: oz + c.z };
      this.cells.set(cellKey(cell.x, cell.z), cell);
      if (cell.kind === 'castle') this._castle = { x: cell.x, z: cell.z };
    }
    this.applyFeatures(tile);
    this.rebuildPathTree();
    return tile;
  }

  /**
   * Puts the tile's special features on distinct random terrain cells (decor removed).
   * A promontory raises its cell to PROMONTORY_HEIGHT.
   */
  private applyFeatures(tile: PlacedTile): void {
    if (tile.meta.features.length === 0) return;
    const size = MAP.tileSize;
    const candidates: GridCell[] = [];
    for (let z = 0; z < size; z++) {
      for (let x = 0; x < size; x++) {
        const cell = this.cells.get(cellKey(tile.tx * size + x, tile.tz * size + z));
        if (cell && !isPathKind(cell.kind)) candidates.push(cell);
      }
    }
    for (const feature of tile.meta.features) {
      if (candidates.length === 0) return;
      const index = this.rng.int(0, candidates.length - 1);
      const cell = candidates.splice(index, 1)[0] as GridCell;
      const promontory = feature === 'promontory';
      const h = promontory ? PROMONTORY_HEIGHT : cell.h;
      this.cells.set(cellKey(cell.x, cell.z), {
        x: cell.x,
        z: cell.z,
        h,
        kind: promontory ? 'rock' : cell.kind,
        feature,
      });
    }
  }

  /** Breadth-first search from the castle over path cells. */
  private rebuildPathTree(): void {
    this.next.clear();
    if (!this._castle) return;
    const start = this._castle;
    this.next.set(cellKey(start.x, start.z), null);
    const queue: GridPoint[] = [start];
    for (let i = 0; i < queue.length; i++) {
      const p = queue[i] as GridPoint;
      for (const d of DIRS) {
        const v = DIR_VECTORS[d];
        const n = { x: p.x + v.dx, z: p.z + v.dz };
        const key = cellKey(n.x, n.z);
        const cell = this.cells.get(key);
        if (!cell || !isPathKind(cell.kind) || this.next.has(key)) continue;
        this.next.set(key, p);
        queue.push(n);
      }
    }
  }
}
