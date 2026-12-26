// @ts-check

export const PAGE_SIZE = 10;

// In the order the sort controls list them; labelKey is the i18n key.
export const SORT_OPTIONS = [
  { key: 'date-desc', labelKey: 'sort.dateDesc' },
  { key: 'date-asc', labelKey: 'sort.dateAsc' },
  { key: 'name-asc', labelKey: 'sort.nameAsc' },
  { key: 'name-desc', labelKey: 'sort.nameDesc' },
  { key: 'length-desc', labelKey: 'sort.lengthDesc' },
  { key: 'length-asc', labelKey: 'sort.lengthAsc' },
];
export const DEFAULT_SORT = 'date-desc';

const tourTime = (tour) => new Date(tour.createdAt).getTime() || 0;

function sorters(locale) {
  const collator = new Intl.Collator(locale);
  return {
    'date-desc': (a, b) => tourTime(b) - tourTime(a),
    'date-asc': (a, b) => tourTime(a) - tourTime(b),
    'name-asc': (a, b) => collator.compare(a.name || '', b.name || ''),
    'name-desc': (a, b) => collator.compare(b.name || '', a.name || ''),
    'length-desc': (a, b) => (b.distance || 0) - (a.distance || 0),
    'length-asc': (a, b) => (a.distance || 0) - (b.distance || 0),
  };
}

/**
 * Any list in the order the rider has chosen.
 *
 * @template T
 * @param {T[]} items
 * @param {{ sort: string, locale: string, keysOf?: (item: any) => { name?: string, createdAt?: string, distance?: number | null } }} order
 *   an unknown `sort` is the usual one; `keysOf` what of an item it goes by, if not named as in a tour
 * @returns {T[]}
 */
export function inOrder(items, { sort, locale, keysOf = (item) => item }) {
  /** @type {Record<string, (a: any, b: any) => number>} */
  const byKey = sorters(locale);
  const sorter = byKey[sort] ?? byKey[DEFAULT_SORT];
  return items.toSorted((one, other) => sorter(keysOf(one), keysOf(other)));
}

// Per points array: a refetch assigns a new array, so an extent can never go stale.
const extents = new WeakMap();

function extentOf(points) {
  if (!extents.has(points)) {
    extents.set(
      points,
      points.reduce(
        (extent, [lat, lon]) => ({
          south: Math.min(extent.south, lat),
          north: Math.max(extent.north, lat),
          west: Math.min(extent.west, lon),
          east: Math.max(extent.east, lon),
        }),
        { south: Infinity, north: -Infinity, west: Infinity, east: -Infinity },
      ),
    );
  }
  return extents.get(points);
}

// A tour wholly outside is dropped by its extent, unscanned; any other stops at its first point in view.
const extentOutside = (bounds, extent) =>
  extent.north < bounds.south ||
  extent.south > bounds.north ||
  extent.east < bounds.west ||
  extent.west > bounds.east;

const isInside =
  ({ south, west, north, east }) =>
  ([lat, lon]) =>
    lat >= south && lat <= north && lon >= west && lon <= east;

// Partially on screen counts as in view; a tour without loaded heatmapData does not.
export function toursInView(tours, bounds) {
  return tours.filter((tour) => {
    const points = tour.heatmapData;
    if (!points?.length) return false;
    if (extentOutside(bounds, extentOf(points))) return false;
    return points.some(isInside(bounds));
  });
}

// A stale page number from a larger result set lands on the last page, not an empty one.
export function paginate({ items, page, pageSize }) {
  const totalPages = Math.max(1, Math.ceil(items.length / pageSize));
  const clamped = Math.min(Math.max(1, page), totalPages);
  const start = (clamped - 1) * pageSize;
  return {
    items: items.slice(start, start + pageSize),
    page: clamped,
    totalPages,
  };
}

