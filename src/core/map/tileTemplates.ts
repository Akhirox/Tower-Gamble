import type { TileTemplate, TileType } from './tile';

/**
 * Hand-drawn tile templates (7x7). North is the top row.
 * Rules (checked by tests):
 * - entry = middle of the SOUTH edge (except the castle tile);
 * - exits are edge midpoints; no other path cell touches an edge;
 * - the path inside a tile is a tree (no shortcut between two path cells).
 * Each template is also used mirrored (left/right), which doubles the variety.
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

export const STRAIGHT_TILES: readonly TileTemplate[] = [
  {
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
  },
  {
    id: 'straight-2',
    type: 'straight',
    rows: [
      '...#...', //
      '...#...',
      '..##...',
      '..#....',
      '..##...',
      '...#...',
      '...#...',
    ],
  },
  {
    id: 'straight-3',
    type: 'straight',
    rows: [
      '...#...', //
      '..##...',
      '..#....',
      '..###..',
      '....#..',
      '...##..',
      '...#...',
    ],
  },
];

/** Entry south, exit east (mirrored: exit west). */
export const TURN_TILES: readonly TileTemplate[] = [
  {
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
  },
  {
    id: 'turn-2',
    type: 'turn',
    rows: [
      '.......', //
      '.......',
      '.......',
      '....###',
      '...##..',
      '...#...',
      '...#...',
    ],
  },
  {
    id: 'turn-3',
    type: 'turn',
    rows: [
      '.......', //
      '.......',
      '..####.',
      '..#..##',
      '..##...',
      '...#...',
      '...#...',
    ],
  },
];

export const SERPENT_TILES: readonly TileTemplate[] = [
  {
    id: 'serpent-1',
    type: 'serpent',
    rows: [
      '...#...', //
      '.###...',
      '.#.....',
      '.#####.',
      '.....#.',
      '...###.',
      '...#...',
    ],
  },
  {
    id: 'serpent-2',
    type: 'serpent',
    rows: [
      '.......', //
      '.####..',
      '.#..#..',
      '.#..###',
      '.##....',
      '..##...',
      '...#...',
    ],
  },
  {
    id: 'serpent-3',
    type: 'serpent',
    rows: [
      '...#...', //
      '...##..',
      '....#..',
      '.####..',
      '.#.....',
      '.###...',
      '...#...',
    ],
  },
];

/** Entry south, exits north and east (mirrored: north and west). Plus a west/east tee. */
export const FORK_TILES: readonly TileTemplate[] = [
  {
    id: 'fork-1',
    type: 'fork',
    rows: [
      '...#...', //
      '...#...',
      '...#...',
      '...####',
      '...#...',
      '...#...',
      '...#...',
    ],
  },
  {
    id: 'fork-2',
    type: 'fork',
    rows: [
      '.......', //
      '.......',
      '.......',
      '#######',
      '...#...',
      '...#...',
      '...#...',
    ],
  },
  {
    id: 'fork-3',
    type: 'fork',
    rows: [
      '...#...', //
      '...#...',
      '..##...',
      '..#.###',
      '..###..',
      '...#...',
      '...#...',
    ],
  },
];

export const CROSSROADS_TILES: readonly TileTemplate[] = [
  {
    id: 'crossroads-1',
    type: 'crossroads',
    rows: [
      '...#...', //
      '...#...',
      '...#...',
      '#######',
      '...#...',
      '...#...',
      '...#...',
    ],
  },
];

export const TEMPLATES_BY_TYPE: Record<Exclude<TileType, 'castle'>, readonly TileTemplate[]> = {
  straight: STRAIGHT_TILES,
  turn: TURN_TILES,
  serpent: SERPENT_TILES,
  fork: FORK_TILES,
  crossroads: CROSSROADS_TILES,
};

export const TILE_TEMPLATES: readonly TileTemplate[] = [
  CASTLE_TILE,
  ...STRAIGHT_TILES,
  ...TURN_TILES,
  ...SERPENT_TILES,
  ...FORK_TILES,
  ...CROSSROADS_TILES,
];
