import type { GameEventBus } from './events';
import { generateTestGrid, type Grid } from './map/grid';
import { createRunRng, normalizeSeed, type RunRng } from './rng';

/** Everything that defines one run. Grows phase after phase (gold, towers, waves...). */
export interface RunState {
  readonly seed: number;
  readonly rng: RunRng;
  readonly grid: Grid;
  /** Castle position in grid coordinates. */
  readonly castle: { readonly x: number; readonly z: number };
}

export function createRun(seed: number | string, events?: GameEventBus): RunState {
  const s = normalizeSeed(seed);
  const rng = createRunRng(s);
  const grid = generateTestGrid(rng.map);
  const run: RunState = {
    seed: s,
    rng,
    grid,
    castle: { x: Math.floor(grid.width / 2), z: Math.floor(grid.depth / 2) },
  };
  events?.emit('runStarted', { seed: s });
  return run;
}
