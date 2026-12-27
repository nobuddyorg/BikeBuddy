// @ts-check
'use strict';

const { setTimeout } = require('node:timers/promises');

const {
  toHits,
  toSearchHits,
  lacksSettlement,
  atTownHall,
  toPlaces,
} = require('./nominatimPlaces');
const { toStays, nearestStays } = require('./nominatimStays');
const { hopBetween } = require('./routeGeometry');

const REQUEST_TIMEOUT_MS = 5000;
// Nominatim's usage policy: at most one request a second, and answers are kept.
const REQUEST_INTERVAL_MS = 1000;
const MAX_QUEUE_MS = 5000;
const MAX_CACHED_ANSWERS = 500;

// Twice what the rider sees, since a town often comes as several hits.
const SEARCH_LIMIT = 10;
// About 11 km: the rough map area is enough to rank by.
const NEAR_VIEW = { latitudeDegrees: 0.7, longitudeDegrees: 1, decimals: 1 };
// About 10 km in each direction, around a position to about a kilometre.
const STAYS_VIEW = { latitudeDegrees: 0.1, longitudeDegrees: 0.15, decimals: 2 };
// The most Nominatim gives: it does not say which of them are the nearest.
const STAYS_LIMIT = 40;
// About 11 m.
const POSITION_DECIMALS = 4;
// A street with its town; closer zooms name single buildings.
const STREET_ZOOM = 16;
// The town or village, without its streets.
const TOWN_ZOOM = 10;
// Further away it is a county or a country, or the shore seen from a boat.
const MAX_TOWN_KM = 10;

const DID_NOT_ANSWER = 'the place service did not answer';

/** The place service is switched off, down, slow or refusing requests. */
class PlacesUnavailableError extends Error {}

/**
 * @typedef {{ lat: number, lon: number }} Position
 * @typedef {{ text: string, near?: Position, language: string }} TextSearch
 * @typedef {{ at: Position, language: string }} PositionLookup
 * @typedef {{ stays: true, at: Position, language: string }} StaysLookup
 * @typedef {{ town: true, at: Position, language: string }} TownLookup
 * @typedef {(lookup: TextSearch | PositionLookup | StaysLookup | TownLookup) =>
 *   Promise<(import('./nominatimPlaces').Place | import('./nominatimStays').Stay)[]>} FindPlaces
 */

const roundedTo = (decimals, { lat, lon }) => ({
  lat: Number(lat.toFixed(decimals)),
  lon: Number(lon.toFixed(decimals)),
});

/** The map area around a position: longitude before latitude, two opposite corners. */
function viewboxAround(position, { latitudeDegrees, longitudeDegrees, decimals }) {
  const { lat, lon } = roundedTo(decimals, position);
  return [
    lon - longitudeDegrees,
    lat - latitudeDegrees,
    lon + longitudeDegrees,
    lat + latitudeDegrees,
  ]
    .map((degrees) => degrees.toFixed(decimals))
    .join(',');
}

const requestPath = (endpoint, parameters) =>
  `/${endpoint}?${new URLSearchParams({ format: 'jsonv2', addressdetails: '1', ...parameters })}`;

/** @param {TextSearch} search */
const searchPath = ({ text, near, language }) =>
  requestPath('search', {
    q: text.replace(/\s+/g, ' '),
    limit: String(SEARCH_LIMIT),
    extratags: '1',
    namedetails: '1',
    'accept-language': language,
    ...(near && { viewbox: viewboxAround(near, NEAR_VIEW) }),
  });

/** `[key=value]` asks for objects of that kind near what the rest of the text names. */
const townHallPath = (town) =>
  requestPath('search', { q: `[amenity=townhall] ${town}`, limit: '1' });

/** Only a search knows it for certain. @param {import('./nominatimPlaces').Place} place */
function withoutKind(place) {
  const named = { ...place };
  delete named.kind;
  return named;
}

/** Hotels in a small area and nowhere else. @param {StaysLookup} lookup */
const staysPath = ({ at, language }) =>
  requestPath('search', {
    q: '[tourism=hotel]',
    limit: String(STAYS_LIMIT),
    extratags: '1',
    namedetails: '1',
    'accept-language': language,
    viewbox: viewboxAround(at, STAYS_VIEW),
    bounded: '1',
  });

/** @param {PositionLookup} lookup @param {number} zoom */
function reversePath({ at, language }, zoom) {
  const { lat, lon } = roundedTo(POSITION_DECIMALS, at);
  return requestPath('reverse', {
    lat: String(lat),
    lon: String(lon),
    zoom: String(zoom),
    'accept-language': language,
  });
}

/**
 * Spaces out the starts of requests; refuses one that would wait too long.
 *
 * @param {{ now: () => number, wait: (milliseconds: number) => Promise<unknown> }} clock
 */
function createPacer({ now, wait }) {
  let nextStartAt = 0;
  return async () => {
    const startAt = Math.max(now(), nextStartAt);
    const delay = startAt - now();
    if (delay > MAX_QUEUE_MS) throw new PlacesUnavailableError('too many lookups are waiting');
    nextStartAt = startAt + REQUEST_INTERVAL_MS;
    if (delay > 0) await wait(delay);
  };
}

