import { describe, expect, it } from 'vitest';
import { createStartMap, expandableExits, expandRandomly } from '../src/core/map/expansion';
import { cellKey, isPathKind } from '../src/core/map/grid';
import {
  DIR_VECTORS,
  DIRS,
  edgeMidpoint,
  mirrorLayout,
  orientTemplate,
  parseTemplate,
  rotateLayout,
  type TileLayout,
} from '../src/core/map/tile';
import { TILE_TEMPLATES } from '../src/core/map/tileTemplates';
import type { WorldMap } from '../src/core/map/worldMap';
import { RandomStream } from '../src/core/rng';
import { MAP } from '../src/data/map';

const LAST = MAP.tileSize - 1;
const isPath = (layout: TileLayout, x: number, z: number) =>
  layout.cells.some((c) => c.x === x && c.z === z && c.kind !== 'terrain');

/** All variants of every template: 4 rotations x plain/mirrored. */
function allVariants(): { id: string; layout: TileLayout }[] {
  const out: { id: string; layout: TileLayout }[] = [];
  for (const t of TILE_TEMPLATES) {
    for (const mirrored of [false, true]) {
      const base = mirrored ? mirrorLayout(parseTemplate(t)) : parseTemplate(t);
      for (let r = 0; r < 4; r++) {
        out.push({ id: `${t.id}${mirrored ? '/m' : ''} r${r}`, layout: rotateLayout(base, r) });
      }
    }
  }
  return out;
}

describe('tiles', () => {
  it('every rotation and mirror keeps entry and exits on edge midpoints', () => {
    for (const { id, layout } of allVariants()) {
      expect(layout.cells, id).toHaveLength(MAP.tileSize * MAP.tileSize);
      const sides = [...layout.exits, ...(layout.entry ? [layout.entry] : [])];
      for (const d of sides) {
        const m = edgeMidpoint(d);
        expect(isPath(layout, m.x, m.z), `${id} side ${d}`).toBe(true);
      }
      // Any path cell on an edge must be the midpoint of an entry/exit side.
      for (const c of layout.cells) {
        if (c.kind === 'terrain') continue;
        const onEdge = c.x === 0 || c.z === 0 || c.x === LAST || c.z === LAST;
        if (!onEdge) continue;
        const side = DIRS.find((d) => {
          const m = edgeMidpoint(d);
          return m.x === c.x && m.z === c.z;
        });
        expect(side && sides.includes(side), `${id} stray edge path at ${c.x},${c.z}`).toBe(true);
      }
    }
  });

  it('the path inside every template is a connected tree (no shortcuts)', () => {
    for (const t of TILE_TEMPLATES) {
      const layout = parseTemplate(t);
      const path = layout.cells.filter((c) => c.kind !== 'terrain');
      let edges = 0;
      for (const c of path) {
        if (isPath(layout, c.x + 1, c.z)) edges++;
        if (isPath(layout, c.x, c.z + 1)) edges++;
      }
      expect(edges, t.id).toBe(path.length - 1);
    }
  });

  it('templates have the exits of their type', () => {
    const expected = { castle: 1, straight: 1, turn: 1, serpent: 1, fork: 2, crossroads: 3 };
    for (const t of TILE_TEMPLATES) {
      expect(parseTemplate(t).exits.length, t.id).toBe(expected[t.type]);
    }
  });

  it('four rotations or two mirrors bring a layout back to itself', () => {
    for (const t of TILE_TEMPLATES) {
      const base = parseTemplate(t);
      expect(rotateLayout(base, 4).cells).toEqual(base.cells);
      expect(mirrorLayout(mirrorLayout(base)).cells).toEqual(base.cells);
    }
  });

  it('orienting a template points its entry the right way', () => {
    for (const t of TILE_TEMPLATES.filter((x) => x.type !== 'castle')) {
      for (const d of DIRS) {
        expect(orientTemplate(t, d).entry).toBe(d);
        expect(orientTemplate(t, d, true).entry).toBe(d);
      }
    }
  });
});

/** Checks the whole-map invariants of ROADMAP 3.1. */
function checkMap(map: WorldMap, label: string): void {
  const tiles = map.tileList;
  // No overlap: every tile slot is unique and owns exactly 49 cells.
  const slots = new Set(tiles.map((t) => `${t.tx},${t.tz}`));
  expect(slots.size, label).toBe(tiles.length);
  expect(map.cellList.length, label).toBe(tiles.length * MAP.tileSize * MAP.tileSize);

  // Every path cell reaches the castle.
  const path = map.cellList.filter((c) => isPathKind(c.kind));
  for (const c of path) {
    const end = map.routeFrom(c).at(-1)!;
    expect(`${end.x},${end.z}`, label).toBe(`${map.castle.x},${map.castle.z}`);
  }

  // No loop: the path graph has exactly (cells - 1) edges.
  const keys = new Set(path.map((c) => cellKey(c.x, c.z)));
  let edges = 0;
  for (const c of path) {
    if (keys.has(cellKey(c.x + 1, c.z))) edges++;
    if (keys.has(cellKey(c.x, c.z + 1))) edges++;
  }
  expect(edges, label).toBe(path.length - 1);

  // Each open exit is a path cell whose route is continuous.
  for (const exit of map.openExits()) {
    const route = map.routeFrom(exit.cell);
    for (let i = 1; i < route.length; i++) {
      const a = route[i - 1]!;
      const b = route[i]!;
      expect(Math.abs(a.x - b.x) + Math.abs(a.z - b.z), label).toBe(1);
    }
  }
}

