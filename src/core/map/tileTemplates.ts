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
export const TURN_RIGHT_TILE: TileTemplate = {
  id: 'turn-right-1',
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

/** Entry south, exit west. (Phase 3 will generate it by mirroring instead.) */
export const TURN_LEFT_TILE: TileTemplate = {
  id: 'turn-left-1',
  type: 'turn',
  rows: [
    '.......', //
    '.......',
    '.......',
    '####...',
    '...#...',
    '...#...',
    '...#...',
  ],
};

export const TILE_TEMPLATES: readonly TileTemplate[] = [
  CASTLE_TILE,
  STRAIGHT_TILE,
  TURN_RIGHT_TILE,
  TURN_LEFT_TILE,
];
