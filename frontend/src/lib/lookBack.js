// @ts-check

import { photoKey } from './collectionView.js';
import { collectionTotals } from './collections.js';
import { lineOfRoute, straightLine } from './dayLine.js';
import { distanceKm } from './earthDistance.js';
import { REST_COLOUR } from './lineColours.js';
import { dateOf } from './localDates.js';
import { routePointSets } from './routes.js';
import { dayOfRide } from './searchDates.js';
import { dayColours, dayDates, dayNumbers, readDays } from './tripDays.js';
import { endPlace, startPlaces } from './tripNames.js';

/** @typedef {import('./tripDays.js').Trip} Trip */
/** @typedef {ReturnType<typeof readDays>[number]} Reading */
/** @typedef {[number, number]} LatLon */
/** @typedef {import('./collectionView.js').Picture & { lat?: number, lon?: number, takenAt?: string }} Photo a photo with its signed links, and where it was taken if it says so */
/** @typedef {{ title: string, text: string, quote: string }} PartText as the rider wrote it, '' where nothing is written */
/**
 * @typedef {{
 *   km?: number, climbMetres?: number, highestMetres?: number, movingSeconds?: number, averageKmh?: number,
 *   plannedKm?: number,
 * }} Figures all but `plannedKm` are of what was ridden; one that is missing is unknown, which is not zero
 */
/**
 * A ridden or planned day of a trip, days of rest in a row, or a ride or planned route of a collection.
 *
 * @typedef {{
 *   id: string, kind: 'ridden' | 'planned' | 'rest', number: number, count: number,
 *   colour: string, dashed: boolean, date: string, name: string, places: string[],
 *   lines: LatLon[][], figures: Figures, text: PartText, pictures: Photo[], tourIds: string[],
 * }} Part `id`: of the day (of the first one of several), the ride or the plan; `number` as on its line
 *   and in its list; `count`: how many days it stands for; `date` 'YYYY-MM-DD' or ''; `lines` of what
 *   was ridden, or else planned; `pictures` at most PICTURES_OF_PART
 */
/**
 * @typedef {{
 *   id: string, kind: 'trip' | 'collection', name: string, description: string, from: string, to: string,
 *   parts: Part[], totals: Figures & Lacking & { ridden: number, planned: number },
 *   cover?: Photo, photos: Photo[], placesFromStart: { name: string, km: number }[],
 * }} LookBack `from` and `to`: 'YYYY-MM-DD' or ''; `totals.ridden` and `.planned` count parts, its
 *   figures only what was ridden; `photos` are those of the slide show, in the order of the parts;
 *   `placesFromStart`: how far those that name the days of a trip lie from where it starts
 */
/** @typedef {{ withoutTime?: string[], withoutClimb?: string[] }} Lacking the ids of the parts whose rides do not all say how long they moved or climbed */
/** @typedef {import('./collections.js').Tour & { heatmapData?: LatLon[], segmentStarts?: number[], images?: any[] }} Ride */

const PICTURES_OF_PART = 4;
const STOPS_IN_NAME = 2;

const NO_TEXT = { title: '', text: '', quote: '' };

/** Without the keys nothing is known for. @param {Record<string, unknown>} values @returns {Record<string, any>} */
const known = (values) =>
  Object.fromEntries(Object.entries(values).filter(([, value]) => value !== undefined));

const knowsMovingTime = (/** @type {Ride} */ { movingSeconds }) => Number(movingSeconds) > 0;

/**
 * Sums are of what is known, so this is what they leave out.
 *
 * @param {{ id: string, rides: Ride[] }[]} parts @returns {Lacking}
 */
export function lackingIn(parts) {
  const idsWithout = (/** @type {(ride: Ride) => boolean} */ isKnown) => {
    const lacking = parts.filter(({ rides }) => !rides.every(isKnown));
    return lacking.length > 0 ? lacking.map(({ id }) => id) : undefined;
  };
  return /** @type {Lacking} */ (
    known({
      withoutTime: idsWithout(knowsMovingTime),
      withoutClimb: idsWithout(({ elevationGain }) => typeof elevationGain === 'number'),
    })
  );
}

/** An average only where each ride says how long it moved. @param {Ride[]} rides */
function averageOf(rides, { distance = 0, movingSeconds = 0 }) {
  const isKnown = rides.length > 0 && rides.every(knowsMovingTime);
  return isKnown ? (distance / movingSeconds) * 3600 : undefined;
}

/** @param {Ride[]} rides */
function ridden(rides) {
  const totals = collectionTotals(rides);
  return known({
    km: totals.distance,
    climbMetres: totals.elevationGain,
    highestMetres: totals.maxElevation,
    movingSeconds: totals.movingSeconds,
    averageKmh: averageOf(rides, totals),
  });
}

