import { describe, it, expect, vi } from 'vitest';
import { createPausableTimer } from '../src/lib/pausableTimer.js';

// A hand-driven clock: `advance` moves time and fires whatever fell due.
function fakeClock() {
  let time = 0;
  let nextId = 0;
  const timers = new Map();
  return {
    timers,
    clock: {
      now: () => time,
      setTimer: (callback, delayMs) => {
        nextId += 1;
        timers.set(nextId, { callback, dueAt: time + delayMs, delayMs });
        return nextId;
      },
      // Unlike clearTimeout, loud about a timer that is not running: none should be cleared twice.
      clearTimer: (id) => {
        if (!timers.delete(id)) throw new Error(`cleared timer ${id}, which is not running`);
      },
    },
    advance(ms) {
      time += ms;
      for (const [id, timer] of [...timers]) {
        if (timer.dueAt > time) continue;
        timers.delete(id);
        timer.callback();
      }
    },
  };
}

describe('createPausableTimer', () => {
  it('fires once its delay has passed, and not before', () => {
    const { clock, advance } = fakeClock();
    const callback = vi.fn();
    createPausableTimer({ callback, delayMs: 6000, clock });

    advance(5999);
    expect(callback).not.toHaveBeenCalled();
    advance(1);
    expect(callback).toHaveBeenCalledTimes(1);
  });

  it('holds while paused and resumes with only the time it had left', () => {
    const { clock, advance, timers } = fakeClock();
    const callback = vi.fn();
    const timer = createPausableTimer({ callback, delayMs: 6000, clock });

    advance(4000);
    timer.pause();
    expect(timers.size).toBe(0);
    advance(60_000);
    expect(callback).not.toHaveBeenCalled();

    timer.resume();
    expect([...timers.values()].map(({ delayMs }) => delayMs)).toEqual([2000]);
    advance(1999);
    expect(callback).not.toHaveBeenCalled();
    advance(1);
    expect(callback).toHaveBeenCalledTimes(1);
  });

  it('counts every running stretch across several pauses', () => {
    const { clock, advance } = fakeClock();
    const callback = vi.fn();
    const timer = createPausableTimer({ callback, delayMs: 3000, clock });

    advance(1000);
    timer.pause();
    timer.pause(); // a second hold changes nothing
    advance(5000);
    timer.resume();
    timer.resume(); // nor does a second release
    advance(1000);
    timer.pause();
    advance(5000);
    timer.resume();
    advance(999);
    expect(callback).not.toHaveBeenCalled();
    advance(1);
    expect(callback).toHaveBeenCalledTimes(1);
  });

  it('never fires once cancelled, running or paused, and cannot be resumed after', () => {
    const { clock, advance, timers } = fakeClock();
    const running = vi.fn();
    const paused = vi.fn();
    const first = createPausableTimer({ callback: running, delayMs: 1000, clock });
    const second = createPausableTimer({ callback: paused, delayMs: 1000, clock });

    first.cancel();
    second.pause();
    second.cancel();
    second.resume();
    first.resume();
    advance(10_000);

    expect(running).not.toHaveBeenCalled();
    expect(paused).not.toHaveBeenCalled();
    expect(timers.size).toBe(0);
  });

  it('cannot be paused or resumed into firing twice once it has fired', () => {
    const { clock, advance, timers } = fakeClock();
    const callback = vi.fn();
    const timer = createPausableTimer({ callback, delayMs: 10, clock });

    advance(10);
    timer.pause();
    timer.resume();
    timer.cancel();
    advance(100);

    expect(callback).toHaveBeenCalledTimes(1);
    expect(timers.size).toBe(0);
  });
});
