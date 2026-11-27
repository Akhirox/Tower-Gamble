/** Simulation timing. Logic always advances in fixed steps, independent of the framerate. */
export const GAME_LOOP = {
  /** Simulation ticks per second. */
  tickRate: 60,
  /** Speeds offered to the player (x1, x2, x4). */
  speeds: [1, 2, 4] as readonly number[],
  /** Max real time (ms) consumed per frame, to avoid a spiral after a tab freeze. */
  maxFrameMs: 250,
} as const;
