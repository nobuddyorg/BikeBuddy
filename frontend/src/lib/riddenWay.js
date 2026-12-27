// @ts-check

import { kilometresAlong } from './earthDistance.js';

/** @typedef {[number, number]} Point latitude and longitude, or a place on a picture */
/**
 * @typedef {{ lines: Point[][], kms: number[][], km: number }} Way `kms`: how far it is to each point; what
 *   lies between two lines was not ridden and has no length
 */

/** @param {import('./lookBack.js').LatLon[][]} lines each with two points or more @returns {Way} */
export function wayOf(lines) {
  let km = 0;
  const kms = lines.map((line) => {
    const before = km;
    const along = kilometresAlong(line).map((reached) => before + reached);
    km = along[along.length - 1];
    return along;
  });
  return { lines, kms, km };
}

/**
 * The part of a way that is ridden after this share of it, from 0 to 1, and where one is then.
 *
 * @param {Way} way one with a line @param {number} share
 * @returns {{ lines: Point[][], here: Point }}
 */
export function wayUntil({ lines, kms, km }, share) {
  const reached = share * km;
  const begun = lines.filter((_, index) => kms[index][0] <= reached);
  const line = begun[begun.length - 1];
  const along = kms[begun.length - 1];
  const next = along.findIndex((end) => end > reached);
  if (next === -1) return { lines: begun, here: line[line.length - 1] };
  const [from, to] = [line[next - 1], line[next]];
  const part = (reached - along[next - 1]) / (along[next] - along[next - 1]);
  const here = /** @type {Point} */ (
    from.map((value, index) => value + part * (to[index] - value))
  );
  return { lines: [...begun.slice(0, -1), [...line.slice(0, next), here]], here };
}

/** After which share of the way one is nearest to a place. @param {Way} way one with a line @param {{ lat: number, lon: number }} place */
export function shareNear({ lines, kms, km }, { lat, lon }) {
  const width = Math.cos((lat * Math.PI) / 180);
  const distances = lines
    .flat()
    .map((point) => Math.hypot(point[0] - lat, width * (point[1] - lon)));
  const nearest = distances.indexOf(distances.reduce((least, next) => Math.min(least, next)));
  // One that never left its place has no length.
  return km && kms.flat()[nearest] / km;
}
