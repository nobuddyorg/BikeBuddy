import { describe, it, expect, vi } from 'vitest';
import { createPendingActions } from '../src/lib/pendingActions.js';

function setUp() {
  const timers = new Map();
  let nextId = 0;
  let time = 0;
  const pendingActions = createPendingActions({
    now: () => time,
    setTimer: (callback, delayMs) => {
      nextId += 1;
      timers.set(nextId, { callback, delayMs });
      return nextId;
    },
    clearTimer: (id) => timers.delete(id),
  });
  const fire = () => [...timers.values()].forEach(({ callback }) => callback());
  const advance = (ms) => {
    time += ms;
  };
  return { pendingActions, timers, fire, advance };
}

describe('createPendingActions', () => {
  it('commits once the grace period ends, and not before', () => {
    const { pendingActions, timers, fire } = setUp();
    const commit = vi.fn();

    pendingActions.schedule({ commit, delayMs: 6000 });

    expect(commit).not.toHaveBeenCalled();
    expect([...timers.values()].map((timer) => timer.delayMs)).toEqual([6000]);
    fire();
    expect(commit).toHaveBeenCalledTimes(1);
  });

  it('never commits an undone action, and a second undo changes nothing', () => {
    const { pendingActions, timers } = setUp();
    const commit = vi.fn();

    const action = pendingActions.schedule({ commit, delayMs: 6000 });

    expect(action.undo()).toBe(true);
    expect(action.undo()).toBe(false);
    expect(timers.size).toBe(0);
    pendingActions.flushAll();
    expect(commit).not.toHaveBeenCalled();
  });

  it('commits every pending action at once on a flush, each only once', () => {
    const { pendingActions, timers, fire } = setUp();
    const first = vi.fn();
    const second = vi.fn();
    pendingActions.schedule({ commit: first, delayMs: 6000 });
    pendingActions.schedule({ commit: second, delayMs: 6000 });

    pendingActions.flushAll();
    fire();
    pendingActions.flushAll();

    expect(first).toHaveBeenCalledTimes(1);
    expect(second).toHaveBeenCalledTimes(1);
    expect(timers.size).toBe(0);
  });

  it('resolves a flush of everything once every commit is done', async () => {
    const { pendingActions } = setUp();
    let finish;
    const slow = new Promise((resolve) => {
      finish = resolve;
    });
    pendingActions.schedule({ commit: vi.fn(), delayMs: 1 });
    pendingActions.schedule({ commit: () => slow, delayMs: 1 });
    const done = vi.fn();

    const flushed = pendingActions.flushAll().then(done);
    // A macrotask later still waiting: Promise.all alone settles in a few microtasks.
    await new Promise((resolve) => setTimeout(resolve));

    expect(done).not.toHaveBeenCalled();
    finish();
    await flushed;
    expect(done).toHaveBeenCalledTimes(1);
  });

  it('commits only what these keys name, and waits until that is done', async () => {
    const { pendingActions, timers } = setUp();
    const other = vi.fn();
    let finish;
    const slow = new Promise((resolve) => {
      finish = resolve;
    });
    const named = vi.fn(() => slow);
    pendingActions.schedule({ keys: ['a', 'b'], commit: named, delayMs: 1 });
    pendingActions.schedule({ keys: ['c'], commit: other, delayMs: 1 });
    const done = vi.fn();

    const flushed = pendingActions.flush(['b', 'unknown']).then(done);
    await Promise.resolve();

    expect(named).toHaveBeenCalledTimes(1);
    expect(other).not.toHaveBeenCalled();
    expect(pendingActions.pendingKeys()).toEqual(new Set(['c']));
    expect(timers.size).toBe(1);
    // A macrotask later still waiting: Promise.all alone settles in a few microtasks.
    await new Promise((resolve) => setTimeout(resolve));
    expect(done).not.toHaveBeenCalled();
    finish();
    await flushed;
    expect(done).toHaveBeenCalledTimes(1);
  });

  it('no longer undoes an action once it committed', () => {
    const { pendingActions } = setUp();
    const commit = vi.fn();

    const action = pendingActions.schedule({ commit, delayMs: 6000 });
    pendingActions.flushAll();

    expect(action.undo()).toBe(false);
    expect(commit).toHaveBeenCalledTimes(1);
  });

  it('waits on a flush for a commit that runs already, and no longer once it has ended', async () => {
    const { pendingActions, fire } = setUp();
    let finish;
    const commit = () =>
      new Promise((resolve) => {
        finish = resolve;
      });
    pendingActions.schedule({ commit, delayMs: 6000 });
    fire();
    const ended = vi.fn();

    const flushed = pendingActions.flushAll().then(ended);
    await Promise.resolve();
    await Promise.resolve();
    expect(ended).not.toHaveBeenCalled();
    finish('deleted');
    await flushed;

    expect(ended).toHaveBeenCalledWith([{ status: 'fulfilled', value: 'deleted' }]);
    expect(await pendingActions.flushAll()).toEqual([]);
  });

  it('discards what is pending without a commit, and an undo is too late then', () => {
    const { pendingActions, timers } = setUp();
    const commit = vi.fn();
    const action = pendingActions.schedule({ commit, delayMs: 6000 });

    pendingActions.discardAll();

    expect(timers.size).toBe(0);
    expect(action.undo()).toBe(false);
    pendingActions.flushAll();
    expect(commit).not.toHaveBeenCalled();
  });

  it('knows whether anything still waits', () => {
    const { pendingActions } = setUp();
    expect(pendingActions.hasPending()).toBe(false);
    pendingActions.schedule({ commit: vi.fn(), delayMs: 6000 });
    expect(pendingActions.hasPending()).toBe(true);
    pendingActions.flushAll();
    expect(pendingActions.hasPending()).toBe(false);
  });

  it('ends a flush although a commit failed', async () => {
    const { pendingActions } = setUp();
    pendingActions.schedule({ commit: () => Promise.reject(new Error('offline')), delayMs: 6000 });

    const [outcome] = await pendingActions.flushAll();

    expect(outcome.status).toBe('rejected');
  });

  it('names the keys of the actions still pending', () => {
    const { pendingActions } = setUp();
    const kept = pendingActions.schedule({ keys: ['a', 'b'], commit: vi.fn(), delayMs: 1 });
    pendingActions.schedule({ keys: ['c'], commit: vi.fn(), delayMs: 1 });
    pendingActions.schedule({ commit: vi.fn(), delayMs: 1 });

    expect(pendingActions.pendingKeys()).toEqual(new Set(['a', 'b', 'c']));
    kept.undo();
    expect(pendingActions.pendingKeys()).toEqual(new Set(['c']));
    pendingActions.flushAll();
    expect(pendingActions.pendingKeys()).toEqual(new Set());
  });

  it('holds the grace period while paused, and resumes with the time it had left', () => {
    const { pendingActions, timers, fire, advance } = setUp();
    const commit = vi.fn();

    const action = pendingActions.schedule({ commit, delayMs: 6000 });
    advance(2500);
    action.pause();
    expect(timers.size).toBe(0);
    advance(30_000);
    action.resume();

    expect([...timers.values()].map((timer) => timer.delayMs)).toEqual([3500]);
    expect(commit).not.toHaveBeenCalled();
    fire();
    expect(commit).toHaveBeenCalledTimes(1);
  });

  it('still commits a paused action on a flush, and undoes one', () => {
    const { pendingActions } = setUp();
    const flushed = vi.fn();
    const undone = vi.fn();

    pendingActions.schedule({ commit: flushed, delayMs: 6000 }).pause();
    const action = pendingActions.schedule({ commit: undone, delayMs: 6000 });
    action.pause();

    expect(action.undo()).toBe(true);
    pendingActions.flushAll();
    expect(flushed).toHaveBeenCalledTimes(1);
    expect(undone).not.toHaveBeenCalled();
  });
});
