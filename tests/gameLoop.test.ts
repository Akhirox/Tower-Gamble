import { describe, expect, it, vi } from 'vitest';
import { createGameEventBus } from '../src/core/events';
import { GameLoop } from '../src/core/gameLoop';

describe('GameLoop', () => {
  it('runs a fixed number of ticks regardless of frame slicing', () => {
    let a = 0;
    let b = 0;
    const loopA = new GameLoop(() => a++, { tickRate: 60 });
    const loopB = new GameLoop(() => b++, { tickRate: 60 });
    loopA.advance(100);
    for (let i = 0; i < 100; i++) loopB.advance(1);
    expect(a).toBe(6);
    expect(b).toBe(6);
  });

  it('passes a constant dt', () => {
    const onTick = vi.fn();
    const loop = new GameLoop(onTick, { tickRate: 50 });
    loop.advance(100);
    expect(onTick).toHaveBeenCalledTimes(5);
    for (const call of onTick.mock.calls) expect(call[0]).toBeCloseTo(0.02);
  });

  it('does not tick while paused', () => {
    const onTick = vi.fn();
    const loop = new GameLoop(onTick);
    loop.setPaused(true);
    expect(loop.advance(1000)).toBe(0);
    loop.setPaused(false);
    expect(loop.advance(1000 / 60)).toBe(1);
  });

  it('speed x2 doubles simulated ticks', () => {
    let n = 0;
    const loop = new GameLoop(() => n++, { tickRate: 60 });
    loop.setSpeed(2);
    loop.advance(100);
    expect(n).toBe(12);
    expect(() => loop.setSpeed(3)).toThrow();
  });

  it('cycleSpeed() alternates between allowed speeds', () => {
    const loop = new GameLoop(() => {});
    loop.cycleSpeed();
    expect(loop.speed).toBe(2);
    loop.cycleSpeed();
    expect(loop.speed).toBe(4);
    loop.cycleSpeed();
    expect(loop.speed).toBe(1);
  });

  it('clamps huge frames to avoid a spiral of death', () => {
    let n = 0;
    const loop = new GameLoop(() => n++, { tickRate: 60, maxFrameMs: 250 });
    loop.advance(10_000);
    expect(n).toBe(15);
  });

  it('emits pause and speed events', () => {
    const events = createGameEventBus();
    const paused = vi.fn();
    const speed = vi.fn();
    events.on('pausedChanged', paused);
    events.on('speedChanged', speed);
    const loop = new GameLoop(() => {}, { events });
    loop.togglePause();
    loop.setPaused(true); // no change, no event
    loop.setSpeed(2);
    expect(paused).toHaveBeenCalledTimes(1);
    expect(paused).toHaveBeenCalledWith({ paused: true });
    expect(speed).toHaveBeenCalledWith({ speed: 2 });
  });
});