describe('world map', () => {
  it('starts with the castle, a straight tile and a single portal ~10 cells away', () => {
    const map = createStartMap(new RandomStream(1));
    expect(map.tileList).toHaveLength(2);
    const portals = map.openExits();
    expect(portals).toHaveLength(1);
    const len = map.routeFrom(portals[0]!.cell).length;
    expect(len).toBeGreaterThanOrEqual(9);
    expect(len).toBeLessThanOrEqual(12);
  });

  it('100 seeds x 50 random expansions: no overlap, all paths reach the castle, no loop', () => {
    for (let seed = 1; seed <= 100; seed++) {
      const rng = new RandomStream(seed);
      const map = createStartMap(rng);
      for (let i = 0; i < 50; i++) {
        if (!expandRandomly(map, rng)) break;
      }
      checkMap(map, `seed ${seed}`);
    }
  });

  it('the same seed with the same choices builds exactly the same map', () => {
    const build = () => {
      const rng = new RandomStream(42);
      const map = createStartMap(rng);
      for (let i = 0; i < 30; i++) expandRandomly(map, rng);
      return { cells: map.cellList, tiles: map.tileList.map((t) => [t.tx, t.tz, t.layout]) };
    };
    expect(build()).toEqual(build());
  });

  it('different seeds give different maps', () => {
    const build = (seed: number) => {
      const rng = new RandomStream(seed);
      const map = createStartMap(rng);
      for (let i = 0; i < 10; i++) expandRandomly(map, rng);
      return map.tileList.map((t) => `${t.tx},${t.tz},${t.layout.templateId}`).join('|');
    };
    expect(build(1)).not.toBe(build(2));
  });

  it('refuses a tile whose exit would face an existing tile', () => {
    const map = createStartMap(new RandomStream(1));
    const exit = map.openExits()[0]!; // north of the straight tile
    const fork = TILE_TEMPLATES.find((t) => t.id === 'fork-2')!; // exits W and E
    expect(map.canPlace(exit, orientTemplate(fork, 'S'))).toBe(true);
    map.placeOnExit(exit, orientTemplate(fork, 'S'));
    // The slot just placed is now occupied: the same exit can't be used again.
    expect(map.canPlace(exit, orientTemplate(fork, 'S'))).toBe(false);
  });

  it('an exit facing an occupied slot becomes a dead end that keeps its portal', () => {
    // Grow until some open exit can no longer be expanded.
    for (let seed = 1; seed <= 200; seed++) {
      const rng = new RandomStream(seed);
      const map = createStartMap(rng);
      for (let i = 0; i < 40; i++) expandRandomly(map, rng);
      const open = map.openExits();
      const expandable = expandableExits(map);
      if (open.length > expandable.length) {
        const dead = open.find((e) => !expandable.includes(e))!;
        // The dead end is still a portal with a valid route to the castle.
        expect(map.routeFrom(dead.cell).length).toBeGreaterThan(1);
        return;
      }
    }
    throw new Error('No dead end found in 200 seeds');
  });

  it('portals are the open exits; forks add portals', () => {
    const map = createStartMap(new RandomStream(5));
    const exit = map.openExits()[0]!;
    const crossroads = TILE_TEMPLATES.find((t) => t.type === 'crossroads')!;
    map.placeOnExit(exit, orientTemplate(crossroads, 'S'));
    expect(map.openExits()).toHaveLength(3);
    for (const e of map.openExits()) {
      const v = DIR_VECTORS[e.dir];
      expect(map.hasTile(e.slot.tx, e.slot.tz)).toBe(false);
      expect(e.slot).toEqual({ tx: e.tile.tx + v.dx, tz: e.tile.tz + v.dz });
    }
  });

  it('path cells are at height 0 and never carry decor', () => {
    const rng = new RandomStream(4);
    const map = createStartMap(rng);
    for (let i = 0; i < 20; i++) expandRandomly(map, rng);
    for (const c of map.cellList) {
      if (isPathKind(c.kind)) {
        expect(c.h).toBe(0);
        expect(c.decor).toBeUndefined();
      }
    }
    expect(map.cellList.some((c) => c.decor)).toBe(true);
  });
});
