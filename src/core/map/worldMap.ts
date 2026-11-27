import { MAP } from '../../data/map';
import type { RandomStream } from '../rng';
import { cellKey, isPathKind, type GridCell, type GridPoint } from './grid';
import { generateTileTerrain } from './terrain';
import { DIR_VECTORS, DIRS, edgeMidpoint, type Dir, type TileLayout } from './tile';

export interface PlacedTile {
  /** Tile coordinates (a tile spans tileSize cells). */
  readonly tx: number;
  readonly tz: number;
  readonly layout: TileLayout;
}

/** An exit with no tile behind it yet: enemies spawn here (orc portal). */
export interface OpenExit {
  readonly tile: PlacedTile;
  readonly dir: Dir;
  /** Path cell on the tile edge. */
  readonly cell: GridPoint;
}

export interface MapBounds {
  readonly minX: number;
  readonly maxX: number;
  readonly minZ: number;
  readonly maxZ: number;
}

/**
 * The world: a set of tiles on a tile grid, flattened into a sparse cell grid.
 * Tiles form a tree, so each path cell has exactly one "next" cell toward the castle
 * and enemies simply follow that chain (no pathfinding).
 */
export class WorldMap {
  private readonly tiles = new Map<string, PlacedTile>();
  private readonly cells = new Map<string, GridCell>();
  private readonly next = new Map<string, GridPoint | null>();
  private _castle: GridPoint | null = null;

  constructor(private readonly rng: RandomStream) {}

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

  hasTile(tx: number, tz: number): boolean {
    return this.tiles.has(cellKey(tx, tz));
  }

  getCell(x: number, z: number): GridCell | undefined {
    return this.cells.get(cellKey(x, z));
  }

  /** Next path cell toward the castle; null on the castle itself; undefined if not a path. */
  nextOf(x: number, z: number): GridPoint | null | undefined {
    return this.next.get(cellKey(x, z));
  }

  placeTile(tx: number, tz: number, layout: TileLayout): PlacedTile {
    const key = cellKey(tx, tz);
    if (this.tiles.has(key)) throw new Error(`Tile slot ${key} is already used`);
    const tile: PlacedTile = { tx, tz, layout };
    this.tiles.set(key, tile);

    const ox = tx * MAP.tileSize;
    const oz = tz * MAP.tileSize;
    for (const c of generateTileTerrain(layout, this.rng)) {
      const cell: GridCell = { x: ox + c.x, z: oz + c.z, h: c.h, kind: c.kind };
      this.cells.set(cellKey(cell.x, cell.z), cell);
      if (cell.kind === 'castle') this._castle = { x: cell.x, z: cell.z };
    }
    this.rebuildPathTree();
    return tile;
  }

  openExits(): OpenExit[] {
    const out: OpenExit[] = [];
    for (const tile of this.tiles.values()) {
      for (const dir of tile.layout.exits) {
        const v = DIR_VECTORS[dir];
        if (this.hasTile(tile.tx + v.dx, tile.tz + v.dz)) continue;
        const mid = edgeMidpoint(dir);
        out.push({
          tile,
          dir,
          cell: { x: tile.tx * MAP.tileSize + mid.x, z: tile.tz * MAP.tileSize + mid.z },
        });
      }
    }
    return out;
  }

  /** Cells from `start` to the castle (both included), following the "next" chain. */
  routeFrom(start: GridPoint): GridPoint[] {
    const route: GridPoint[] = [];
    let current: GridPoint | null | undefined = start;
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
