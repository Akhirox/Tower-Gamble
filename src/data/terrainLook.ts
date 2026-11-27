/**
 * Visual tuning of the textured terrain and decor (render-only, the logic never reads these).
 * Textures are tiny procedural pixel-art canvases generated at runtime (render/textures.ts):
 * mostly greyscale detail multiplied by the block / decor colour, so biomes keep their hues.
 */

/** Pixel-art texture settings. */
export const PIXEL_TEX = {
  /** Width and height of every texture, in pixels (one texture covers one cell). */
  size: 16,
  /** Seed of the texture generator (textures are identical from one run to the next). */
  seed: 0x7d1a5c,
  /** Upper bound of the brightness compensation applied to textured materials. */
  maxGain: 1.6,
} as const;

/**
 * Side faces of the blocks: a "fringe" band at the top (grass overhang, path lip) then dirt
 * or stone. Fractions are of the texture height (= one world cell), measured from the top.
 */
export const BLOCK_SIDE = {
  /** Rows of solid grass at the top of a grass block side. */
  grassRows: 4,
  /** Max extra rows of grass "drips" hanging below the fringe. */
  grassDrip: 2,
  /** Rows of path surface at the top of a path block side. */
  pathRows: 2,
} as const;

/** Dirt colour under the grass and paths, per biome. */
export const DIRT_COLORS = {
  plains: 0x7a5636,
  swamp: 0x4a3f2c,
  fortress: 0x4a3c34,
} as const;

/** Cheap ground details scattered on some cells (deterministic per cell). */
export const GROUND_DETAIL = {
  /** Chance that an empty grass cell gets a few grass tufts. */
  tuftChance: 0.45,
  /** Max tufts on a cell. */
  tuftMax: 2,
  /** Distance of the tufts from the cell centre (kept near the edges, away from towers). */
  tuftRadius: 0.36,
  /** Brightness of the tufts relative to the biome grass colour. */
  tuftShade: 0.78,
  /** Chance that a path or rock cell gets a few pebbles. */
  pebbleChance: 0.4,
  /** Max pebbles on a cell. */
  pebbleMax: 3,
  /** Spread of the pebbles around the cell centre. */
  pebbleSpread: 0.7,
  /** Pebble colour = mix(cell colour, rock colour, this) times pebbleShade. */
  pebbleRockMix: 0.5,
  pebbleShade: 0.85,
} as const;

/** Slow scrolling of the liquid textures (texture widths per second). */
export const LIQUID_SCROLL = {
  lavaU: 0.03,
  lavaV: 0.012,
  bogU: 0.015,
} as const;

/** Stacked cones of the trees: [radius, height, centre height] from bottom to top. */
export const TREE_SHAPE = {
  trunk: { radiusTop: 0.07, radiusBottom: 0.09, height: 0.32 },
  cones: [
    [0.32, 0.5, 0.55],
    [0.23, 0.44, 0.86],
  ] as readonly (readonly [number, number, number])[],
  segments: 7,
} as const;
