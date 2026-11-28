import * as THREE from 'three';
import { BLOCK_SIDE, PIXEL_TEX } from '../data/terrainLook';

/**
 * Tiny procedural pixel-art textures (generated at runtime, no image files).
 *
 * Every texture is mostly greyscale detail ("luminance") meant to be multiplied by the
 * material / instance colour, so the biome palettes keep driving the hues. Block side
 * textures also carry a tint mask in the green channel (see {@link TextureId}):
 * red = luminance, green = 1 where the instance colour applies (grass fringe, path lip),
 * 0 where the dirt colour applies.
 *
 * Textures are cached and shared by every view (a handful of 16x16 canvases): they are
 * never disposed, so materials that use them must not dispose them either.
 */
export type TextureId =
  | 'grassTop'
  | 'grassSide'
  | 'pathTop'
  | 'pathSide'
  | 'rockTop'
  | 'rockSide'
  | 'bark'
  | 'leaves'
  | 'stone'
  | 'planks'
  | 'lava'
  | 'water'
  | 'speckle';

export interface PixelTexture {
  readonly texture: THREE.CanvasTexture;
  /**
   * Brightness compensation: 1 / mean linear luminance. Multiply the material colour by it
   * so a textured surface keeps the same average brightness as the old flat colour.
   */
  readonly gain: number;
}

/** Number of rows (from the top) of the side textures that hold the fringe band. */
export const SIDE_FRINGE_ROWS: Readonly<Record<'grass' | 'path' | 'rock', number>> = {
  grass: BLOCK_SIDE.grassRows + BLOCK_SIDE.grassDrip + 1,
  path: BLOCK_SIDE.pathRows + 1,
  rock: 0,
};

const N = PIXEL_TEX.size;

/** Pixel buffers being painted: luminance (sRGB 0..1) and tint mask (0..1). */
interface Canvas {
  readonly lum: Float32Array;
  readonly mask: Float32Array;
  readonly rng: () => number;
}

const wrap = (v: number): number => ((v % N) + N) % N;
const idx = (x: number, y: number): number => wrap(y) * N + wrap(x);

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Symmetric noise in [-amp, amp]. */
const jitter = (c: Canvas, amp: number): number => (c.rng() * 2 - 1) * amp;
const randInt = (c: Canvas, n: number): number => Math.floor(c.rng() * n);

function set(c: Canvas, x: number, y: number, lum: number, mask?: number): void {
  const i = idx(x, y);
  c.lum[i] = lum;
  if (mask !== undefined) c.mask[i] = mask;
}

function get(c: Canvas, x: number, y: number): number {
  return c.lum[idx(x, y)] ?? 0;
}

function fill(c: Canvas, base: number, amp: number, rows: [number, number] = [0, N]): void {
  for (let y = rows[0]; y < rows[1]; y++) {
    for (let x = 0; x < N; x++) set(c, x, y, base + jitter(c, amp));
  }
}

/** Tileable Worley noise: nearest seed id and the gap to the second nearest (pixels). */
function worley(
  points: readonly (readonly [number, number])[],
  x: number,
  y: number,
): { id: number; edge: number } {
  let d1 = Infinity;
  let d2 = Infinity;
  let id = 0;
  points.forEach(([px, py], i) => {
    let dx = Math.abs(x + 0.5 - px);
    let dy = Math.abs(y + 0.5 - py);
    dx = Math.min(dx, N - dx);
    dy = Math.min(dy, N - dy);
    const d = Math.hypot(dx, dy);
    if (d < d1) {
      d2 = d1;
      d1 = d;
      id = i;
    } else if (d < d2) d2 = d;
  });
  return { id, edge: d2 - d1 };
}

/** Seeds on a jittered grid (k x k), so the cells have a regular-ish size. */
function jitteredPoints(c: Canvas, k: number, amount: number): [number, number][] {
  const step = N / k;
  const pts: [number, number][] = [];
  for (let gy = 0; gy < k; gy++) {
    for (let gx = 0; gx < k; gx++) {
      pts.push([
        (gx + 0.5 + jitter(c, amount)) * step,
        (gy + 0.5 + jitter(c, amount)) * step + (gx % 2) * step * 0.5,
      ]);
    }
  }
  return pts;
}

/** Plates separated by thin lines (cobbles, stone facets, lava crust). */
function cells(
  c: Canvas,
  k: number,
  plate: (id: number) => number,
  line: number,
  lineWidth: number,
): boolean[] {
  const pts = jitteredPoints(c, k, 0.3);
  const shades = pts.map(() => c.rng());
  const isLine: boolean[] = [];
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      const w = worley(pts, x, y);
      const onLine = w.edge < lineWidth;
      isLine[idx(x, y)] = onLine;
      set(c, x, y, onLine ? line + jitter(c, 0.02) : plate(shades[w.id] ?? 0) + jitter(c, 0.02));
    }
  }
  return isLine;
}

