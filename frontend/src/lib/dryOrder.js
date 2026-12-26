// @ts-check

/** @type {{ none: true }} */
const NONE = { none: true };

/**
 * Another order of the loops and days of rest at one place with more dry loops: a rest takes the wet
 * day. As few days as possible change places.
 *
 * @param {{ isLoop: boolean[], looksDry: (item: number, slot: number) => boolean }} days what is
 *   ridden on each of these days now, and whether a loop looks dry on one of them
 * @returns {{ order: number[], count: number } | { none: true }} which of them comes first, second …,
 *   and how many more loops are dry
 */
export function dryOrder({ isLoop, looksDry }) {
  const all = [...isLoop.keys()];
  const loops = all.filter((item) => isLoop[item]);
  const dryNow = loops.filter((item) => looksDry(item, item));
  /** @type {Map<number, number>} the loop on each dry day */
  const loopOn = new Map(dryNow.map((item) => [item, item]));

  /** Finds the loop a dry day that is free, or one whose loop can move on to another. @param {number} loop @param {Set<number>} tried @returns {boolean} */
  function place(loop, tried) {
    const dry = all.filter((slot) => looksDry(loop, slot));
    const free = dry.find((slot) => !loopOn.has(slot));
    const found =
      free ??
      dry.find((slot) => {
        if (tried.has(slot)) return false;
        tried.add(slot);
        return place(Number(loopOn.get(slot)), tried);
      });
    if (found === undefined) return false;
    loopOn.set(found, loop);
    return true;
  }
  for (const loop of loops) if (!dryNow.includes(loop)) place(loop, new Set());

  const count = loopOn.size - dryNow.length;
  if (count === 0) return NONE;
  const placed = [...loopOn.values()];
  const staying = all.filter((item) => !placed.includes(item) && !loopOn.has(item));
  const moving = all.filter((item) => !placed.includes(item) && loopOn.has(item));
  const itemOn = (/** @type {number} */ slot) =>
    loopOn.get(slot) ?? (staying.includes(slot) ? slot : Number(moving.shift()));
  return { order: all.map(itemOn), count };
}
