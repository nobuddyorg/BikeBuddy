// The cards of the days: one that counts, days of rest in a row, and one that is skipped.
import { formatDay, formatDistance, formatDuration } from '../lib/format.js';
import { REST_COLOUR } from '../lib/lineColours.js';
import { endPlace } from '../lib/tripNames.js';
import * as i18n from './i18n.js';
import { createIcon, createTextSpan } from './dom.js';
import * as dom from './tripDom.js';
import { showItems } from './keyedList.js';
import { createLineDisc } from './lineDisc.js';
import { dayRides } from './dayRides.js';
import { isRidden, riddenText } from './plannedVsRidden.js';
import { bindDayDrag } from './tripDrag.js';
import { dayDetails } from './tripDayDetails.js';
import { createWeather, weatherOfDay } from './tripDayWeather.js';
import {
  createActionButton,
  createGrip,
  createGroup,
  createMenuAction,
  createParagraph,
  createTextAction,
  createWarning,
} from './tripElements.js';
import { loadSentences } from './tripLoads.js';
import { routeStatus } from './tripRoutes.js';

const t = i18n.t;

/** @typedef {import('./tripKnown.js').Known} Known */

function figureTexts({ distanceKm, durationSeconds, isEstimate }, state) {
  const locale = i18n.intlLocale();
  const texts = [formatDistance(distanceKm, locale), formatDuration(durationSeconds, locale)];
  if (!isEstimate) return texts;
  const [distance, duration] = texts.map((value) => t('trip.about', { value }));
  return [distance, state === 'asking' ? t('trip.calculating') : duration];
}

/** So that a line ends between two figures, never within one. @param {string} text */
const inOnePiece = (text) => text.replaceAll(' ', '\u00a0');

/** "Planned 212 km, ridden 231 km" may still break at the comma, on a narrow screen. @param {Known} known @param {string} dayId */
const riddenFigures = (known, dayId) =>
  riddenText(known, dayId).split(', ').map(inOnePiece).join(', ');

function metaOf(day, known) {
  const { dates, figures } = known;
  const date = dates.get(day.id);
  const figure = figures.get(day.id);
  const ridden = riddenFigures(known, day.id);
  return [
    date && formatDay(date, i18n.intlLocale()),
    day.end.kind === 'open' && t('trip.noEnd'),
    ...(figure && !ridden ? figureTexts(figure, routeStatus(day.id).state) : []),
  ]
    .filter(Boolean)
    .map(inOnePiece)
    .concat(ridden || [])
    .join(' · ');
}

function nameOf({ day, kind }, { names, numbers }) {
  if (kind === 'rest' && !day.title) return t('trip.restDay', { count: 1 });
  if (kind === 'loop' && !day.title) return t('trip.loopDay');
  return names.get(day.id) || t('trip.day', { number: numbers.get(day.id) });
}

const tagsOf = ({ transfer, optional, planB }) =>
  [
    transfer && t('trip.transferDay'),
    optional && t('trip.optionalDay'),
    planB && t('trip.planB'),
  ].filter(Boolean);

/** Beside the figures it is about; what it means is said in the opened day, and to a screen reader here. */
function createWarningSign(warnings) {
  const sign = document.createElement('span');
  sign.className = 'trip-warning-sign';
  sign.dataset.testid = 'trip-warning-sign';
  sign.append(createIcon('warning'), createTextSpan('visually-hidden', warnings.join(' ')));
  return sign;
}

function createText({ name, meta, tags = [], warnings = [] }) {
  const text = document.createElement('span');
  text.className = 'trip-row-text';
  // The spaces keep the parts apart in the button's name.
  text.append(createTextSpan('trip-row-name', name));
  const figures = createTextSpan('trip-row-meta', meta);
  // In front of them, so that it is never left alone on a line.
  if (warnings.length > 0) figures.prepend(createWarningSign(warnings), ' ');
  if (meta) text.append(' ', figures);
  for (const tag of tags) text.append(' ', createTextSpan('trip-tag', tag));
  return text;
}

/** Days more than a week ahead say so, as nobody knows them well. @param {ReturnType<typeof weatherOfDay>} weather */
function createDayWeather({ look, isTrend }) {
  const weather = document.createElement('span');
  weather.className = 'trip-day-weather';
  weather.dataset.testid = 'trip-day-weather';
  weather.append(createWeather(look));
  if (!isTrend) return weather;
  const trend = createTextSpan('trip-day-trend', t('weather.trend'));
  trend.dataset.testid = 'trip-day-trend';
  weather.append(' ', trend);
  return weather;
}

function createHead({ dayId, isSelected, disc, text, weather }) {
  const head = createActionButton({
    action: 'select-day',
    ids: { dayId },
    className: 'trip-row-main',
  });
  head.dataset.testid = 'trip-day-head';
  head.setAttribute('aria-expanded', String(isSelected));
  const number = document.createElement('span');
  number.className = 'trip-number';
  number.append(createLineDisc(disc));
  head.append(number, createText(text));
  if (weather.look) head.append(' ', createDayWeather(weather));
  return head;
}

const createDayMenu = ({ dayId, label }) =>
  createMenuAction({ action: 'day-menu', ids: { dayId }, label, menu: dom.tripDayMenu });

