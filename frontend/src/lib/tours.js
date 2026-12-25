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

// An exact name beats a prefix, a word start, a substring, every word apart, then any scattered
// subsequence.
const EXACT_SCORE = 1000;
const PREFIX_SCORE = 900;
const WORD_START_SCORE = 800;
const SUBSTRING_SCORE = 600;
const EVERY_WORD_SCORE = 500;
const SUBSEQUENCE_CEILING = 400;
// Pushes a description hit below every name hit, however weak.
const DESCRIPTION_PENALTY = 1000;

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

// The base letter, small, or a space for what separates the words of a file name. One UTF-16 unit
// for each, so a position in the folded text is the same one in the original.
const foldUnit = (unit) =>
  unit === '_' || unit === '-' ? ' ' : unit.normalize('NFD')[0].toLowerCase();

const fold = (text) => text.split('').map(foldUnit).join('');

const wordsOf = (query) => fold(query).split(/\s/).filter(Boolean);

const NO_MATCH = { matched: false, score: 0, indices: [] };
const NEUTRAL_MATCH = { matched: true, score: 0, indices: [] };

// Every query character in order; a miss or an empty query highlights nothing.
export function fuzzyMatchIndices(query, text) {
  const needle = wordsOf(query).join(' ');
  const haystack = fold(text || '');
  const indices = [];
  for (let position = 0; position < haystack.length; position++) {
    if (haystack[position] === needle[indices.length]) indices.push(position);
  }
  const matched = indices.length === needle.length;
  return { matched, indices: matched ? indices : [] };
}

function contiguousScore({ haystack, needle, start }) {
  if (haystack === needle) return EXACT_SCORE;
  if (start === 0) return PREFIX_SCORE;
  if (haystack[start - 1] === ' ') return WORD_START_SCORE;
  return SUBSTRING_SCORE;
}

const indexRange = ({ start, length }) => Array.from({ length }, (_, offset) => start + offset);

// The query as one run, or else each of its words that is there, in any order.
function runsOf(words, haystack) {
  const needle = words.join(' ');
  const sought = haystack.includes(needle) ? [needle] : words;
  return sought
    .map((run) => ({ start: haystack.indexOf(run), length: run.length }))
    .filter(({ start }) => start !== -1);
}

function contiguousMatch({ words, haystack }) {
  const needle = words.join(' ');
  const start = haystack.indexOf(needle);
  const runs = runsOf(words, haystack);
  const indices = runs.flatMap(indexRange);
  if (start !== -1) {
    return { matched: true, score: contiguousScore({ haystack, needle, start }), indices };
  }
  const matched = runs.length === words.length;
  return { matched, score: matched ? EVERY_WORD_SCORE : 0, indices };
}

// Any contiguous run outranks a scatter, and a tight scatter outranks a sprawling one. The indices
// are the letters that made the match, so a highlight shows what the ranking used (#774); a miss
// still marks the words found, as the description may hold the others.
export function matchScore(query, text) {
  const words = wordsOf(query);
  if (words.length === 0) return NEUTRAL_MATCH;
  const contiguous = contiguousMatch({ words, haystack: fold(text) });
  if (contiguous.matched) return contiguous;
  const { matched, indices } = fuzzyMatchIndices(query, text);
  if (!matched) return contiguous;
  const span = indices[indices.length - 1] - indices[0] + 1;
  return { matched: true, score: Math.max(1, SUBSEQUENCE_CEILING - span), indices };
}

// A description is long enough to hold almost any scatter of letters, so only whole words count.
export function substringMatch(query, text) {
  const words = wordsOf(query);
  if (words.length === 0) return NEUTRAL_MATCH;
  const match = contiguousMatch({ words, haystack: fold(text) });
  return match.matched ? match : NO_MATCH;
}

function relevance({ tour, query }) {
  const byName = matchScore(query, tour.name || '');
  if (byName.matched) return [{ tour, score: byName.score }];
  // Together with the name, which may hold some of the words.
  const byDescription = substringMatch(query, `${tour.name || ''} ${tour.description || ''}`);
  if (!byDescription.matched) return [];
  return [{ tour, score: byDescription.score - DESCRIPTION_PENALTY }];
}

const EXCERPT_CONTEXT = 30;
const ELLIPSIS = '…';

// The part of a description around its first hit, so a row listed for its description shows why.
export function descriptionExcerpt(query, description) {
  const text = description || '';
  const runs = runsOf(wordsOf(query), fold(text)).sort((a, b) => a.start - b.start);
  if (!runs[0]?.length) return { text: '', indices: [] };
  const [{ start, length }] = runs;
  const from = Math.max(0, start - EXCERPT_CONTEXT);
  const to = Math.min(text.length, start + length + EXCERPT_CONTEXT);
  const prefix = from > 0 ? ELLIPSIS : '';
  const suffix = to < text.length ? ELLIPSIS : '';
  return {
    text: prefix + text.slice(from, to) + suffix,
    indices: runs
      .flatMap(indexRange)
      .filter((index) => index < to)
      .map((index) => prefix.length + index - from),
  };
}

// Relevance first; the chosen sort breaks ties, and is the only order without a query.
export function visibleTours({ tours, sort, search, locale }) {
  const byKey = sorters(locale);
  const sorter = byKey[sort] || byKey[DEFAULT_SORT];
  // Without a query every tour matches neutrally, so the chosen sort alone decides.
  return tours
    .flatMap((tour) => relevance({ tour, query: search || '' }))
    .sort((a, b) => b.score - a.score || sorter(a.tour, b.tour))
    .map(({ tour }) => tour);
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

export function tourListView({ tours, sort, search, locale, page, inViewBounds }) {
  const scoped = inViewBounds ? toursInView(tours, inViewBounds) : tours;
  const visible = visibleTours({ tours: scoped, sort, search, locale });
  return {
    ...paginate({ items: visible, page, pageSize: PAGE_SIZE }),
    visibleCount: visible.length,
    totalCount: tours.length,
    filtered: Boolean(inViewBounds) || search.trim() !== '',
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
