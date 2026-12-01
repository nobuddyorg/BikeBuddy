// @ts-check

/**
 * @typedef {{ setTimer: (callback: () => void, delayMs: number) => unknown,
 *   clearTimer: (timer: unknown) => void, now: () => number }} Clock
 */

/**
 * A one-shot timer that can be held and resumed with the time it had left, and cancelled for good.
 *
 * @param {{ callback: () => void, delayMs: number, clock: Clock }} options
 */
export function createPausableTimer({ callback, delayMs, clock }) {
  let remainingMs = delayMs;
  let startedAt = clock.now();
  let paused = false;
  let done = false;
  const fire = () => {
    done = true;
    callback();
  };
  let timer = clock.setTimer(fire, delayMs);

  return {
    pause() {
      if (done || paused) return;
      paused = true;
      clock.clearTimer(timer);
      remainingMs -= clock.now() - startedAt;
    },
    resume() {
      if (done || !paused) return;
      paused = false;
      startedAt = clock.now();
      timer = clock.setTimer(fire, Math.max(0, remainingMs));
    },
    // Only a live timer is cleared: a paused one has none, a fired one is gone.
    cancel() {
      if (!done && !paused) clock.clearTimer(timer);
      done = true;
    },
  };
}
