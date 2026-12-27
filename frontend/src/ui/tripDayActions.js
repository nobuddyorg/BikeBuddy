// What the menu of a day does, by the names lib/dayOffers.js offers it under.
import { dayStep } from '../lib/dayOffers.js';
import { halfwayOf } from '../lib/dayPlaces.js';
import { cutText, formatDistance } from '../lib/format.js';
import { areaOf } from '../lib/placeArea.js';
import {
  addDay,
  addLoopDay,
  joinDays,
  removeDay,
  restoreDay,
  reverseDay,
  setPlanB,
  skipDay,
  splitDay,
} from '../lib/tripBlocks.js';
import { endTrip } from '../lib/tripChanges.js';
import { dayNumbers } from '../lib/tripDays.js';
import { variantOf } from '../lib/tripDayOperations.js';
import { duplicateDay } from '../lib/tripCopies.js';
import { hotelAtTheEnd } from '../lib/tripHotels.js';
import { MAX_NAME_LENGTH } from '../lib/tripLimits.js';
import * as i18n from './i18n.js';
import { lookUpPlaces } from './mapServices.js';
import { askChoice } from './tripChoice.js';
import { copyDayToPlans, downloadDay, makeDayMovable } from './tripDayFiles.js';
import { toggleDay } from './tripDaySettings.js';
import { openDayDialog } from './tripForms.js';
import { chooseRide } from './dayRides.js';
import { moveDayBy } from './tripMoves.js';
import { openLoopDialog, openMoveNight, openPlacesOnTheWay } from './tripScreens.js';
import { selectInTrip } from './tripSelection.js';
import { placeName } from './tripStopRow.js';
import { routes, trip } from './tripStore.js';
import { applyWithUndo } from './tripNotice.js';
import { applyChange, applyTogether } from './tripTalk.js';

const t = i18n.t;

const HALFWAY = 'halfway';

const newId = () => crypto.randomUUID();
const dayOf = (dayId) => trip()?.days.find(({ id }) => id === dayId);
const did = (key, dayId) => ({ label: t(key, { number: dayNumbers(trip()).get(dayId) ?? '' }) });

const step = (dayId, by) => moveDayBy({ dayId, move: dayStep(trip(), { dayId, step: by }) });

/** The night at half the way gets the name of what is there, if that can be found out. */
async function halfwayNight(dayId) {
  const { beforeId, lat, lon } = halfwayOf(routes().get(dayId).route, dayOf(dayId));
  const { answer } = await lookUpPlaces({ at: { lat, lon } });
  const { name = '', ...found } = answer?.places[0] ?? {};
  const place = { name: cutText(name, MAX_NAME_LENGTH), lat, lon, ...areaOf(found) };
  return { beforeId, place };
}

async function split(dayId) {
  const day = dayOf(dayId);
  const route = routes().get(dayId)?.route;
  const halfway = route && formatDistance(halfwayOf(route, day).km, i18n.intlLocale());
  const chosen = await askChoice({
    title: t('trip.splitAt'),
    choices: [
      ...(route ? [{ value: HALFWAY, label: t('trip.splitHalf', { distance: halfway }) }] : []),
      ...day.stops.map((stop) => ({ value: stop.id, label: placeName(stop) })),
    ],
  });
  if (!chosen || !dayOf(dayId)) return;
  const at = chosen === HALFWAY ? await halfwayNight(dayId) : { stopId: chosen };
  if (!dayOf(dayId)) return;
  const operation = splitDay(trip(), { dayId, at, newDayId: newId(), newStayId: newId() });
  applyChange(operation, did('trip.did.daySplit', dayId));
}

function addLoop(dayId) {
  const newDayId = newId();
  // It has no stop yet: opened, it asks for one.
  if (applyChange(addLoopDay(trip(), { dayId, newDayId }), { label: t('trip.did.dayAdded') })) {
    selectInTrip({ dayId: newDayId });
  }
}

/** The day as it is, to be changed after switching to it; a stop is in the trip only once. */
function addPlanB(dayId) {
  const plan = variantOf(dayOf(dayId));
  const stops = plan.stops.map((stop) => ({ ...stop, id: newId() }));
  applyChange(setPlanB(trip(), { dayId, planB: { ...plan, stops } }), {
    label: t('trip.did.planB'),
  });
}

function duplicate(dayId) {
  const labels = did('trip.did.dayDuplicated', dayId);
  applyChange(duplicateDay(trip(), { dayId, newId }), labels);
}

/** @type {Record<string, (dayId: string) => unknown>} */
export const DAY_ACTIONS = {
  note: openDayDialog,
  chooseRide,
  async mark(dayId) {
    const { markAsRidden } = await import('./markAsRidden.js');
    await markAsRidden(dayId);
  },
  earlier: (dayId) => step(dayId, -1),
  later: (dayId) => step(dayId, 1),
  reverse: (dayId) =>
    applyChange(reverseDay(trip(), { dayId }), did('trip.did.dayReversed', dayId)),
  loop: addLoop,
  suggestLoop: (dayId) => openLoopDialog({ dayId }),
  nearby: (dayId) => openPlacesOnTheWay({ dayId }),
  split,
  join: (dayId) => applyWithUndo(joinDays(trip(), { dayId }), { label: t('trip.did.daysJoined') }),
  duplicate,
  planB: addPlanB,
  movable: makeDayMovable,
  transfer: (dayId) => toggleDay(dayId, 'transfer'),
  optional: (dayId) => toggleDay(dayId, 'optional'),
  skip: (dayId) => applyWithUndo(skipDay(trip(), { dayId }), { label: t('trip.did.daySkipped') }),
  endHere: (dayId) => applyWithUndo(endTrip(trip(), { dayId }), did('trip.did.ended', dayId)),
  restore: (dayId) =>
    applyChange(restoreDay(trip(), { dayId }), { label: t('trip.did.dayRestored') }),
  gpx: downloadDay,
  toPlans: copyDayToPlans,
  delete: (dayId) => applyWithUndo(removeDay(trip(), { dayId }), did('trip.did.dayDeleted', dayId)),
};

/** One more day behind all others, and at once the question where it ends. */
export function addDayAtEnd() {
  const newDayId = newId();
  const step = { label: t('trip.did.dayAdded'), group: `day:${newDayId}` };
  const operations = [...hotelAtTheEnd(trip(), newId()), addDay(trip(), { newDayId })];
  if (!applyTogether(operations, step)) return;
  selectInTrip({ dayId: newDayId });
  openMoveNight({ dayId: newDayId });
}
