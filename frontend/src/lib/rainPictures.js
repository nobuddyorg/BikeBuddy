// @ts-check

// Which picture of the Deutscher Wetterdienst shows the rain of a minute, and how to ask for it
// (docs/explanation/design-decisions.md, "Weather of a trip").

import { isInside } from './rainSection.js';

/** @typedef {import('./rainSection.js').Bounds} Bounds */
/** @typedef {import('./rainSection.js').Section} Section */
/** @typedef {'radar' | 'hour' | 'threeHours'} Scale what the colours of a picture mean (rainPixels.js) */
/**
 * @typedef {{ id: string, layer: string, scale: Scale, hours: number, timeMs: number, runMs?: number }} Picture
 *   `hours` is how long the rain was summed up that it shows, until `timeMs`; 0 for the rain at that moment
 */
/** @typedef {(minute: number) => Picture | undefined} PictureAt `minute` counts from midnight of its day */

const SERVICE_URL = 'https://maps.dwd.de/geoserver/dwd/wms';
const MINUTE_MS = 60_000;
const HOUR_MS = 60 * MINUTE_MS;
/** What the slider goes on by. */
export const STEP_MINUTES = 15;
const STEP_MS = STEP_MINUTES * MINUTE_MS;

const RADAR_LAYER = 'dwd:Niederschlagsradar';
/** Certainly inside what the radars reach: further out it has no pixel that says so. */
const RADAR_FRAME = { south: 46, north: 55.8, west: 4, east: 16.6 };
const RADAR_AHEAD_MS = 105 * MINUTE_MS;

/** The pictures of a run appear one after the other; after this time all are there. */
const RUN_AFTER_MS = 9 * HOUR_MS;
const EUROPE = { south: 29.5, north: 70.5, west: -23.5, east: 62.5 };
/** @type {Bounds} */
export const WORLD = { south: -90, north: 90, west: -180, east: 180 };

/** The finest first. `reach` and `runEvery` in hours. @type {{ layer: string, scale: Scale, hours: number, reach: number, runEvery: number, frame: Bounds }[]} */
const FORECASTS = [
  {
    layer: 'dwd:Icon-eu_reg00625_fd_sl_TOTPREC01H',
    scale: 'hour',
    hours: 1,
    reach: 78,
    runEvery: 6,
    frame: EUROPE,
  },
  {
    layer: 'dwd:Icon-eu_reg00625_fd_sl_TOTPREC03H',
    scale: 'threeHours',
    hours: 3,
    reach: 120,
    runEvery: 6,
    frame: EUROPE,
  },
  {
    layer: 'dwd:Icon_reg025_fd_sl_TOTPREC03H',
    // Its runs in between end earlier.
    scale: 'threeHours',
    hours: 3,
    reach: 180,
    runEvery: 12,
    frame: WORLD,
  },
];

const floorTo = (/** @type {number} */ value, /** @type {number} */ step) =>
  Math.floor(value / step) * step;

/** @param {{ layer: string, scale: Scale, hours: number, timeMs: number, runMs?: number }} picture @returns {Picture} */
const named = (picture) => ({ id: `${picture.layer} ${picture.timeMs}`, ...picture });

/**
 * @param {{ utcMs: number, nowMs: number, frame: Bounds }} wanted `frame` is what it has to cover
 * @returns {Picture | undefined} nothing where no picture reaches
 */
export function pictureFor({ utcMs, nowMs, frame }) {
  const quarterMs = floorTo(utcMs, STEP_MS);
  const isSoon = quarterMs >= floorTo(nowMs, STEP_MS) && quarterMs <= nowMs + RADAR_AHEAD_MS;
  if (isSoon && isInside(frame, RADAR_FRAME)) {
    return named({ layer: RADAR_LAYER, scale: 'radar', hours: 0, timeMs: quarterMs });
  }
  for (const { layer, scale, hours, reach, runEvery, frame: covered } of FORECASTS) {
    const sumMs = hours * HOUR_MS;
    // A picture's time is the end of what it sums up.
    const timeMs = floorTo(utcMs, sumMs) + sumMs;
    const runMs = floorTo(Math.min(nowMs - RUN_AFTER_MS, timeMs - sumMs), runEvery * HOUR_MS);
    if (timeMs - runMs <= reach * HOUR_MS && isInside(frame, covered)) {
      return named({ layer, scale, hours, timeMs, runMs });
    }
  }
  return undefined;
}

/** @typedef {{ date: string, utcOffsetMinutes: number }} PlaceDay a day by the clock of its place */

const midnightMs = (/** @type {PlaceDay} */ { date, utcOffsetMinutes }) =>
  Date.parse(`${date}T00:00:00Z`) - utcOffsetMinutes * MINUTE_MS;

/** The time as a minute of that day, negative before it. @param {PlaceDay} day @param {number} utcMs */
export const minuteOfDay = (day, utcMs) => (utcMs - midnightMs(day)) / MINUTE_MS;

/**
 * The same by the minutes of a day at a place.
 *
 * @param {PlaceDay & { nowMs: number, frame: Bounds }} wanted
 * @returns {PictureAt}
 */
export function picturesOfDay({ nowMs, frame, ...day }) {
  const startMs = midnightMs(day);
  return (minute) => pictureFor({ utcMs: startMs + minute * MINUTE_MS, nowMs, frame });
}

/** @typedef {{ fromMinute: number, toMinute: number }} Span */

/** Which minutes of its day a picture sums up; none for the rain at one moment. @param {Picture} picture @param {PlaceDay} day @returns {Span} */
export function summedUp({ timeMs, hours }, day) {
  const toMinute = minuteOfDay(day, timeMs);
  return { fromMinute: toMinute - (hours * HOUR_MS) / MINUTE_MS, toMinute };
}

/** How far a minute lies outside of a span. @param {number} minute @param {Span} span */
const minutesFrom = (minute, { fromMinute, toMinute }) =>
  Math.max(fromMinute - minute, minute - toMinute, 0);

/**
 * All pictures of a day, each once: those of the ride first, then outwards.
 *
 * @param {{ pictureAt: PictureAt, lastMinute: number, ride: Span }} day
 * @returns {Picture[]}
 */
export function inLoadingOrder({ pictureAt, lastMinute, ride }) {
  const minutes = Array.from({ length: lastMinute / STEP_MINUTES + 1 }, (_, i) => i * STEP_MINUTES);
  const pictures = minutes
    .toSorted((one, other) => minutesFrom(one, ride) - minutesFrom(other, ride))
    .flatMap((minute) => pictureAt(minute) ?? []);
  return [...new Map(pictures.map((picture) => [picture.id, picture])).values()];
}

const isoOf = (/** @type {number} */ ms) => new Date(ms).toISOString();

/** @param {Picture} picture @param {Section} section */
export function pictureUrl({ layer, timeMs, runMs }, { metres, width, height }) {
  const { minX, minY, maxX, maxY } = metres;
  const query = new URLSearchParams({
    service: 'WMS',
    version: '1.3.0',
    request: 'GetMap',
    layers: layer,
    styles: '',
    crs: 'EPSG:3857',
    bbox: [minX, minY, maxX, maxY].join(','),
    width: String(width),
    height: String(height),
    format: 'image/png',
    transparent: 'true',
    time: isoOf(timeMs),
    ...(runMs !== undefined && { dim_reference_time: isoOf(runMs) }),
  });
  return `${SERVICE_URL}?${query}`;
}
