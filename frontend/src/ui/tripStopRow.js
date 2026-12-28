// The places of an opened day, one below the other with the time the rider is there.
import { formatCoordinates } from '../lib/planner.js';
import { formatClock } from '../lib/format.js';
import * as i18n from './i18n.js';
import { createTextSpan } from './dom.js';
import * as dom from './tripDom.js';
import { createStopDrag } from './tripDrag.js';
import {
  createActionButton,
  createGrip,
  createGroup,
  createMenuAction,
  createTextAction,
  minutesLabel,
} from './tripElements.js';
import { showItems } from './keyedList.js';
import { createWeather } from './tripDayWeather.js';

const t = i18n.t;

/** Its position, as long as nobody knows a name. @param {{ name?: string, lat: number, lon: number }} place */
export const placeName = (place) => place.name || formatCoordinates(place, i18n.intlLocale());

/** '' where the route is not known yet. @param {number | undefined} minute */
const clockText = (minute) => (minute === undefined ? '' : formatClock(minute));

/** When the rider is there, and below it the weather then, where it is known. */
function createTime({ minute, sky }) {
  const time = createTextSpan('trip-stop-time', clockText(minute));
  time.dataset.testid = 'trip-stop-time';
  if (sky) time.append(' ', createWeather(sky));
  return time;
}

function createPlaceText({ name, meta }) {
  const text = document.createElement('span');
  text.className = 'trip-row-text';
  text.append(createTextSpan('trip-stop-name', name));
  if (meta) text.append(' ', createTextSpan('trip-row-meta', meta));
  return text;
}

/** What is particular about a stop: only passed, how long it takes, and a full tank after it. */
function visitText({ through, visitMinutes, filledUp }) {
  return [
    through ? t('trip.stopThrough') : visitMinutes && minutesLabel(visitMinutes),
    filledUp && t('trip.filledUp'),
  ]
    .filter(Boolean)
    .join(' · ');
}

function createStopRow({ dayId, stop, minute, sky, bindDrag }) {
  const stopId = stop.id;
  const ids = { dayId, stopId };
  const name = placeName(stop);
  const row = document.createElement('li');
  row.className = 'trip-stop';
  row.dataset.testid = 'trip-stop';
  const button = createActionButton({ action: 'select-stop', ids, className: 'trip-row-main' });
  const grip = createGrip();
  button.append(
    grip,
    createTime({ minute, sky }),
    ' ',
    createPlaceText({ name, meta: visitText(stop) }),
  );
  bindDrag({ row, button, grip, stopId });
  const label = t('trip.stopMenuAria', { name });
  row.append(button, createMenuAction({ action: 'stop-menu', ids, label, menu: dom.tripStopMenu }));
  return row;
}

/** What a list of stops was made with, for the rows it gets later. @type {WeakMap<Element, ReturnType<typeof createStopDrag>>} */
const drags = new WeakMap();

/** The stops between the two ends, to be put in another order by dragging; `skyAt` answers the weather there. */
export const stopList = ({ day, arrivals, skyAt, selectedStopId }) => ({
  key: 'stops',
  create() {
    const list = document.createElement('ol');
    list.className = 'trip-stops';
    list.dataset.testid = 'trip-stops';
    drags.set(list, createStopDrag(list));
    return list;
  },
  update(list) {
    const bindDrag = drags.get(list);
    const items = day.stops.map((stop, index) => {
      const minute = arrivals[index + 1];
      const sky = skyAt(stop, minute);
      return {
        key: stop.id,
        look: [stop, minute, sky],
        create: () => createStopRow({ dayId: day.id, stop, minute, sky, bindDrag }),
        update(row) {
          const isSelected = stop.id === selectedStopId;
          row.classList.toggle('selected', isSelected);
          row.firstElementChild.setAttribute('aria-pressed', String(isSelected));
        },
      };
    });
    showItems(list, items);
  },
});

function createDepartInput(dayId) {
  const input = document.createElement('input');
  input.type = 'time';
  input.required = true;
  Object.assign(input.dataset, { field: 'departMinute', dayId, testid: 'trip-field-departMinute' });
  return input;
}

/** When the day begins: typed here, and set with every change. */
export const departRow = ({ dayId, departMinute }) => ({
  key: 'depart',
  create() {
    const depart = document.createElement('label');
    depart.className = 'trip-depart';
    depart.append(createTextSpan('', t('trip.leaveAt')), ' ', createDepartInput(dayId));
    return depart;
  },
  update(row) {
    const input = row.querySelector('input');
    const text = formatClock(departMinute);
    // Not under the fingers: half a time typed is a time as well.
    if (input !== document.activeElement && input.value !== text) input.value = text;
  },
});

function createMoveButton({ action, dayId, about }) {
  const button = createTextAction({ action, ids: { dayId }, label: t('trip.moveNight') });
  button.append(createTextSpan('visually-hidden', `: ${about}`));
  return button;
}

/**
 * Where the day begins or ends, and the button that changes it.
 *
 * @param {{ key: 'start' | 'end', name: string, minute?: number, sky?: object,
 *   move: { action: string, dayId: string, about: string } }} place
 */
export const placeRow = ({ key, name, minute, sky, move }) => ({
  key,
  look: [name, minute, sky, move],
  create() {
    const row = createGroup({ className: 'trip-place' }, [
      createTime({ minute, sky }),
      createTextSpan('trip-stop-name', name),
    ]);
    row.dataset.testid = `trip-day-${key}`;
    row.append(createMoveButton(move));
    return row;
  },
});
