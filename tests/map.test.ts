import { describe, expect, it } from 'vitest';
import { createFixedMap } from '../src/core/map/fixedMap';
import { cellKey, isPathKind } from '../src/core/map/grid';
import {
  DIR_VECTORS,
  edgeMidpoint,
  parseTemplate,
  rotateLayout,
  type TileLayout,
} from '../src/core/map/tile';
import { TILE_TEMPLATES } from '../src/core/map/tileTemplates';
import { RandomStream } from '../src/core/rng';
import { MAP } from '../src/data/map';

const pathAt = (layout: TileLayout, x: number, z: number) =>
  layout.cells.some((c) => c.x === x && c.z === z && c.kind !== 'terrain');

describe('tiles', () => {
  it('every rotation keeps entry and exits on edge midpoints', () => {
    for (const t of TILE_TEMPLATES) {
      for (let r = 0; r < 4; r++) {
        const layout = rotateLayout(parseTemplate(t), r);
        expect(layout.cells).toHaveLength(MAP.tileSize * MAP.tileSize);
        const sides = [...layout.exits, ...(layout.entry ? [layout.entry] : [])];
        for (const d of sides) {
          const m = edgeMidpoint(d);
          expect(pathAt(layout, m.x, m.z), `${t.id} r${r} side ${d}`).toBe(true);
        }
      }
    }
  });

  it('path cells only touch their path neighbours (no shortcuts)', () => {
    for (const t of TILE_TEMPLATES) {
      const layout = parseTemplate(t);
      for (const c of layout.cells) {
        if (c.kind === 'terrain') continue;
        const n = Object.values(DIR_VECTORS).filter((v) => pathAt(layout, c.x + v.dx, c.z + v.dz));
        expect(n.length, `${t.id} at ${c.x},${c.z}`).toBeLessThanOrEqual(2);
      }
    }
  });

  it('four rotations bring a layout back to itself', () => {
    for (const t of TILE_TEMPLATES) {
      const base = parseTemplate(t);
      const back = rotateLayout(base, 4);
      expect(back.cells).toEqual(base.cells);
      expect(back.exits).toEqual(base.exits);
    }
  });
});

describe('fixed map (Phase 1)', () => {
  it('has 3 tiles and a single portal', () => {
    const map = createFixedMap(new RandomStream(1));
    expect(map.tileList).toHaveLength(3);
    expect(map.openExits()).toHaveLength(1);
  });

  it('every path cell leads to the castle', () => {
    const map = createFixedMap(new RandomStream(2));
    for (const c of map.cellList) {
      if (!isPathKind(c.kind)) continue;
      const end = map.routeFrom({ x: c.x, z: c.z }).at(-1)!;
      expect({ x: end.x, z: end.z }).toEqual(map.castle);
    }
  });

  it('the route from the portal is continuous and covers every path cell', () => {
    const map = createFixedMap(new RandomStream(3));
    const portal = map.openExits()[0]!.cell;
    const route = map.routeFrom(portal);
    for (let i = 1; i < route.length; i++) {
      const a = route[i - 1]!;
      const b = route[i]!;
      expect(Math.abs(a.x - b.x) + Math.abs(a.z - b.z)).toBe(1);
    }
    const pathCells = map.cellList.filter((c) => isPathKind(c.kind)).length;
    expect(new Set(route.map((p) => cellKey(p.x, p.z))).size).toBe(pathCells);
    expect(route.length).toBeGreaterThanOrEqual(15);
  });

  it('is reproducible from the seed', () => {
    const a = createFixedMap(new RandomStream(9)).cellList;
    const b = createFixedMap(new RandomStream(9)).cellList;
    expect(a).toEqual(b);
  });

  it('path cells are at height 0', () => {
    const map = createFixedMap(new RandomStream(4));
    for (const c of map.cellList) if (isPathKind(c.kind)) expect(c.h).toBe(0);
  });
});
