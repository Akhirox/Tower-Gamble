/** Visual tuning. Render-only values (the logic never reads these). */

export const WORLD = {
  /** World units per grid cell. */
  cellSize: 1,
  /** Height of a level-0 block (its top sits at y = baseHeight). */
  baseHeight: 0.4,
  /** Extra height per terrain level. */
  levelHeight: 0.35,
} as const;

export const COLORS = {
  background: 0x6b7f94,
  grass: 0x6dbb4f,
  path: 0xe0c88a,
  rock: 0x8d8f96,
  highlight: 0xffffff,
  castleWall: 0xb9b3a8,
  castleRoof: 0xb4483c,
  /** Uniform scale of the placeholder castle (1 = fits one cell). */
  castleScale: 1.5,
  /** Per-instance brightness jitter (+/-) to break up flat colour. */
  tintJitter: 0.06,
} as const;

export const CAMERA = {
  fov: 40,
  /** Pitch from the horizontal, in degrees. */
  pitchDeg: 50,
  /** Initial yaw (degrees); rotation then happens in 90 degree steps. */
  initialYawDeg: 45,
  minDistance: 8,
  maxDistance: 45,
  initialDistance: 26,
  /** Multiplicative zoom per wheel notch. */
  zoomStep: 1.12,
  /** Keyboard pan speed, in world units per second per unit of camera distance. */
  panSpeedPerDistance: 0.9,
  /** Exponential smoothing rate (higher = snappier). */
  smoothing: 10,
  /** Pixels the pointer must travel before a press becomes a drag. */
  dragThresholdPx: 5,
  /** Extra margin (world units) the target may go beyond the map bounds. */
  boundsMargin: 4,
} as const;

export const LIGHTS = {
  hemiSky: 0xdfefff,
  hemiGround: 0x4a5a3a,
  hemiIntensity: 1.1,
  sunColor: 0xfff2d6,
  sunIntensity: 2.8,
  /** Sun direction offset from the camera target (world units). */
  sunOffset: [12, 22, 8] as const,
  shadowMapSize: 2048,
  /** Shadow frustum half-size = camera distance * this factor. */
  shadowExtentPerDistance: 0.85,
} as const;
