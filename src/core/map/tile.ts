import { MAP, type TileType } from '../../data/map';

export type { TileType };

/** Cardinal directions in grid space: N = -z, E = +x, S = +z, W = -x. */
export type Dir = 'N' | 'E' | 'S' | 'W';

export const DIRS: readonly Dir[] = ['N', 'E', 'S', 'W'];

export const DIR_VECTORS: Record<Dir, { readonly dx: number; readonly dz: number }> = {
  N: { dx: 0, dz: -1 },
  E: { dx: 1, dz: 0 },
  S: { dx: 0, dz: 1 },
  W: { dx: -1, dz: 0 },
};

export const OPPOSITE: Record<Dir, Dir> = { N: 'S', E: 'W', S: 'N', W: 'E' };

/** Rotates a direction clockwise by a number of quarter turns. */
export function rotateDir(dir: Dir, quarterTurns: number): Dir {
  const i = DIRS.indexOf(dir);
  return DIRS[(((i + quarterTurns) % 4) + 4) % 4] as Dir;
}

/** Mirror left/right (x axis flipped): E <-> W. */
export function mirrorDir(dir: Dir): Dir {
  return dir === 'E' ? 'W' : dir === 'W' ? 'E' : dir;
}

export type TileCellKind = 'terrain' | 'path' | 'castle';

/**
 * Hand-drawn tile pattern. Rows are listed north (top) to south (bottom).
 * `#` = path, `C` = castle, `.` = terrain.
 * Convention: the ENTRY (side toward the castle) is the middle of the south edge.
 * The castle tile has no entry.
 */
export interface TileTemplate {
  readonly id: string;
  readonly type: TileType;
  readonly rows: readonly string[];
}

export interface TileCell {
  readonly x: number;
  readonly z: number;
  readonly kind: TileCellKind;
}

/** A template after parsing, mirroring and rotation: local cells plus connection sides. */
export interface TileLayout {
  readonly templateId: string;
  readonly type: TileType;
  readonly rotation: number;
  readonly mirrored: boolean;
  readonly cells: readonly TileCell[];
  /** Side connected to the existing path (toward the castle). Null for the castle tile. */
  readonly entry: Dir | null;
  readonly exits: readonly Dir[];
}

const MID = (MAP.tileSize - 1) / 2;

/** Local coordinates of the middle cell of an edge. */
export function edgeMidpoint(dir: Dir): { x: number; z: number } {
  const last = MAP.tileSize - 1;
  switch (dir) {
    case 'N':
      return { x: MID, z: 0 };
    case 'S':
      return { x: MID, z: last };
    case 'E':
      return { x: last, z: MID };
    case 'W':
      return { x: 0, z: MID };
  }
}

function sortCells(cells: TileCell[]): TileCell[] {
  return cells.sort((a, b) => a.z - b.z || a.x - b.x);
}

export function parseTemplate(template: TileTemplate): TileLayout {
  const size = MAP.tileSize;
  if (template.rows.length !== size) {
    throw new Error(`Template ${template.id}: expected ${size} rows`);
  }
  const cells: TileCell[] = [];
  template.rows.forEach((row, z) => {
    if (row.length !== size)
      throw new Error(`Template ${template.id}: row ${z} must be ${size} wide`);
    for (let x = 0; x < size; x++) {
      const ch = row[x];
      const kind: TileCellKind = ch === '#' ? 'path' : ch === 'C' ? 'castle' : 'terrain';
      cells.push({ x, z, kind });
    }
  });

  const isPathAt = (p: { x: number; z: number }) => cells[p.z * size + p.x]?.kind === 'path';
  const entry: Dir | null = template.type === 'castle' ? null : 'S';
  if (entry && !isPathAt(edgeMidpoint(entry))) {
    throw new Error(`Template ${template.id}: no path at the south entry`);
  }
  const exits = DIRS.filter((d) => d !== entry && isPathAt(edgeMidpoint(d)));
  return {
    templateId: template.id,
    type: template.type,
    rotation: 0,
    mirrored: false,
    cells,
    entry,
    exits,
  };
}

/** Mirrors a layout left/right: local x -> size-1-x. */
export function mirrorLayout(layout: TileLayout): TileLayout {
  const last = MAP.tileSize - 1;
  return {
    ...layout,
    mirrored: !layout.mirrored,
    cells: sortCells(layout.cells.map((c) => ({ x: last - c.x, z: c.z, kind: c.kind }))),
    entry: layout.entry ? mirrorDir(layout.entry) : null,
    exits: layout.exits.map(mirrorDir),
  };
}

/** Rotates a layout clockwise by quarter turns: local (x, z) -> (size-1-z, x) per turn. */
export function rotateLayout(layout: TileLayout, quarterTurns: number): TileLayout {
  const turns = ((quarterTurns % 4) + 4) % 4;
  const last = MAP.tileSize - 1;
  let cells = layout.cells;
  for (let t = 0; t < turns; t++) {
    cells = cells.map((c) => ({ x: last - c.z, z: c.x, kind: c.kind }));
  }
  return {
    ...layout,
    rotation: (layout.rotation + turns) % 4,
    cells: sortCells([...cells]),
    entry: layout.entry ? rotateDir(layout.entry, turns) : null,
    exits: layout.exits.map((d) => rotateDir(d, turns)),
  };
}

/**
 * Layout of a template (optionally mirrored first) rotated so its entry faces `entrySide`.
 */
export function orientTemplate(
  template: TileTemplate,
  entrySide: Dir,
  mirrored = false,
): TileLayout {
  const base = mirrored ? mirrorLayout(parseTemplate(template)) : parseTemplate(template);
  const turns = (DIRS.indexOf(entrySide) - DIRS.indexOf('S') + 4) % 4;
  return rotateLayout(base, turns);
}