/** Spread over all of them, the first one among them. @template T @param {T[]} all @param {number} most @returns {T[]} */
export function spread(all, most) {
  const count = Math.min(all.length, most);
  return Array.from({ length: count }, (_, index) => all[Math.floor((index * all.length) / count)]);
}

/** @param {Ride} ride @returns {Photo[]} */
function photosOfRide({ id: tourId, images }) {
  if (!images) return [];
  return images
    .filter(({ url }) => url)
    .map(({ id: imageId, ...image }) => ({ tourId, imageId, ...image }));
}

const linesOf = (/** @type {Ride[]} */ rides) =>
  routePointSets(rides).filter((/** @type {LatLon[]} */ points) => points.length > 1);

/** @param {string} createdAt */
const localDateOf = (createdAt) => dayOfRide(createdAt).map(dateOf)[0] ?? '';

/** @param {string[]} dates */
const endsOf = (dates) => {
  const inOrder = dates.filter(Boolean).sort();
  return { from: inOrder[0] ?? '', to: inOrder[inOrder.length - 1] ?? '' };
};

/** @param {Part[]} parts @param {Ride[]} rides */
const totalsOf = (parts, rides) => ({
  ...ridden(rides),
  ...lackingIn(
    parts.map(({ id, tourIds }) => ({
      id,
      rides: rides.filter((ride) => tourIds.includes(ride.id)),
    })),
  ),
  ridden: parts.filter(({ kind }) => kind === 'ridden').length,
  planned: parts.filter(({ kind }) => kind === 'planned').length,
});

/** @param {Reading} reading @param {import('./tripRoutes.js').DayRoute} [dayRoute] @returns {LatLon[][]} */
function plannedLines({ from, day, to }, dayRoute) {
  if (dayRoute?.route) return [lineOfRoute(dayRoute.route).points];
  const places = [from, ...day.stops, to].filter(({ unknown }) => !unknown);
  return places.length > 1 ? [straightLine(places).points] : [];
}

/** Nothing to say of it but that there was one. @param {Part} [part] */
const isPlainRest = (part) => part?.kind === 'rest' && !part.text.title && !part.text.text;

/** Days of rest in a row are one line. @param {Part[]} parts */
function withRestsJoined(parts) {
  /** @type {Part[]} */
  const joined = [];
  for (const part of parts) {
    const last = joined[joined.length - 1];
    if (isPlainRest(part) && isPlainRest(last)) last.count += 1;
    else joined.push({ ...part });
  }
  return joined;
}

/** Two are enough to tell a day from others. @param {import('./tripDays.js').Day} day */
const stopsToName = ({ stops, skippedStops }) =>
  spread(
    stops.filter(({ id, name }) => name && !skippedStops?.includes(id)),
    STOPS_IN_NAME,
  );

/**
 * A trip looked back on. Where a day has rides these count, else its plan is shown as planned.
 *
 * @param {{
 *   trip: Trip & { id: string }, routes: Map<string, import('./tripRoutes.js').DayRoute>, tours: Ride[],
 *   ownCover?: Photo,
 * }} held `tours`: the rider's; what a ride does not know yet is missing from the figures
 * @returns {LookBack}
 */