/** A page of the tours in view, or of all; a search leaves some of them out. */
export function tourListView({ tours, leftOut, sort, locale, page, inViewBounds }) {
  const scoped = inViewBounds ? toursInView(tours, inViewBounds) : tours;
  const visible = scoped.filter(({ id }) => !leftOut.has(id));
  return {
    ...paginate({ items: inOrder(visible, { sort, locale }), page, pageSize: PAGE_SIZE }),
    visibleCount: visible.length,
    totalCount: tours.length,
    filtered: Boolean(inViewBounds) || leftOut.size > 0,
  };
}

export function matchRuns(text, indices) {
  const matched = new Set(indices);
  const runs = [];
  for (let index = 0; index < text.length; index++) {
    const isMatched = matched.has(index);
    const lastRun = runs[runs.length - 1];
    if (lastRun?.matched === isMatched) lastRun.text += text[index];
    else runs.push({ text: text[index], matched: isMatched });
  }
  return runs;
}

// The calendar date and time of day an instant shows in timeZone (undefined: the browser's own).
function wallClock(instant, timeZone) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).formatToParts(instant);
  return Object.fromEntries(parts.map(({ type, value }) => [type, value]));
}

function offsetMs(instantMs, timeZone) {
  const shown = wallClock(new Date(instantMs), timeZone);
  const shownAsUtc = Date.UTC(
    Number(shown.year),
    Number(shown.month) - 1,
    Number(shown.day),
    Number(shown.hour),
    Number(shown.minute),
    Number(shown.second),
  );
  return shownAsUtc - Math.floor(instantMs / 1000) * 1000;
}

// The date as the detail view shows it; keeps the local time of day the ride was recorded at.
export function withUpdatedDate(originalIso, date, timeZone) {
  const original = new Date(originalIso);
  const time = wallClock(original, timeZone);
  const [year, month, day] = date.split('-').map(Number);
  const target = Date.UTC(
    year,
    month - 1,
    day,
    Number(time.hour),
    Number(time.minute),
    Number(time.second),
    original.getUTCMilliseconds(),
  );
  // A second pass settles a daylight-saving change between the guess and the answer; when the
  // two disagree the time falls in the spring-forward gap, and the guess moves it forward.
  const guess = target - offsetMs(target, timeZone);
  const settled = target - offsetMs(guess, timeZone);
  const inGap = offsetMs(settled, timeZone) !== offsetMs(guess, timeZone);
  return new Date(inGap ? guess : settled).toISOString();
}

// The local calendar date, as an <input type="date"> value.
export function toDateInputValue(iso, timeZone) {
  if (!iso) return '';
  const { year, month, day } = wallClock(new Date(iso), timeZone);
  return `${year}-${month}-${day}`;
}

/**
 * Only what differs from what the form was filled with: any other field may have changed on another
 * device, and must stay as stored.
 */
export function buildTourPatch({ filled, typed, createdAt }) {
  return {
    ...(typed.name !== filled.name && { name: typed.name.trim() }),
    ...(typed.description !== filled.description && { description: typed.description.trim() }),
    ...(typed.date !== filled.date && { createdAt: withUpdatedDate(createdAt, typed.date) }),
  };
}

/** The tours as just listed; one known before is kept, with its track, photos and stats. */
export function withKnownTours(listed, known) {
  const knownById = new Map(known.map((tour) => [tour.id, tour]));
  return listed.map((tour) => Object.assign(knownById.get(tour.id) ?? {}, tour));
}

export function removeToursById(tours, ids) {
  return tours.filter((tour) => !ids.includes(tour.id));
}

export function deletionFailureMessage({ succeededCount, totalCount }) {
  if (succeededCount === 0) return { key: 'toast.tourDeleteError', params: {} };
  return {
    key: 'toast.toursDeletedPartial',
    params: { deleted: succeededCount, count: totalCount },
  };
}

// The key a pending tour delete is filed under (ui/undoableAction.js), to hide it from a refetch.
export const tourKey = (tourId) => `tour:${tourId}`;

// A DELETE that finds nothing left to delete (another tab, a repeated request) still succeeded.
export const isDeleted = (response) => response.ok || response.status === 404;
