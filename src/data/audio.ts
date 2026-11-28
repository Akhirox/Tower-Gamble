/** Sound settings (render-side, the logic never reads these). */
export const AUDIO = {
  defaultVolume: 0.35,
  /** Browser storage key of the volume (0..1). */
  volumeKey: 'tour-de-chance.volume',
  /** Minimum gap (ms) between two sounds of the same kind, so busy waves stay pleasant. */
  minGapMs: {
    crossbow: 55,
    cannon: 90,
    zap: 70,
    ice: 70,
    fire: 80,
    freeze: 120,
    stun: 120,
    boom: 80,
    hit: 45,
    'crit-hit': 60,
    pop: 40,
    castle: 150,
    coin: 60,
    reel: 45,
    mana: 1500,
    clang: 85,
    soldierDown: 150,
    soldierUp: 150,
    breakFree: 400,
  },
  /** A gold gain at least this big gets a coin shower (sound and particles). */
  bigGain: 60,
} as const;
