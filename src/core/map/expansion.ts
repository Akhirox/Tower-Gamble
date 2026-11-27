import { TILE_WEIGHTS, type TileType } from '../../data/map';
import type { RandomStream } from '../rng';
import type { DecorTable } from './terrain';
import { orientTemplate, parseTemplate } from './tile';
import { CASTLE_TILE, STRAIGHT_TILES, TEMPLATES_BY_TYPE, TILE_TEMPLATES } from './tileTemplates';
import { WorldMap, type MapExit, type PlacedTile } from './worldMap';

type ExpansionType = Exclude<TileType, 'castle'>;

const EXPANSION_TEMPLATES = TILE_TEMPLATES.filter((t) => t.type !== 'castle');

/**
 * Starting map (ROADMAP 3.1): the castle tile with one exit, plus a straight tile already
 * connected so wave 1 has a path of about 10 cells.
 */
export function createStartMap(rng: RandomStream, decor?: DecorTable): WorldMap {
  const map = new WorldMap(rng, decor);
  map.placeCastle(parseTemplate(CASTLE_TILE));
  const exit = map.openExits()[0];
  const straight = STRAIGHT_TILES[0];
  if (!exit || !straight) throw new Error('Castle tile must have one exit');
  map.placeOnExit(exit, orientTemplate(straight, 'S'));
  return map;
}

/** Open exits where some tile still fits. */
export function expandableExits(map: WorldMap): MapExit[] {
  return map.expandableExits(EXPANSION_TEMPLATES);
}

/**
 * Adds one random tile: random expandable exit, tile type drawn by weight among the types
 * that fit there, then a random fitting template/orientation. Returns null if the map can't
 * grow anymore.
 */
export function expandRandomly(map: WorldMap, rng: RandomStream): PlacedTile | null {
  const exits = expandableExits(map);
  if (exits.length === 0) return null;
  const exit = rng.pick(exits);
  const options = (Object.keys(TILE_WEIGHTS) as ExpansionType[])
    .map((type) => ({ type, layouts: map.validLayouts(exit, TEMPLATES_BY_TYPE[type]) }))
    .filter((o) => o.layouts.length > 0);
  const choice = rng.weighted(options.map((o) => ({ item: o, weight: TILE_WEIGHTS[o.type] })));
  return map.placeOnExit(exit, rng.pick(choice.layouts));
}
