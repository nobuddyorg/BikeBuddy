// Asks Open-Meteo for the weather of the open trip's places, and keeps it as long as the page is open.
import { createForecastKeeper } from '../lib/forecastKeeper.js';
import { forecastAddress, readAnswer } from '../lib/forecastRequest.js';
import { announce, WEATHER_CHANGED } from './events.js';

/** For a copy with advertising or subscriptions, `false`: Open-Meteo is free for others only (host-your-own.md). */
export const SHOWS_WEATHER = true;

const ANSWER_LIMIT_MS = 10_000;
const SERVER_ERROR = 500;

/** Nothing that says who asks goes along. @param {string[]} keys @returns {Promise<import('../lib/forecastKeeper.js').Outcome>} */
async function ask(keys) {
  try {
    const response = await fetch(forecastAddress(keys), {
      credentials: 'omit',
      signal: AbortSignal.timeout(ANSWER_LIMIT_MS),
    });
    if (!response.ok) return { isRefused: response.status < SERVER_ERROR };
    return { forecast: readAnswer(await response.json(), keys) };
  } catch (error) {
    console.warn(error); // no connection, too slow, or an answer that is none
    return {};
  }
}

let isAnnounced = false;

/** The keeper may say it while the panel is being drawn, which hears of it once that is done. */
function announceSoon() {
  if (isAnnounced) return;
  isAnnounced = true;
  queueMicrotask(() => {
    isAnnounced = false;
    announce(WEATHER_CHANGED);
  });
}

export const forecastKeeper = createForecastKeeper({
  ask,
  now: () => Date.now(),
  schedule(callback, delayMs) {
    const timer = setTimeout(callback, delayMs);
    return () => clearTimeout(timer);
  },
  onChange: announceSoon,
});
