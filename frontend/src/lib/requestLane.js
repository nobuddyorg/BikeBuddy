// @ts-check

/**
 * One request after the other, in the order they are asked for: the map services answer all riders
 * from one server, and the API refuses a rider's second request while the first is under way.
 *
 * What nobody waits for any more when its turn comes is not asked for, and answers undefined.
 *
 * @returns {<T>(work: () => Promise<T>, options?: { isWanted?: () => boolean }) => Promise<T | undefined>}
 */
export function createLane() {
  /** @type {Promise<unknown>} */
  let last = Promise.resolve();
  return (work, { isWanted = () => true } = {}) => {
    const turn = last.then(() => (isWanted() ? work() : undefined));
    last = turn.catch(() => {});
    return turn;
  };
}
