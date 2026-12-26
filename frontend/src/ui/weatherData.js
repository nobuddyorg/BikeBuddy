// Asks Open-Meteo for the weather of the open trip's places, and keeps it as long as the page is open.
import { createForecastKeeper } from '../lib/forecastKeeper.js';
import { forecastAddress, readAnswer } from '../lib/forecastRequest.js';
import { announce, OFFLINE_CHANGED, WEATHER_CHANGED, whenAnnounced } from './events.js';
import { offline } from './offlineState.js';

/** For a copy with advertising or subscriptions, `false`: Open-Meteo is free for others only (host-your-own.md). */
export const SHOWS_WEATHER = true;

const ANSWER_LIMIT_MS = 10_000;
const SERVER_ERROR = 500;

/** By place, as the service answered: what is read from it holds functions, which no copy can keep. */
const answered = new Map();

/** @param {any[]} answers one for each of the places @param {string[]} keys */
function read(answers, keys) {
  const forecast = readAnswer(answers, keys);
  keys.forEach((key, index) => answered.set(key, answers[index]));
  return forecast;
}

/** Nothing that says who asks goes along. @param {string[]} keys @returns {Promise<import('../lib/forecastKeeper.js').Outcome>} */
async function ask(keys) {
  if (offline.since()) return {};
  try {
    const response = await fetch(forecastAddress(keys), {
      credentials: 'omit',
      signal: AbortSignal.timeout(ANSWER_LIMIT_MS),
    });
    if (!response.ok) return { isRefused: response.status < SERVER_ERROR };
    return { forecast: read([await response.json()].flat(), keys) };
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

/** What is known for the trip that is open, for its copy on this device. @returns {{ keys: string[], answers: any[], askedAtMs: number } | undefined} */
export function forecastToKeep() {
  const { forecast, askedAtMs } = forecastKeeper.status();
  const keys = [...forecast.keys()];
  return keys.length > 0
    ? { keys, answers: keys.map((key) => answered.get(key)), askedAtMs }
    : undefined;
}

/** Takes up what such a copy holds. @param {NonNullable<ReturnType<typeof forecastToKeep>>} kept */
export const learnForecast = ({ keys, answers, askedAtMs }) =>
  forecastKeeper.learn(read(answers, keys), askedAtMs);

// A try without a network was no refusal of the service, whose pause it would else keep.
whenAnnounced(OFFLINE_CHANGED, () => {
  if (!offline.since()) forecastKeeper.retry();
});
