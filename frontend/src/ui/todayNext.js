// The next stop or the end of the day: how far, about when, and the weather there.
import { formatClock, formatDistance } from '../lib/format.js';
import * as i18n from './i18n.js';
import { createTextSpan, setVisible } from './dom.js';
import * as dom from './todayDom.js';
import { createWeather, weatherAt } from './tripDayWeather.js';
import { placeName } from './tripStopRow.js';

const t = i18n.t;

const FIGURE = 'today-next-figure';

/** @param {import('../lib/todayView.js').NextPlace} next */
function figuresOf({ km, arriveMinute }) {
  if (arriveMinute === undefined) return [];
  return [
    createTextSpan(FIGURE, formatDistance(km, i18n.intlLocale())),
    createTextSpan(FIGURE, t('today.arrival', { time: formatClock(arriveMinute) })),
  ];
}

/** @param {import('./todayPanel.js').Shown} shown */
export function showNext({ today: { next, dayId }, known }) {
  setVisible(dom.todayNext, next !== undefined);
  if (!next) return;
  const sky = weatherAt({ dayId, place: next, minute: next.arriveMinute }, known);
  dom.nextLabel.textContent = t(next.stopId ? 'today.next' : 'today.last');
  dom.nextName.textContent = placeName(next);
  const figures = [...figuresOf(next), ...(sky ? [createWeather(sky)] : [])];
  // The spaces keep them apart for a screen reader.
  dom.nextFigures.replaceChildren(...figures.flatMap((figure) => [figure, ' ']));
  setVisible(dom.nextFigures, figures.length > 0);
  setVisible(dom.nextEstimate, next.isEstimate === true);
  dom.todayNext.style.setProperty('--line-colour', known.colours.get(dayId)?.colour ?? '');
}
