import type { RandomStream } from '../rng';
import { orientTemplate, parseTemplate } from './tile';
import { CASTLE_TILE, STRAIGHT_TILE, TURN_TILE } from './tileTemplates';
import { WorldMap } from './worldMap';

/**
 * Phase 1 map: Castle -> Straight (north) -> Turn (heading east).
 * Replaced by the procedural expansion in Phase 3.
 */
export function createFixedMap(rng: RandomStream): WorldMap {
  const map = new WorldMap(rng);
  map.placeTile(0, 0, parseTemplate(CASTLE_TILE)); // exit north
  map.placeTile(0, -1, orientTemplate(STRAIGHT_TILE, 'S')); // entry south, exit north
  map.placeTile(0, -2, orientTemplate(TURN_TILE, 'S')); // entry south, exit east
  return map;
}