/** Pixel-art bevel: plates lighter under a line above them, darker above a line below. */
function bevel(c: Canvas, isLine: readonly boolean[], light: number, dark: number): void {
  const out = Float32Array.from(c.lum);
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      if (isLine[idx(x, y)]) continue;
      if (isLine[idx(x, y + 1)]) out[idx(x, y)] = (out[idx(x, y)] ?? 0) - dark;
      else if (isLine[idx(x, y - 1)]) out[idx(x, y)] = (out[idx(x, y)] ?? 0) + light;
    }
  }
  c.lum.set(out);
}

/**
 * Wandering dark cracks with a light lip on their right. With `wrapY` they may cross the
 * top / bottom edge (tileable tops); otherwise they stop there (side faces).
 */
function cracks(c: Canvas, count: number, length: number, wrapY: boolean): void {
  for (let i = 0; i < count; i++) {
    let x = randInt(c, N);
    let y = randInt(c, N);
    const horizontal = c.rng() < 0.5;
    for (let s = 0; s < length; s++) {
      set(c, x, y, 0.67);
      if (get(c, x + 1, y) > 0.7) set(c, x + 1, y, Math.min(1, get(c, x + 1, y) + 0.07));
      const drift = randInt(c, 3) - 1;
      if (horizontal) {
        x += 1;
        y += drift;
      } else {
        y += 1;
        x += drift;
      }
      if (!wrapY && (y < 0 || y >= N)) break;
    }
  }
}

/** Dirt (side faces): noisy brown-ish with a few pebbles, tint mask 0. */
function dirt(c: Canvas, fromRow: number): void {
  for (let y = fromRow; y < N; y++) {
    for (let x = 0; x < N; x++) set(c, x, y, 0.84 + jitter(c, 0.06), 0);
  }
  for (let i = 0; i < 6; i++) {
    const x = randInt(c, N);
    const y = fromRow + 1 + randInt(c, Math.max(1, N - fromRow - 2));
    set(c, x, y, 1, 0);
    if (y + 1 < N) set(c, x, y + 1, 0.64, 0);
  }
}

const GENERATORS: Record<TextureId, (c: Canvas) => void> = {
  grassTop(c) {
    fill(c, 0.9, 0.035);
    for (let i = 0; i < 4; i++) {
      const x = randInt(c, N);
      const y = randInt(c, N);
      for (const [dx, dy] of [
        [0, 0],
        [1, 0],
        [0, 1],
        [1, 1],
      ] as const) {
        set(c, x + dx, y + dy, 0.83 + jitter(c, 0.02));
      }
    }
    // Small blades: a light tip above a dark root.
    for (let i = 0; i < 22; i++) {
      const x = randInt(c, N);
      const y = randInt(c, N);
      set(c, x, y, 0.72);
      set(c, x, y - 1, 0.98);
    }
  },

  grassSide(c) {
    const grassRows = BLOCK_SIDE.grassRows;
    dirt(c, grassRows);
    for (let x = 0; x < N; x++) {
      const drip = randInt(c, BLOCK_SIDE.grassDrip + 1);
      const bottom = grassRows + drip; // first dirt row of this column
      for (let y = 0; y < bottom; y++) set(c, x, y, 0.88 + jitter(c, 0.05), 1);
      set(c, x, bottom - 1, 0.74, 1); // dark lower edge of the overhang
      set(c, x, bottom, 0.58, 0); // its shadow on the dirt
    }
    for (let i = 0; i < 5; i++) set(c, randInt(c, N), randInt(c, 2), 0.98, 1);
  },

  pathTop(c) {
    // Soft, light cobbles: low contrast so the enemies walking on it stand out.
    const isLine = cells(c, 3, (s) => 0.93 + s * 0.06, 0.8, 0.7);
    bevel(c, isLine, 0.03, 0.05);
  },

  pathSide(c) {
    const rows = BLOCK_SIDE.pathRows;
    dirt(c, rows);
    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < N; x++) set(c, x, y, 0.84 + jitter(c, 0.05), 1);
    }
    for (let x = 0; x < N; x++) set(c, x, rows, 0.6, 0);
  },

  rockTop(c) {
    fill(c, 0.88, 0.04);
    for (let i = 0; i < 4; i++) {
      const x = randInt(c, N);
      const y = randInt(c, N);
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) set(c, x + dx, y + dy, get(c, x + dx, y + dy) - 0.06);
      }
    }
    cracks(c, 3, 7, true);
  },

  rockSide(c) {
    fill(c, 0.86, 0.04);
    // Horizontal strata.
    for (let y = 4; y < N; y += 5) {
      for (let x = 0; x < N; x++) if (c.rng() < 0.7) set(c, x, y, 0.7 + jitter(c, 0.03));
    }
    cracks(c, 2, 6, false);
  },

  bark(c) {
    for (let x = 0; x < N; x++) {
      const col = 0.84 + jitter(c, 0.07);
      for (let y = 0; y < N; y++) set(c, x, y, col + jitter(c, 0.03));
    }
    for (let i = 0; i < 6; i++) {
      const x = randInt(c, N);
      const y = randInt(c, N);
      const len = 4 + randInt(c, 7);
      for (let s = 0; s < len; s++) set(c, x, y + s, 0.6);
    }
    for (let i = 0; i < 2; i++) {
      const x = randInt(c, N);
      const y = randInt(c, N);
      set(c, x, y, 0.55);
      set(c, x + 1, y, 0.66);
      set(c, x, y + 1, 0.66);
      set(c, x + 1, y + 1, 0.72);
    }
  },

  leaves(c) {
    fill(c, 0.86, 0.05);
    for (let i = 0; i < 24; i++) {
      const x = randInt(c, N);
      const y = randInt(c, N);
      set(c, x, y, 1);
      set(c, x + 1, y + 1, 0.66);
    }
  },

  stone(c) {
    const isLine = cells(c, 2, (s) => 0.86 + s * 0.12, 0.7, 0.7);
    bevel(c, isLine, 0.05, 0.08);
  },

  planks(c) {
    for (let x = 0; x < N; x++) {
      const band = x % 4;
      for (let y = 0; y < N; y++) {
        const lum = band === 0 ? 0.6 : band === 1 ? 0.96 : 0.84 + jitter(c, 0.04);
        set(c, x, y, lum);
      }
    }
    for (let i = 0; i < 8; i++) {
      const x = randInt(c, N);
      if (x % 4 === 0) continue;
      const y = randInt(c, N);
      for (let s = 0; s < 3; s++) set(c, x, y + s, 0.74);
    }
  },

  lava(c) {
    // Dark crust plates separated by bright molten channels.
    const isLine = cells(c, 3, (s) => 0.56 + s * 0.1, 1, 1.2);
    for (let y = 0; y < N; y++) {
      for (let x = 0; x < N; x++) {
        if (isLine[idx(x, y)]) continue;
        const near = isLine[idx(x + 1, y)] || isLine[idx(x - 1, y)] || isLine[idx(x, y + 1)];
        if (near) set(c, x, y, 0.84);
      }
    }
  },

  water(c) {
    fill(c, 0.8, 0.03);
    for (let i = 0; i < 7; i++) {
      const x = randInt(c, N);
      const y = randInt(c, N);
      const len = 3 + randInt(c, 2);
      set(c, x - 1, y, 0.9);
      for (let s = 0; s < len; s++) set(c, x + s, y, 1);
      set(c, x + len, y, 0.9);
    }
    for (let i = 0; i < 8; i++) set(c, randInt(c, N), randInt(c, N), 0.62);
  },

  speckle(c) {
    fill(c, 0.88, 0.06);
    for (let i = 0; i < 10; i++) set(c, randInt(c, N), randInt(c, N), 0.7);
    for (let i = 0; i < 8; i++) set(c, randInt(c, N), randInt(c, N), 1);
  },
};

