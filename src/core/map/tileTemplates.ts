import type { TileTemplate } from './tile';

/**
 * Hand-drawn tile templates (7x7). North is the top row.
 * Entry = middle of the SOUTH edge (except the castle tile).
 * Rule: path cells only touch the previous and next cell of the path (no shortcuts).
 */

export const CASTLE_TILE: TileTemplate = {
  id: 'castle',
  type: 'castle',
  rows: [
    '...#...', //
    '...#...',
    '...#...',
    '...C...',
    '.......',
    '.......',
    '.......',
  ],
};

export const STRAIGHT_TILE: TileTemplate = {
  id: 'straight-1',
  type: 'straight',
  rows: [
    '...#...', //
    '...#...',
    '...#...',
    '...#...',
    '...#...',
    '...#...',
    '...#...',
  ],
};

/** Entry south, exit east. */
export const TURN_TILE: TileTemplate = {
  id: 'turn-1',
  type: 'turn',
  rows: [
    '.......', //
    '.......',
    '.......',
    '...####',
    '...#...',
    '...#...',
    '...#...',
  ],
};

export const TILE_TEMPLATES: readonly TileTemplate[] = [CASTLE_TILE, STRAIGHT_TILE, TURN_TILE];
