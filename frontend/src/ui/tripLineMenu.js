// The menu of the selected line: what can be done at the place on the day that was tapped.
import { setDaySettings, splitDay } from '../lib/tripBlocks.js';
import { insertStop } from '../lib/tripChanges.js';
import { dayKind, dayNumbers } from '../lib/tripDays.js';
import * as i18n from './i18n.js';
import * as dom from './tripDom.js';
import { setVisible } from './dom.js';
import { map } from './map.js';
import { openRoadChooser } from './roadChooser.js';
import { createRowMenu } from './rowMenu.js';
import { moveNight, openPlacesOnTheWay } from './tripScreens.js';
import { selectInTrip } from './tripSelection.js';
import { routes, trip } from './tripStore.js';
import { applyChange, say } from './tripTalk.js';

const t = i18n.t;

/** @typedef {import('../lib/tripDays.js').Position} Position */
/** @typedef {{ dayId: string, place: Position, leg: number }} Spot `leg` counts the stops of the day before it */

const menu = createRowMenu({
  menu: dom.tripLineMenu,
  elsewhere: () =>
    dom.tripDays.querySelector('[data-action="select-day"][aria-expanded="true"]') ?? dom.tripTitle,
});

const dayOf = (dayId) => trip().days.find(({ id }) => id === dayId);
/** Its name is looked up later (tripNaming.js). */
const unnamed = ({ lat, lon }) => ({ name: '', lat, lon });

/** Adds a stop at this place, and selects it. @param {Spot} spot @param {typeof applyChange} [apply] */
export function addStopAt({ dayId, place, leg }, apply = applyChange) {
  const stopId = crypto.randomUUID();
  const operation = insertStop(trip(), {
    dayId,
    stop: { id: stopId, ...unnamed(place) },
    index: leg,
  });
  if (!apply(operation, { label: t('trip.did.stopAdded') })) return;
  selectInTrip({ dayId, stopId });
  say(t('trip.did.stopAdded'));
}

const sleepAt = ({ dayId, place }) => moveNight({ dayId, place: unnamed(place) });

function splitAt({ dayId, place, leg }) {
  const day = dayOf(dayId);
  const operation = splitDay(trip(), {
    dayId,
    at: { beforeId: day.stops[leg]?.id ?? '', place: unnamed(place) },
    newDayId: crypto.randomUUID(),
    newStayId: crypto.randomUUID(),
  });
  const label = t('trip.did.daySplit', { number: dayNumbers(trip()).get(dayId) });
  if (applyChange(operation, { label })) say(label);
}

function closeRoadAt({ dayId, place: { lat, lon } }) {
  const avoid = [...(dayOf(dayId).avoid ?? []), { lat, lon }];
  const label = t('trip.did.closures');
  if (applyChange(setDaySettings(trip(), { dayId, settings: { avoid } }), { label })) say(label);
}

/** Which entries make sense there: with a stop still ahead a night can only split the day. @param {Spot} spot */
function offersAt({ dayId, leg }) {
  const { stops, end } = dayOf(dayId);
  const hasPoints = Boolean(routes().get(dayId)?.route?.points);
  // From a loop or the last day the rider comes back: the hotel is elsewhere on purpose.
  const leadsBack = end.kind === 'start' || dayKind(trip(), dayId) === 'loop';
  return {
    sleep: leg >= stops.length && !leadsBack,
    split: routes().has(dayId),
    roads: hasPoints,
  };
}

/** @param {Spot & { at: { x: number, y: number } }} spot `at` in the window */
export function openLineMenu({ at: { x, y }, ...spot }) {
  const { dayId } = spot;
  const { sleep, split, roads } = offersAt(spot);
  setVisible(dom.lineSleepButton, sleep);
  setVisible(dom.lineSplitButton, split);
  setVisible(dom.lineOtherRoadButton, roads);
  setVisible(dom.lineClosedButton, roads);
  menu.open({
    about: spot,
    label: t('trip.lineMenuAria', { number: dayNumbers(trip()).get(dayId) }),
    anchor: { top: y, left: x, right: x, bottom: y },
    // A place on the map, no button.
    opener: () => null,
  });
}

export const closeLineMenu = menu.close;

for (const [button, act] of [
  [dom.lineStopButton, addStopAt],
  [dom.lineSleepButton, sleepAt],
  [dom.lineNearbyButton, openPlacesOnTheWay],
  [dom.lineSplitButton, splitAt],
  [dom.lineOtherRoadButton, openRoadChooser],
  [dom.lineClosedButton, closeRoadAt],
]) {
  button.addEventListener('click', () => {
    const spot = menu.about();
    menu.close();
    act(spot);
  });
}
// It would stand beside another place than the one it is about.
map.on('movestart', menu.close);
