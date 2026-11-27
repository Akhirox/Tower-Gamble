import { GAME_LOOP } from '../data/gameLoop';
import type { GameEventBus } from './events';

export interface GameLoopOptions {
  tickRate?: number;
  maxFrameMs?: number;
  speeds?: readonly number[];
  events?: GameEventBus;
}

/**
 * Fixed-step accumulator. The host (render loop, simulator, tests) calls {@link advance}
 * with elapsed real time; the loop calls `onTick(dtSeconds)` a whole number of times.
 * Pausing stops ticks; speed multiplies the simulated time.
 */
export class GameLoop {
  readonly tickRate: number;
  readonly dt: number;
  private readonly maxFrameMs: number;
  private readonly speeds: readonly number[];
  private readonly events: GameEventBus | undefined;
  private accumulatorMs = 0;
  private _paused = false;
  private _speed = 1;
  private _tick = 0;

  constructor(
    private readonly onTick: (dtSeconds: number, tick: number) => void,
    options: GameLoopOptions = {},
  ) {
    this.tickRate = options.tickRate ?? GAME_LOOP.tickRate;
    this.dt = 1 / this.tickRate;
    this.maxFrameMs = options.maxFrameMs ?? GAME_LOOP.maxFrameMs;
    this.speeds = options.speeds ?? GAME_LOOP.speeds;
    this.events = options.events;
  }

  get paused(): boolean {
    return this._paused;
  }

  get speed(): number {
    return this._speed;
  }

  /** Number of ticks simulated since creation. */
  get tick(): number {
    return this._tick;
  }

  /** Fraction (0..1) of the next tick already elapsed, for render interpolation. */
  get alpha(): number {
    return this.accumulatorMs / (1000 * this.dt);
  }

  setPaused(paused: boolean): void {
    if (paused === this._paused) return;
    this._paused = paused;
    this.events?.emit('pausedChanged', { paused });
  }

  togglePause(): void {
    this.setPaused(!this._paused);
  }

  setSpeed(speed: number): void {
    if (!this.speeds.includes(speed)) throw new RangeError(`Unsupported speed ${speed}`);
    if (speed === this._speed) return;
    this._speed = speed;
    this.events?.emit('speedChanged', { speed });
  }

  /** Cycles through the allowed speeds (x1 -> x2 -> x4 -> x1). */
  cycleSpeed(): void {
    const i = this.speeds.indexOf(this._speed);
    this.setSpeed(this.speeds[(i + 1) % this.speeds.length] ?? 1);
  }

  /** Feeds real elapsed time. Returns the number of ticks executed. */
  advance(realMs: number): number {
    if (this._paused || realMs <= 0) return 0;
    this.accumulatorMs += Math.min(realMs, this.maxFrameMs) * this._speed;
    const stepMs = 1000 * this.dt;
    let steps = 0;
    while (this.accumulatorMs >= stepMs - 1e-9) {
      this.accumulatorMs = Math.max(0, this.accumulatorMs - stepMs);
      this._tick++;
      steps++;
      this.onTick(this.dt, this._tick);
    }
    return steps;
  }
}
