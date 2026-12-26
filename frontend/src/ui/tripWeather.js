// The weather of the open trip: asked of Open-Meteo by this browser, kept for the session, and what
// there is to say about it once for all days. Whoever draws hears of news as WEATHER_CHANGED.
import { formatClock } from '../lib/format.js';
import { weatherPlaces } from '../lib/weatherPlaces.js';
import * as i18n from './i18n.js';
import { hideElement, setVisible } from './dom.js';
import { announce, WEATHER_CHANGED } from './events.js';
import { localToday, minuteOfDay } from './localToday.js';
import { forecastKeeper, SHOWS_WEATHER } from './weatherData.js';
import * as dom from './weatherDom.js';

const t = i18n.t;

/**
 * `state` is 'none' where no day is within the forecast, 'asking' the first time, 'there', or 'down'
 * during a pause; `askedAtMinute` is the rider's clock when the answer came, for "As of 08:00". What was
 * known before stays in `forecast` while it is asked again, `isAsking` then.
 *
 * @typedef {{
 *   state: 'none' | 'asking' | 'there' | 'down', isAsking: boolean,
 *   forecast: import('../lib/weatherHours.js').Forecast, askedAtMinute?: number,
 * }} Weather
 */

/** What is known now, without asking. @returns {Weather} */
export function weather() {
  const { state, isAsking, forecast, askedAtMs } = forecastKeeper.status();
  return {
    state,
    isAsking,
    forecast,
    ...(askedAtMs && { askedAtMinute: minuteOfDay(new Date(askedAtMs)) }),
  };
}

// The button stays while it is asked again, so that the focus has a place.
let isRetrying = false;

function textOf({ state, askedAtMinute }) {
  if (state === 'asking') return t('weather.loading');
  return [
    state === 'down' && t('weather.unavailable'),
    askedAtMinute !== undefined && t('weather.asOf', { time: formatClock(askedAtMinute) }),
  ]
    .filter(Boolean)
    .join(' ');
}

function render() {
  const known = weather();
  isRetrying &&= known.state === 'asking';
  const text = textOf(known);
  // Written again, a screen reader would say it again.
  if (dom.tripWeatherText.textContent !== text) dom.tripWeatherText.textContent = text;
  setVisible(dom.tripWeather, known.state !== 'none');
  setVisible(dom.tripWeatherCredit, known.askedAtMinute !== undefined);
  const hadFocus = document.activeElement === dom.retryWeatherButton;
  setVisible(dom.retryWeatherButton, known.state === 'down' || isRetrying);
  if (hadFocus && dom.retryWeatherButton.classList.contains('hidden')) {
    dom.tripWeatherCredit.focus({ preventScroll: true });
  }
}

/**
 * Asks for what is missing or too old, and draws `#trip-weather`. Called on each drawing of the panel:
 * it neither asks nor announces twice for the same.
 *
 * @param {import('./tripKnown.js').Known} known
 */
export function showWeather({ readings, routes, dates }) {
  if (!SHOWS_WEATHER) return;
  forecastKeeper.want(weatherPlaces({ readings, routes, dates, today: localToday() }));
  render();
}

/** For the panel that closes; what was answered stays for the session. */
export function leaveWeather() {
  forecastKeeper.stop();
  isRetrying = false;
  hideElement(dom.tripWeather);
}

dom.retryWeatherButton.addEventListener('click', () => {
  isRetrying = true;
  forecastKeeper.retry();
  render();
});

// A phone that was put away for hours has an old forecast, and perhaps another day.
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) announce(WEATHER_CHANGED);
});
