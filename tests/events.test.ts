import { describe, expect, it, vi } from 'vitest';
import { EventBus } from '../src/core/events';

interface TestEvents {
  hit: { amount: number };
  ping: Record<string, never>;
}

describe('EventBus', () => {
  it('delivers payloads to subscribers', () => {
    const bus = new EventBus<TestEvents>();
    const h = vi.fn();
    bus.on('hit', h);
    bus.emit('hit', { amount: 3 });
    expect(h).toHaveBeenCalledWith({ amount: 3 });
  });

  it('unsubscribes via the returned function and off()', () => {
    const bus = new EventBus<TestEvents>();
    const a = vi.fn();
    const b = vi.fn();
    const offA = bus.on('hit', a);
    bus.on('hit', b);
    offA();
    bus.off('hit', b);
    bus.emit('hit', { amount: 1 });
    expect(a).not.toHaveBeenCalled();
    expect(b).not.toHaveBeenCalled();
  });

  it('once() fires a single time', () => {
    const bus = new EventBus<TestEvents>();
    const h = vi.fn();
    bus.once('ping', h);
    bus.emit('ping', {});
    bus.emit('ping', {});
    expect(h).toHaveBeenCalledTimes(1);
  });

  it('tolerates handlers unsubscribing during emit', () => {
    const bus = new EventBus<TestEvents>();
    const second = vi.fn();
    const off = bus.on('ping', () => off());
    bus.on('ping', second);
    bus.emit('ping', {});
    expect(second).toHaveBeenCalledTimes(1);
  });
});
