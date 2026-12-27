// @ts-check
'use strict';

/**
 * Bounds what heavy work holds at once: `run` handles at most `maxConcurrent` inputs, the rest wait
 * in arrival order. A slot is free again once its run settles, so every run has to end.
 *
 * @template Input, Result
 * @param {{ maxConcurrent: number, run: (input: Input) => Promise<Result> }} options
 * @returns {(input: Input) => Promise<Result>}
 */
function createWorkQueue({ maxConcurrent, run }) {
  let running = 0;
  /** @type {{ input: Input, resolve: (result: Result) => void, reject: (error: unknown) => void }[]} */
  const waiting = [];
  const startNext = () => {
    if (running >= maxConcurrent) return;
    const next = waiting.shift();
    if (!next) return;
    running++;
    run(next.input)
      .then(next.resolve, next.reject)
      .finally(() => {
        running--;
        startNext();
      });
  };
  return (input) =>
    new Promise((resolve, reject) => {
      waiting.push({ input, resolve, reject });
      startNext();
    });
}

module.exports = { createWorkQueue };