function createCard({ kind, dayIds }) {
  const card = document.createElement('li');
  card.className = `trip-day trip-day-${kind}`;
  card.dataset.testid = 'trip-day';
  card.dataset.dayIds = dayIds.join(' ');
  return card;
}

/** A finger drags by the grip, a mouse anywhere on the head. */
function createLine({ dayId, card, head, menuLabel }) {
  const grip = createGrip();
  head.prepend(grip);
  bindDayDrag({ dayId, row: card, button: head, grip });
  return createGroup({ className: 'trip-row' }, [head, createDayMenu({ dayId, label: menuLabel })]);
}

/** Why the day has no route, with its own way out. */
function createProblem({ dayId, problem }) {
  const text = createParagraph({ className: '', text: problem || t('trip.noRoute') });
  const retry = createTextAction({
    action: 'retry-route',
    ids: { dayId },
    label: t('sidebar.retry'),
  });
  return createGroup({ className: 'trip-day-problem' }, [text, retry]);
}

/**
 * The card of a day: its head selects it, and what belongs to the selected one opens inside.
 *
 * @param {ReturnType<typeof import('../lib/tripDays.js').readDays>[number]} reading
 * @param {{ known: Known, selection: import('./tripSelection.js').Selection }} drawn
 */
export function dayCard(reading, { known, selection }) {
  const { day, kind } = reading;
  const dayId = day.id;
  // A hotel is selected with the day before it, which then stays closed.
  const isSelected = selection.dayId === dayId && selection.stayId === '';
  const number = known.numbers.get(dayId);
  const { state, problem } = routeStatus(dayId);
  const warnings = loadSentences(known, dayId);
  const weather = weatherOfDay(reading, known);
  const head = {
    dayId,
    isSelected,
    disc: {
      number,
      colour: known.colours.get(dayId)?.colour ?? REST_COLOUR,
      isPlanned: kind !== 'rest' && !isRidden(day),
    },
    text: {
      name: nameOf(reading, known),
      meta: metaOf(day, known),
      tags: tagsOf(day),
      warnings: [...warnings, ...weather.warnings],
    },
    weather,
  };
  const menuLabel = t('trip.dayMenuAria', { number });
  const itemsOf = (card) => [
    {
      key: 'head',
      look: head,
      create: () => createLine({ dayId, card, menuLabel, head: createHead(head) }),
    },
    ...(isSelected
      ? warnings.map((text) => ({ key: text, create: () => createWarning(text) }))
      : []),
    ...(state === 'failed'
      ? [{ key: 'problem', look: problem, create: () => createProblem({ dayId, problem }) }]
      : []),
    ...(isSelected ? dayRides(known, dayId) : []),
    ...(isSelected ? dayDetails(reading, { known, selection }) : []),
  ];
  return {
    key: `day ${dayId} ${kind}`,
    create: () => createCard({ kind, dayIds: [dayId] }),
    update(card) {
      card.classList.toggle('selected', isSelected);
      card.style.setProperty('--line-colour', head.disc.colour);
      showItems(card, itemsOf(card));
    },
  };
}

function restDates(dayIds, dates) {
  const shown = [dayIds[0], dayIds.at(-1)].flatMap((id) => dates.get(id) ?? []);
  return [...new Set(shown)].map((date) => formatDay(date, i18n.intlLocale())).join(' – ');
}

/** Days of rest in a row as one, "4–6"; a press opens the first. @param {string[]} dayIds @param {{ known: Known }} drawn */
export function restCard(dayIds, { known }) {
  const { numbers, dates, readings } = known;
  const [dayId] = dayIds;
  const range = [dayId, dayIds.at(-1)].map((id) => numbers.get(id));
  const head = {
    dayId,
    isSelected: false,
    disc: { number: [...new Set(range)].join('–'), colour: REST_COLOUR },
    text: { name: t('trip.restDay', { count: dayIds.length }), meta: restDates(dayIds, dates) },
    // Several days have no weather in common.
    weather: dayIds.length === 1 ? weatherOfDay(readings.get(dayId), known) : { warnings: [] },
  };
  return {
    key: `rests ${dayId}`,
    look: [head, dayIds],
    create() {
      const card = createCard({ kind: 'rest', dayIds });
      card.append(createGroup({ className: 'trip-row' }, [createHead(head)]));
      return card;
    },
  };
}

function skippedName(trip, day) {
  const places = [day.stops[0], endPlace(trip, day.end)];
  return day.title || places.find((place) => place?.name)?.name || t('trip.skipped');
}

/** Out of the trip but not lost: it comes back from its menu. @param {import('../lib/tripDays.js').Day} day @param {{ known: Known }} drawn */
export function skippedCard(day, { known: { trip } }) {
  const name = skippedName(trip, day);
  return {
    key: `skipped ${day.id}`,
    look: name,
    create() {
      const card = createCard({ kind: 'skipped', dayIds: [day.id] });
      const meta = name === t('trip.skipped') ? '' : t('trip.skipped');
      const text = createText({ name, meta });
      const menu = createDayMenu({ dayId: day.id, label: `${t('trip.skipped')}: ${name}` });
      card.append(createGroup({ className: 'trip-row' }, [text, menu]));
      return card;
    },
  };
}
