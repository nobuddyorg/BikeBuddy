// The weather of a day of the open trip: one symbol and one temperature on its card, those of each
// place in the opened day, and beside them warnings, "Trend", or from when on there will be a forecast.
import { dayWeather } from '../lib/dayWeather.js';
import { formatDay } from '../lib/format.js';
import { forecastFrom, reachOf } from '../lib/forecastReach.js';
import { wayOf } from '../lib/rainAdvice.js';
import { hoursAt } from '../lib/weatherHours.js';
import * as i18n from './i18n.js';
import { createIcon, createTextSpan } from './dom.js';
import { localToday, minuteOfDay } from './localToday.js';
import { createParagraph, createWarning } from './tripElements.js';
import { weatherWords } from './tripSentences.js';
import { SHOWS_WEATHER } from './weatherData.js';

const t = i18n.t;

/** @typedef {import('./tripKnown.js').Known} Known */
/** @typedef {Parameters<typeof import('./tripDayCard.js').dayCard>[0]} Reading */
/** @typedef {{ temperature: string, icon: string, sky: string }} Look what is shown of an hour, in words */

/** @param {Pick<import('../lib/weatherHours.js').Hour, 'temperature' | 'code' | 'isDay'>} hour @returns {Look} */
function lookOf(hour) {
  const words = weatherWords();
  const { text, icon } = words.sky(hour);
  return { temperature: words.temperature(hour.temperature), icon, sky: text };
}

/**
 * What is known of a day, empty without a date or a forecast.
 *
 * @param {Reading} reading @param {Known} known
 * @returns {{ look?: Look, isTrend?: boolean, warnings: string[] }}
 */
export function weatherOfDay(reading, known) {
  const { day, to } = reading;
  const date = known.dates.get(day.id);
  const { forecast } = known.weather;
  if (!date || forecast.size === 0) return { warnings: [] };
  const { hour, reach, warnings } = dayWeather({
    date,
    forecast,
    today: localToday(),
    nowMinute: minuteOfDay(),
    way: wayOf(day.id, known),
    ...(!to.unknown && { place: to }),
  });
  return {
    ...(hour && { look: lookOf(hour), isTrend: reach === 'trend' }),
    warnings: warnings.map(weatherWords().warning),
  };
}

/**
 * The weather at a place of the day when the rider is there, nothing where that is not known.
 *
 * @param {{ dayId: string, place: import('../lib/tripDays.js').Position, minute?: number }} visit
 * @param {Known} known
 * @returns {Look | undefined}
 */
export function weatherAt({ dayId, place, minute }, { dates, weather: { forecast } }) {
  const date = dates.get(dayId);
  if (!date || minute === undefined) return undefined;
  const hour = hoursAt({ forecast, place, date, minute });
  return 'unknown' in hour ? undefined : lookOf(hour);
}

/** The symbol says what it means to a screen reader only: beside the temperature it is clear enough. @param {Look} look */
export function createWeather({ temperature, icon, sky }) {
  const weather = document.createElement('span');
  weather.className = 'trip-sky';
  weather.dataset.testid = 'trip-sky';
  weather.title = sky;
  weather.append(createIcon(icon), createTextSpan('visually-hidden', sky), ' ', temperature);
  return weather;
}

const noteOf = (key, text) => ({
  key,
  look: text,
  create() {
    const note = createParagraph({ className: 'trip-weather-note', text });
    note.dataset.testid = 'trip-weather-note';
    return note;
  },
});

/** For the opened day. @param {Reading} reading @param {Known} known @returns {Parameters<typeof import('./keyedList.js').showItems>[1]} */
export function weatherNotes(reading, known) {
  const date = known.dates.get(reading.day.id);
  if (!date || !SHOWS_WEATHER) return [];
  const reach = reachOf({ date, today: localToday() });
  if (reach === 'far') {
    const from = formatDay(forecastFrom(date), i18n.intlLocale());
    return [noteOf('forecast-from', t('weather.forecastFrom', { date: from }))];
  }
  const { look, warnings } = weatherOfDay(reading, known);
  return [
    ...warnings.map((text) => ({ key: text, create: () => createWarning(text) })),
    ...(look && reach === 'trend' ? [noteOf('trend', t('weather.trendHint'))] : []),
  ];
}