export function lookBackOfTrip({ trip, routes, tours, ownCover }) {
  const [numbers, dates] = [dayNumbers(trip), dayDates(trip)];
  const [colours, starts] = [dayColours(trip), startPlaces(trip)];
  const byId = new Map(tours.map((tour) => [tour.id, tour]));
  const ridesOf = (/** @type {string[] | undefined} */ ids) =>
    ids?.flatMap((tourId) => /** @type {Ride[]} */ (byId.get(tourId) ?? [])) ?? [];

  /** @type {LookBack['placesFromStart']} */
  const placesFromStart = [];
  const parts = readDays(trip).map((reading) => {
    const { day, kind } = reading;
    const { id, title, note, tourIds, end } = day;
    const rides = ridesOf(tourIds);
    const isRidden = rides.length > 0;
    const isRest = kind === 'rest';
    const plannedKm = routes.get(id)?.route?.distanceKm;
    const [from, to] = [starts.get(id), endPlace(trip, end)];
    // Three days round from one hotel would else have the same name. A stop near the start could tell the home.
    const isRound = from?.name === to?.name && from?.name !== trip.start.name;
    const named = [from, ...(isRound ? stopsToName(day) : []), to].flatMap((place) =>
      place?.name ? [place] : [],
    );
    placesFromStart.push(
      ...named.map((place) => ({ name: place.name, km: distanceKm(trip.start, place) })),
    );
    const places = [...new Set(named.map((place) => place.name))];
    const plan = isRest ? [] : plannedLines(reading, routes.get(id));
    const restOrPlan = isRest ? 'rest' : 'planned';
    return /** @type {Part} */ ({
      id,
      kind: isRidden ? 'ridden' : restOrPlan,
      number: numbers.get(id),
      count: 1,
      ...(colours.get(id) ?? { colour: REST_COLOUR, dashed: false }),
      date: dates.get(id) ?? rides.map(({ createdAt }) => localDateOf(createdAt)).sort()[0] ?? '',
      name: title.trim() || places.join(' – '),
      places,
      lines: isRidden ? linesOf(rides) : plan,
      figures: { ...ridden(rides), ...known({ plannedKm }) },
      text: { ...NO_TEXT, title: title.trim(), text: note.trim() },
      pictures: spread(rides.flatMap(photosOfRide), PICTURES_OF_PART),
      tourIds: rides.map(({ id: tourId }) => tourId),
    });
  });
  const joined = withRestsJoined(parts);
  const photos = joined.flatMap(({ pictures }) => pictures);
  const ofTrip = ridesOf(trip.days.flatMap(({ tourIds = [] }) => tourIds)).flatMap(photosOfRide);
  const chosen = trip.cover && photoKey(trip.cover);
  const cover = ownCover ?? ofTrip.find((photo) => photoKey(photo) === chosen) ?? photos[0];
  return {
    id: trip.id,
    kind: 'trip',
    name: trip.name,
    description: trip.description,
    ...endsOf(parts.map(({ date }) => date)),
    parts: joined,
    totals: totalsOf(joined, ridesOf(parts.flatMap(({ tourIds }) => tourIds))),
    ...(cover && { cover }),
    photos,
    placesFromStart,
  };
}

/** Where a photo was taken is known from its ride. @param {Ride} tour @param {Photo[]} highlights */
function photosAmong({ id, images }, highlights) {
  const own = new Map(images?.map((image) => [photoKey({ tourId: id, imageId: image.id }), image]));
  return highlights.flatMap((photo) => {
    const image = own.get(photoKey(photo));
    if (!image) return [];
    const { lat, lon, takenAt } = image;
    return [{ ...photo, ...known({ lat, lon }), ...(takenAt && { takenAt }) }];
  });
}

/**
 * A collection looked back on, or anything that holds rides and planned routes in the same way, such as a
 * year. What is still planned counts in no figure.
 *
 * @param {{
 *   collection: { id: string, name: string, description: string, texts: import('./collections.js').RideText[] },
 *   items: { id: string, name: string, number: number, colour: string, dashed: boolean, tour?: Ride,
 *     plan?: any }[],
 *   highlights: import('./collectionView.js').Highlights,
 * }} view as `viewOf` (ui/collectionSaving.js) has it
 * @returns {LookBack}
 */
export function lookBackOfCollection({ collection, items, highlights }) {
  const { id, name, description, texts } = collection;
  const { chosen, suggested, cover } = highlights;
  const textOf = (/** @type {string} */ itemId) => {
    const { title, text, quote } = texts.find(({ tourId }) => tourId === itemId) ?? NO_TEXT;
    return { title, text, quote };
  };
  const photosOf = items.map(({ tour }) =>
    tour ? photosAmong(tour, [...chosen, ...suggested]) : [],
  );
  const parts = items.map(
    ({ tour, plan, ...item }, index) =>
      /** @type {Part} */ ({
        ...item,
        kind: tour ? 'ridden' : 'planned',
        count: 1,
        date: tour ? localDateOf(tour.createdAt) : '',
        places: plan?.places ?? [],
        lines: tour ? linesOf([tour]) : linesOf([{ ...plan, heatmapData: plan.outline }]),
        figures: tour ? ridden([tour]) : known({ plannedKm: plan.distanceKm }),
        text: textOf(item.id),
        pictures: photosOf[index].slice(0, PICTURES_OF_PART),
        tourIds: tour ? [tour.id] : [],
      }),
  );
  const rides = /** @type {Ride[]} */ (items.map(({ tour }) => tour).filter(Boolean));
  return {
    id,
    kind: 'collection',
    name,
    description,
    ...endsOf(parts.map(({ date }) => date)),
    parts,
    totals: totalsOf(parts, rides),
    ...(cover && { cover }),
    photos: photosOf.flat(),
    placesFromStart: [],
  };
}

/** What the slide show runs through: the cover first, unless it comes later among them. @param {LookBack} lookBack */
export function slidesOf({ cover, photos }) {
  const isThere = photos.some((photo) => cover && photoKey(photo) === photoKey(cover));
  return cover && !isThere ? [cover, ...photos] : photos;
}

/** What is replayed, compared and counted. @param {LookBack} lookBack */
export const riddenParts = ({ parts }) => parts.filter(({ kind }) => kind === 'ridden');
