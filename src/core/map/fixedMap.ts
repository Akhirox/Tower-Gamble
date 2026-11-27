import type { RandomStream } from '../rng';
import { orientTemplate, parseTemplate } from './tile';
import { CASTLE_TILE, STRAIGHT_TILE, TURN_LEFT_TILE, TURN_RIGHT_TILE } from './tileTemplates';
import { WorldMap } from './worldMap';

/**
 * Hand-placed map used until the procedural expansion (Phase 3).
 * Castle -> north -> turn east -> east -> turn north -> north (portal).
 */
export function createFixedMap(rng: RandomStream): WorldMap {
  const map = new WorldMap(rng);
  map.placeTile(0, 0, parseTemplate(CASTLE_TILE)); // exit N
  map.placeTile(0, -1, orientTemplate(STRAIGHT_TILE, 'S')); // S -> N
  map.placeTile(0, -2, orientTemplate(TURN_RIGHT_TILE, 'S')); // S -> E
  map.placeTile(1, -2, orientTemplate(STRAIGHT_TILE, 'W')); // W -> E
  map.placeTile(2, -2, orientTemplate(TURN_LEFT_TILE, 'W')); // W -> N
  map.placeTile(2, -3, orientTemplate(STRAIGHT_TILE, 'S')); // S -> N (portal)
  return map;
}
