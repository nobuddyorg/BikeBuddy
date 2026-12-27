// What a year has beside its map and its records: the kilometres of each month, and the year before.
import { formatDistance } from '../lib/format.js';
import { monthNames } from '../lib/collectionRuleWords.js';
import { besideYearBefore } from '../lib/riddenYears.js';
import { yearWords } from '../lib/yearWords.js';
import { createTextSpan, setVisible } from './dom.js';
import * as i18n from './i18n.js';
import { localToday } from './localToday.js';
import * as dom from './lookBackDom.js';
import { state } from './state.js';

const NOTHING = '–';

/** @param {{ className: string, share: number }} look `share` of the longest one, from 0 to 1 */
function createBar({ className, share }) {
  const bar = document.createElement('span');
  bar.className = className;
  bar.style.width = `${share * 100}%`;
  return bar;
}

function createMonth({ month, name, longest, yearBefore, hasBefore }) {
  const said = (km) => (km > 0 ? formatDistance(km, i18n.intlLocale()) : NOTHING);
  const { km, beforeKm } = month;
  const bars = document.createElement('span');
  bars.className = 'year-month-bars';
  bars.setAttribute('aria-hidden', 'true');
  bars.append(
    createBar({ className: 'year-bar', share: km / longest }),
    ...(hasBefore ? [createBar({ className: 'year-bar-before', share: beforeKm / longest })] : []),
  );
  const row = document.createElement('li');
  row.className = 'year-month';
  row.dataset.testid = 'year-month';
  row.append(
    createTextSpan('year-month-name', name),
    ' ',
    bars,
    createTextSpan('year-month-km', said(km)),
  );
  if (hasBefore) {
    const before = `${yearBefore}: ${said(beforeKm)}`;
    // For a pointer; the text for all others.
    row.title = before;
    row.append(createTextSpan('visually-hidden', ` (${before})`));
  }
  return row;
}

function createLegendEntry({ year, className }) {
  const mark = createTextSpan(className, '');
  mark.setAttribute('aria-hidden', 'true');
  const entry = document.createElement('li');
  entry.append(mark, String(year));
  return entry;
}

/** Called on each drawing of a year. @param {number} year */
export function renderYearMonths(year) {
  const { isRunning, km, before, months } = besideYearBefore({
    ...{ tours: state.tours, year },
    today: localToday(),
  });
  const locale = i18n.intlLocale();
  const words = yearWords({ t: i18n.t, locale });
  const byToday = before.km > 0 ? words.byToday(before) : '';
  dom.yearCompared.textContent = isRunning ? byToday : words.compared({ km, before });
  const hasBefore = months.some(({ beforeKm }) => beforeKm > 0);
  const longest = Math.max(...months.flatMap((month) => [month.km, month.beforeKm]));
  setVisible(dom.yearMonths, km > 0);
  setVisible(dom.yearLegend, hasBefore);
  dom.yearLegend.replaceChildren(
    createLegendEntry({ year, className: 'year-bar' }),
    createLegendEntry({ year: before.year, className: 'year-bar-before' }),
  );
  const names = monthNames(locale);
  dom.yearMonthList.replaceChildren(
    ...months.map((month, index) =>
      createMonth({ month, name: names[index], longest, yearBefore: before.year, hasBefore }),
    ),
  );
}
