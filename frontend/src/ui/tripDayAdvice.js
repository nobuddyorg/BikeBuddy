// "Rain on your way 11:10 to 12:00", when to leave instead, and what weather adds to "Worth a look".
import { rainAdvice } from '../lib/rainAdvice.js';
import { setDaySettings } from '../lib/tripBlocks.js';
import { dayNumbers } from '../lib/tripDays.js';
import { weatherHints } from '../lib/weatherHints.js';
import * as i18n from './i18n.js';
import { createIcon, createTextSpan } from './dom.js';
import { localToday, minuteOfDay } from './localToday.js';
import { createGroup, createTextAction } from './tripElements.js';
import { applyWithUndo } from './tripNotice.js';
import { weatherWords } from './tripSentences.js';
import { trip } from './tripStore.js';

const t = i18n.t;

/** @typedef {import('./tripKnown.js').Known} Known */

/** As the rules of the weather take it. @param {Known} known */
const asKnownNow = (known) => ({
  ...known,
  forecast: known.weather.forecast,
  today: localToday(),
  nowMinute: minuteOfDay(),
});

/** Where the way is dry, and where nobody knows or the rain map says otherwise; `isAsking` while that may still come. */
function sentencesOf({ rain, looksDry, isDisputed, isAsking }) {
  if (looksDry) return { icon: 'sky-clear', text: t('weather.looksDry') };
  const { spells, unknownMinutes } = rain;
  const doubts = [
    isDisputed && t('weather.disagree'),
    unknownMinutes > 0 && !isAsking && t('weather.partlyUnknown'),
  ].filter(Boolean);
  const texts = [
    ...(spells.length > 0 ? [weatherWords().rainOnWay(spells)] : []),
    doubts.join(' '),
  ];
  return {
    icon: spells.length > 0 ? 'sky-rain' : 'sky-overcast',
    text: texts.filter(Boolean).join('. '),
  };
}

function createAdvice({ icon, text, dayId, better }) {
  const sentence = createGroup({ className: 'trip-advice-text' }, [
    createIcon(icon),
    createTextSpan('', text),
  ]);
  const advice = createGroup({ className: 'trip-advice' }, [sentence]);
  advice.dataset.testid = 'trip-advice';
  if (better) {
    const ids = { dayId, minute: better.departMinute };
    const label = weatherWords().departure(better);
    advice.append(createTextAction({ action: 'leave-at', ids, label }));
  }
  return advice;
}

/** For the opened day. @type {typeof import('./tripDayWeather.js').weatherNotes} */
export function dayAdvice({ day: { id: dayId } }, known) {
  // Without any forecast nobody has to be told that a part is missing.
  if (known.weather.forecast.size === 0) return [];
  const advice = rainAdvice(dayId, asKnownNow(known));
  if ('none' in advice) return [];
  const { isAsking } = known.weather;
  const look = { ...sentencesOf({ ...advice, isAsking }), dayId, better: advice.better };
  if (look.text === '') return [];
  return [{ key: 'advice', look, create: () => createAdvice(look) }];
}

/** Of the kinds storm, thunderstorm, ice, slippery, frost, rain, dryStart and dryOrder. @param {Known} known @returns {import('../lib/tripHints.js').Hint[]} */
export const adviceHints = (known) =>
  known.weather.forecast.size === 0 ? [] : weatherHints(asKnownNow(known));

/** What the button "Leave at 13:00" does. @param {HTMLElement} button with `data-day-id` and `data-minute` */
export function leaveAt({ dataset: { dayId, minute } }) {
  const settings = { departMinute: Number(minute) };
  applyWithUndo(setDaySettings(trip(), { dayId, settings }), {
    label: t('trip.did.daySettings', { number: dayNumbers(trip()).get(dayId) }),
  });
}
