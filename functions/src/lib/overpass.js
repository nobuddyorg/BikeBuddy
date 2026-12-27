// @ts-check
'use strict';

const { readCappedJson } = require('./cappedAnswer');
const { PlacesUnavailableError } = require('./nominatim');
const { nearbyQuery, toNearbyPlaces } = require('./overpassPlaces');

// The query itself ends after ten seconds.
const REQUEST_TIMEOUT_MS = 12_000;
const MAX_ANSWER_BYTES = 500_000;
// One request at a time for all riders, as a public server asks; whoever would be the fourth is told.
const MAX_UNDER_WAY = 3;
// Asked again while it refuses, a public server refuses for longer.
const SHORTEST_REST_MS = 60_000;
const LONGEST_REST_MS = 60 * 60 * 1000;
const TOO_MANY_REQUESTS = 429;
// A petrol station stays where it is for a few days.
const ANSWER_KEPT_MS = 3 * 24 * 60 * 60 * 1000;
const MAX_CACHED_ANSWERS = 300;
// About a kilometre: enough for a circle of ten, and less said of where the rider will be.
const POSITION_DECIMALS = 2;

/**
 * @typedef {{ kind: import('./overpassPlaces').NearbyKind, at: import('./overpassPlaces').Position }} NearbyLookup
 * @typedef {ReturnType<typeof toNearbyPlaces>} Nearby
 * @typedef {(lookup: NearbyLookup) => Promise<Nearby>} FindNearby
 */

const rounded = (degrees) => Number(degrees.toFixed(POSITION_DECIMALS));

/** The last answers used, for every rider alike. @param {() => number} now */
function createKeptAnswers(now) {
  /** @type {Map<string, { nearby: Nearby, askedAt: number }>} */
  const kept = new Map();
  return {
    /** @param {string} query */
    recall(query) {
      const answer = kept.get(query);
      kept.delete(query);
      if (!answer || now() - answer.askedAt >= ANSWER_KEPT_MS) return undefined;
      kept.set(query, answer);
      return answer.nearby;
    },
    /** @param {string} query @param {Nearby} nearby */
    remember(query, nearby) {
      kept.set(query, { nearby, askedAt: now() });
      const [oldest] = kept.keys();
      if (kept.size > MAX_CACHED_ANSWERS) kept.delete(oldest);
    },
  };
}

/** @param {any} answer Overpass answers 200 also where it ran out of time, with a remark */
function hasRunThrough({ elements, remark }) {
  return Array.isArray(elements) && !remark;
}

/** How long to leave the server alone, by its answer to one request too many. @param {Response} response */
function restAfter({ headers }) {
  const wantedMs = Number(headers.get('Retry-After')) * 1000;
  return Math.min(Math.max(wantedMs || 0, SHORTEST_REST_MS), LONGEST_REST_MS);
}

/**
 * Finds what a rider stops for with an Overpass server.
 *
 * @param {{ url: string, userAgent: string, fetchPlaces?: typeof fetch, now?: () => number }} options
 *   `url` of its interpreter; `userAgent` names the app
 * @returns {{ findNearby: FindNearby }}
 */
function createOverpassClient({ url, userAgent, fetchPlaces = fetch, now = Date.now }) {
  const answers = createKeptAnswers(now);
  let underWay = 0;
  let restsUntil = 0;
  /** @type {Promise<unknown>} */
  let last = Promise.resolve();

  /** @param {string} query */
  async function send(query) {
    const response = await fetchPlaces(url, {
      method: 'POST',
      headers: { 'User-Agent': userAgent },
      body: new URLSearchParams({ data: query }),
      // Riders' positions go to the configured host and no other.
      redirect: 'error',
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    if (!response.ok) {
      await response.body?.cancel();
      if (response.status === TOO_MANY_REQUESTS) restsUntil = now() + restAfter(response);
      throw new PlacesUnavailableError(`the Overpass server answered ${response.status}`);
    }
    const answer = await readCappedJson(response, { maxBytes: MAX_ANSWER_BYTES });
    if (!hasRunThrough(answer)) {
      throw new PlacesUnavailableError('the Overpass server ran out of time');
    }
    return answer;
  }

  /** @param {string} query */
  async function ask(query) {
    if (now() < restsUntil) {
      throw new PlacesUnavailableError('the Overpass server wants to be left alone for a while');
    }
    try {
      return await send(query);
    } catch (failure) {
      if (failure instanceof PlacesUnavailableError) throw failure;
      // Without the cause, which can quote the position.
      throw new PlacesUnavailableError('the Overpass server did not answer');
    }
  }

  /** @template T @param {() => Promise<T>} work @returns {Promise<T>} */
  async function inTurn(work) {
    if (underWay >= MAX_UNDER_WAY) {
      throw new PlacesUnavailableError('too many requests to the Overpass server are waiting');
    }
    underWay += 1;
    const turn = last.then(work);
    last = turn.catch(() => {});
    try {
      return await turn;
    } finally {
      underWay -= 1;
    }
  }

  /** @type {FindNearby} */
  async function findNearby({ kind, at }) {
    const query = nearbyQuery({ kind, at: { lat: rounded(at.lat), lon: rounded(at.lon) } });
    const known = answers.recall(query);
    if (known) return known;
    return inTurn(async () => {
      // Asked by somebody else meanwhile.
      const found = answers.recall(query);
      if (found) return found;
      const nearby = toNearbyPlaces(await ask(query), kind);
      answers.remember(query, nearby);
      return nearby;
    });
  }

  return { findNearby };
}

/** Stands in for the client while no Overpass server is configured. */
const nearbySwitchedOff = {
  /** @type {FindNearby} */
  findNearby: async () => {
    throw new PlacesUnavailableError('the search for places on the way is switched off');
  },
};

module.exports = { createOverpassClient, nearbySwitchedOff };
