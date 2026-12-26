// @ts-check

import { placeKey } from './weatherHours.js';

/** @typedef {import('./weatherHours.js').Forecast} Forecast */
/** @typedef {{ forecast?: Forecast, isRefused?: boolean }} Outcome neither without a connection; `isRefused` where trying again is no use */

const MINUTE_MS = 60_000;
/** The service has new values a few times a day, and so have the pictures of the rain map. */
export const FRESH_MS = 120 * MINUTE_MS;
/**
 * What is older says nothing any more. Until then it is there while the service is down, and for a rider
 * who read it in the evening and opens the trip in the morning without a network.
 */
const KEPT_MS = 24 * 60 * MINUTE_MS;
export const PAUSE_MS = 15 * MINUTE_MS;
/** So that the address stays well under what servers take. */
export const MOST_PLACES = 60;

/**
 * Keeps the forecast of the places that are wanted: asked once, all together, again only when it is two
 * hours old, and not at all for a while after a refusal or two tries in vain.
 *
 * @param {{
 *   ask: (keys: string[]) => Promise<Outcome>,
 *   now: () => number,
 *   schedule: (callback: () => void, delayMs: number) => () => void,
 *   onChange: () => void,
 * }} options `ask` takes places by `placeKey` and never rejects; `schedule` answers how to cancel;
 *   `onChange` hears of an answer, of a failure, that a pause is over, and that other places are wanted
 *   of which something is known
 */
export function createForecastKeeper({ ask, now, schedule, onChange }) {
  /** @type {Forecast} */
  let forecast = new Map();
  /** @type {Map<string, number>} by place, also of one the service left out */
  const askedAtMs = new Map();
  /** @type {string[]} */
  let wanted = [];
  let isAsking = false;
  let pausedUntilMs = 0;
  let cancelWake = () => {};

  const ageOf = (/** @type {string} */ key) => now() - (askedAtMs.get(key) ?? -Infinity);
  const missing = () => wanted.filter((key) => ageOf(key) >= FRESH_MS);
  const known = () => wanted.filter((key) => ageOf(key) < KEPT_MS);
  const isPaused = () => now() < pausedUntilMs;

  async function askTwice(/** @type {string[]} */ keys) {
    const first = await ask(keys);
    return first.forecast || first.isRefused ? first : ask(keys);
  }

  async function askForMissing() {
    isAsking = true;
    for (let keys = missing(); keys.length > 0 && !isPaused(); keys = missing()) {
      const next = keys.slice(0, MOST_PLACES);
      const { forecast: answer } = await askTwice(next);
      if (answer) {
        for (const key of next) askedAtMs.set(key, now());
        forecast = new Map([...forecast, ...answer]);
      } else pausedUntilMs = now() + PAUSE_MS;
    }
    isAsking = false;
    onChange();
  }

  function goOn() {
    cancelWake();
    if (isAsking || missing().length === 0) return;
    if (isPaused()) cancelWake = schedule(onChange, pausedUntilMs - now());
    else askForMissing();
  }

  /** @returns {'none' | 'asking' | 'there' | 'down'} */
  function state() {
    if (wanted.length === 0) return 'none';
    if (isPaused() && missing().length > 0) return 'down';
    return known().length > 0 ? 'there' : 'asking';
  }

  return {
    /** Asks for what is missing of these places, unless it is asking already or pausing. @param {import('./weatherHours.js').Position[]} places */
    want(places) {
      const before = wanted.join(' ');
      wanted = [...new Set(places.map(placeKey))];
      goOn();
      if (wanted.join(' ') !== before && known().length > 0) onChange();
    },

    /**
     * Takes up what a page before this one was answered; what is known here is newer.
     *
     * @param {Forecast} older @param {number} olderAskedAtMs
     */
    learn(older, olderAskedAtMs) {
      const unknown = [...older].filter(([key]) => !askedAtMs.has(key));
      for (const [key] of unknown) askedAtMs.set(key, olderAskedAtMs);
      forecast = new Map([...unknown, ...forecast]);
    },

    /** Asks at once, also in a pause. */
    retry() {
      pausedUntilMs = 0;
      goOn();
    },

    /** Nobody looks any more; what is known stays. */
    stop() {
      wanted = [];
      cancelWake();
    },

    /** Of the places that are wanted; `isAsking` also while something is known of others, `askedAtMs` is when the oldest answer came, none without any. */
    status() {
      const keys = known();
      return {
        state: state(),
        isAsking: isAsking && missing().length > 0,
        forecast: new Map([...forecast].filter(([key]) => keys.includes(key))),
        askedAtMs:
          keys.length > 0 ? Math.min(...keys.map((key) => Number(askedAtMs.get(key)))) : undefined,
      };
    },
  };
}
