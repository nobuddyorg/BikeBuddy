// "Roads": what a day has otherwise than the whole trip, folded away until it is wanted.
import { inheritedSettings } from '../lib/tripDays.js';
import * as i18n from './i18n.js';
import { createIcon, createTextSpan } from './dom.js';
import { askForPace, createPaceHints, paceOffer } from './paceHint.js';
import {
  choicesWith,
  createGroup,
  createSetting,
  createTextAction,
  minutesLabel,
} from './tripElements.js';

const t = i18n.t;

const BREAK_MINUTES = [0, 10, 15, 20, 30, 45, 60];
const MOTORWAY_KM = [0, 5, 10, 20, 30, 50, 100];
const MOTORWAY_SIDES = {
  start: 'trip.motorwayAtStart',
  end: 'trip.motorwayAtEnd',
  both: 'trip.motorwayAtBoth',
};

/** What "Same as the whole trip" takes back. */
export const ROAD_FIELDS = ['breakMinutes', 'motorwayKm', 'motorwayAt', 'curvy'];

/** The day whose roads are unfolded, also after they were drawn anew. */
let unfoldedDayId = '';

export const breakOptions = (value) =>
  choicesWith(BREAK_MINUTES, value).map((minutes) => ({
    value: minutes,
    label: minutesLabel(minutes),
  }));

export function motorwayOptions(value) {
  const wholeKm = new Intl.NumberFormat(i18n.intlLocale(), { style: 'unit', unit: 'kilometer' });
  return choicesWith(MOTORWAY_KM, value).map((km) => ({ value: km, label: wholeKm.format(km) }));
}

function createCurvy({ dayId, curvy }) {
  const check = document.createElement('input');
  check.type = 'checkbox';
  check.checked = curvy;
  Object.assign(check.dataset, { field: 'curvy', dayId, testid: 'trip-field-curvy' });
  const label = document.createElement('label');
  label.className = 'planner-check trip-check';
  label.append(check, createTextSpan('', t('planner.curvy')));
  return label;
}

/** A day without a route has none yet: which one it will be decides that. */
function motorwaySettings({ dayId, motorwayKm, motorwayAt }) {
  if (motorwayKm === undefined) return [];
  const limit = createSetting({
    field: 'motorwayKm',
    dayId,
    label: t('planner.motorway'),
    value: motorwayKm,
    options: motorwayOptions(motorwayKm),
  });
  if (motorwayKm === 0) return [limit];
  const side = createSetting({
    field: 'motorwayAt',
    dayId,
    label: t('trip.motorwayAt'),
    value: motorwayAt,
    options: Object.entries(MOTORWAY_SIDES).map(([value, key]) => ({ value, label: t(key) })),
  });
  return [limit, side];
}

/** @param {Record<string, any>} settings @param {import('./tripKnown.js').Known} known */
function createRoads(settings, known) {
  const { dayId, breakMinutes, transfer, hasStops, avoided, isOwn, pace, isRidden } = settings;
  const roads = document.createElement('details');
  roads.className = 'trip-roads';
  roads.dataset.testid = 'trip-roads';
  roads.open = dayId === unfoldedDayId;
  roads.addEventListener('toggle', () => {
    if (roads.open) {
      unfoldedDayId = dayId;
      if (!isRidden) askForPace(known);
    } else if (unfoldedDayId === dayId) {
      unfoldedDayId = '';
    }
  });
  const summary = document.createElement('summary');
  summary.append(createTextSpan('', t('trip.settings')), createIcon('chevron-right'));
  const fields = [
    createSetting({
      field: 'breakMinutes',
      dayId,
      label: t('trip.breaks'),
      value: breakMinutes,
      options: breakOptions(breakMinutes),
    }),
    ...createPaceHints(dayId, pace),
    // A transfer day takes any motorway.
    ...(transfer ? [] : motorwaySettings(settings)),
    ...(transfer || hasStops ? [] : [createCurvy(settings)]),
  ];
  if (avoided > 0) {
    const label = t('trip.openRoads');
    fields.push(
      createGroup({ className: 'trip-closures' }, [
        createTextSpan('', t('trip.avoided', { count: avoided })),
        createTextAction({ action: 'open-roads', ids: { dayId }, label }),
      ]),
    );
  }
  if (isOwn) {
    const label = t('trip.asTrip');
    fields.push(createTextAction({ action: 'roads-as-trip', ids: { dayId }, label }));
  }
  roads.append(summary, createGroup({ className: 'trip-roads-fields' }, fields));
  return roads;
}

/** @param {import('../lib/tripDays.js').Day} day @param {import('./tripKnown.js').Known} known */
export function roadSettings(day, known) {
  const { trip } = known;
  const { breakMinutes, motorwayKm, motorwayAt, curvy } = {
    ...inheritedSettings(trip, day.id),
    ...day,
  };
  // What was ridden needs no other plan.
  const isRidden = Boolean(day.tourIds?.length);
  const settings = {
    dayId: day.id,
    breakMinutes,
    motorwayKm,
    motorwayAt,
    curvy,
    transfer: day.transfer === true,
    hasStops: day.stops.length > 0,
    avoided: day.avoid?.length ?? 0,
    isRidden,
    pace: isRidden ? undefined : paceOffer(known, breakMinutes),
    isOwn: ROAD_FIELDS.some((field) => day[field] !== undefined),
  };
  return { key: 'roads', look: settings, create: () => createRoads(settings, known) };
}
