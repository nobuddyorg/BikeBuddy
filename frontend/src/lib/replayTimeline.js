// @ts-check

import { spread } from './lookBack.js';
import { shareNear, wayOf } from './riddenWay.js';

/** @typedef {import('./lookBack.js').Part} Part */
/** @typedef {import('./lookBack.js').Photo} Photo */
/** @typedef {{ photo: Photo, share: number, fromSecond: number }} Stop `share`: after how much of the way, from 0 to 1 */
/**
 * @typedef {{
 *   partId: string, way: import('./riddenWay.js').Way, stops: Stop[], fromSecond: number, toSecond: number,
 * }} Span
 */
/** @typedef {{ seconds: number, spans: Span[] }} Timeline */

/** So long in all, whatever is replayed. */
const SECONDS = 45;
/** So long the ride stands still for a picture. */
const PICTURE_SECONDS = 1.5;
/** More of them, and there would be hardly any time left to ride. */
const MOST_PICTURES = 18;

/** The first of each part before the second of any; where not all have room, spread over the parts. @param {Part[]} parts @returns {Set<Photo>} */
function picturesShown(parts) {
  /** @type {Set<Photo>} */
  const shown = new Set();
  const mostOfOne = Math.max(...parts.map(({ pictures }) => pictures.length));
  for (const rank of Array(mostOfOne).keys()) {
    const next = parts.flatMap(({ pictures }) => pictures.slice(rank, rank + 1));
    spread(next, MOST_PICTURES - shown.size).forEach((photo) => shown.add(photo));
  }
  return shown;
}

/** Each where it was taken, or at even distances if nobody knows. @param {{ way: import('./riddenWay.js').Way, photos: Photo[] }} ridden */
const placed = ({ way, photos }) =>
  photos
    .map((photo, index) => {
      const { lat, lon } = photo;
      const isKnown = lat !== undefined && lon !== undefined && way.lines.length > 0;
      return {
        photo,
        share: isKnown ? shareNear(way, { lat, lon }) : (index + 1) / (photos.length + 1),
      };
    })
    .sort((one, other) => one.share - other.share);

/**
 * When each part of a replay is ridden, a long one for longer, though not as much as it is longer: by the
 * root of its kilometres. For a picture the ride stands still.
 *
 * @param {Part[]} parts the ridden ones (`riddenParts`)
 * @returns {Timeline} one span behind the other, the last one ends with it
 */
export function replayTimeline(parts) {
  if (parts.length === 0) return { seconds: 0, spans: [] };
  const shown = picturesShown(parts);
  const ridden = parts.map(({ id, lines, figures, pictures }) => {
    const way = wayOf(lines);
    const stops = placed({ way, photos: pictures.filter((photo) => shown.has(photo)) });
    // A ride round one yard is seen, too.
    return { id, way, stops, weight: Math.sqrt(Math.max(1, figures.km ?? way.km)) };
  });
  const weights = ridden.reduce((sum, { weight }) => sum + weight, 0);
  const ridingSeconds = SECONDS - PICTURE_SECONDS * shown.size;
  let second = 0;
  const spans = ridden.map(({ id, way, stops, weight }) => {
    const fromSecond = second;
    const riding = (ridingSeconds * weight) / weights;
    second += riding + PICTURE_SECONDS * stops.length;
    return {
      partId: id,
      way,
      stops: stops.map(({ photo, share }, index) => ({
        photo,
        share,
        fromSecond: fromSecond + riding * share + PICTURE_SECONDS * index,
      })),
      fromSecond,
      toSecond: second,
    };
  });
  return { seconds: SECONDS, spans };
}

/**
 * Where the replay is at this second.
 *
 * @param {Timeline} timeline one with a span @param {number} second
 * @returns {{ index: number, share: number, held?: Photo }} the span, how much of its way is ridden, and
 *   the picture it stands still for
 */
export function replayAt({ spans }, second) {
  const over = spans.filter(({ toSecond }) => toSecond <= second).length;
  const index = Math.min(over, spans.length - 1);
  const { stops, fromSecond, toSecond } = spans[index];
  const passed = stops.filter((stop) => stop.fromSecond <= second);
  const last = passed[passed.length - 1];
  if (last && second < last.fromSecond + PICTURE_SECONDS) {
    return { index, share: last.share, held: last.photo };
  }
  const riding = toSecond - fromSecond - PICTURE_SECONDS * stops.length;
  const ridden = second - fromSecond - PICTURE_SECONDS * passed.length;
  return { index, share: Math.min(1, ridden / riding) };
}

/** The pictures it has stood still for by now, the last one at the end. @param {Timeline} timeline @param {number} second */
export const stopsUntil = ({ spans }, second) =>
  spans.flatMap(({ stops }) => stops).filter(({ fromSecond }) => fromSecond <= second);