const IDS = Object.keys(GENERATORS) as TextureId[];
const cache = new Map<TextureId, PixelTexture>();

function srgbToLinear(v: number): number {
  return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
}

function build(id: TextureId): PixelTexture {
  const c: Canvas = {
    lum: new Float32Array(N * N),
    mask: new Float32Array(N * N).fill(1),
    rng: mulberry32(PIXEL_TEX.seed + IDS.indexOf(id) * 7919),
  };
  GENERATORS[id](c);

  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = N;
  const ctx = canvas.getContext('2d');
  const image = new ImageData(N, N);
  let sum = 0;
  for (let i = 0; i < N * N; i++) {
    const lum = THREE.MathUtils.clamp(c.lum[i] ?? 0, 0, 1);
    const mask = c.mask[i] ?? 1;
    // Side textures (with a mask) store it in green; the others are plain grey.
    const isSide = id.endsWith('Side');
    image.data[i * 4] = Math.round(lum * 255);
    image.data[i * 4 + 1] = Math.round((isSide ? mask : lum) * 255);
    image.data[i * 4 + 2] = Math.round(lum * 255);
    image.data[i * 4 + 3] = 255;
    sum += srgbToLinear(lum);
  }
  ctx?.putImageData(image, 0, 0);

  const texture = new THREE.CanvasTexture(canvas);
  texture.name = `pixel:${id}`;
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.magFilter = THREE.NearestFilter;
  texture.minFilter = THREE.NearestFilter;
  texture.generateMipmaps = false;
  texture.wrapS = THREE.RepeatWrapping;
  // Side textures are sampled with v computed in the shader, always within [0, 1].
  texture.wrapT = id.endsWith('Side') ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
  texture.needsUpdate = true;
  const gain = Math.min(PIXEL_TEX.maxGain, (N * N) / Math.max(sum, 1e-3));
  return { texture, gain };
}

/** Cached pixel-art texture (created on first use, shared by every view). */
export function pixelTexture(id: TextureId): PixelTexture {
  let t = cache.get(id);
  if (!t) {
    t = build(id);
    cache.set(id, t);
  }
  return t;
}