/** The last answers used, for every rider alike. */
function createAnswerCache() {
  const answers = new Map();
  function remember(key, places) {
    answers.delete(key);
    answers.set(key, places);
    if (answers.size > MAX_CACHED_ANSWERS) answers.delete(answers.keys().next().value);
  }
  return { remember, recall: (key) => answers.get(key) };
}

/** @returns {never} without the cause, which can quote what the rider searched for */
function failUnanswered() {
  throw new PlacesUnavailableError(DID_NOT_ANSWER);
}

/** @param {Promise<Response>} answer */
async function readAnswer(answer) {
  const response = await answer.catch(failUnanswered);
  if (!response.ok) {
    throw new PlacesUnavailableError(`the place service answered ${response.status}`);
  }
  return response.json().catch(failUnanswered);
}

/** A search answers with a list, a position with one hit or an `error` that has no name. */
function readHits(answer, read) {
  try {
    return read([answer].flat());
  } catch {
    throw new PlacesUnavailableError('the place service gave an unreadable answer');
  }
}

/**
 * @param {{ url: string, userAgent: string, fetchPlaces?: typeof fetch, now?: () => number,
 *   wait?: (milliseconds: number) => Promise<unknown>, warn?: (message: string) => void }} options
 *   `userAgent` names the app, which the public server requires
 * @returns {{ findPlaces: FindPlaces }}
 */
function createNominatimClient({
  url,
  userAgent,
  fetchPlaces = fetch,
  now = Date.now,
  wait = setTimeout,
  warn = console.warn,
}) {
  const takeTurn = createPacer({ now, wait });
  const cache = createAnswerCache();

  async function ask(path, read) {
    await takeTurn();
    const answer = await readAnswer(
      fetchPlaces(`${url}${path}`, {
        headers: { 'User-Agent': userAgent },
        // Riders' searches go to the configured host and no other.
        redirect: 'error',
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      }),
    );
    return readHits(answer, read);
  }

  /** Moves the best hit to its town hall; not `isFinal` when a later search could still do so. */
  async function settled(hits) {
    if (!lacksSettlement(hits)) return { hits, isFinal: true };
    try {
      const atHall = (townHalls) => atTownHall(hits, townHalls);
      return { hits: await ask(townHallPath(hits[0].name), atHall), isFinal: true };
    } catch (failure) {
      if (!(failure instanceof PlacesUnavailableError)) throw failure;
      warn(`town hall not found: ${failure.message}`);
      return { hits, isFinal: false };
    }
  }

  async function placesFrom(key, askForHits) {
    const answer = cache.recall(key) ?? (await askForHits());
    // A kept answer too, so that the one unused for longest is forgotten first.
    if (answer.isFinal) cache.remember(key, answer);
    return toPlaces(answer.hits);
  }

  /** @param {TextSearch} search */
  const searchPlaces = (search) =>
    placesFrom(searchPath({ ...search, text: search.text.toLowerCase() }), async () =>
      settled(await ask(searchPath(search), toSearchHits)),
    );

  /** @param {PositionLookup} lookup @param {number} zoom */
  function placesAt(lookup, zoom) {
    const path = reversePath(lookup, zoom);
    return placesFrom(path, async () => ({ hits: await ask(path, toHits), isFinal: true }));
  }

  /** @param {PositionLookup} lookup */
  async function namePosition(lookup) {
    const places = await placesAt(lookup, STREET_ZOOM);
    // The stop stays where the rider put it; only what is said of it is Nominatim's.
    return places.map((place) => ({ ...withoutKind(place), ...lookup.at }));
  }

  /** The town a position lies in, at its own place. @param {TownLookup} lookup */
  async function townAt(lookup) {
    const { at } = lookup;
    const places = await placesAt(lookup, TOWN_ZOOM);
    return places
      .filter(
        ({ lat, lon }) => hopBetween([at.lat, at.lon], [lat, lon]).meters <= MAX_TOWN_KM * 1000,
      )
      .map(withoutKind);
  }

  /** @param {StaysLookup} lookup */
  async function staysNear(lookup) {
    const path = staysPath(lookup);
    const stays = cache.recall(path) ?? (await ask(path, toStays));
    cache.remember(path, stays);
    return nearestStays(stays, lookup.at);
  }

  /** @type {FindPlaces} */
  async function findPlaces(lookup) {
    if ('stays' in lookup) return staysNear(lookup);
    if ('town' in lookup) return townAt(lookup);
    return 'at' in lookup ? namePosition(lookup) : searchPlaces(lookup);
  }

  return { findPlaces };
}

/** Stands in for the client while no place service is configured. */
const placesSwitchedOff = {
  /** @type {FindPlaces} */
  findPlaces: async () => {
    throw new PlacesUnavailableError('place search is switched off');
  },
};

module.exports = { PlacesUnavailableError, createNominatimClient, placesSwitchedOff };
