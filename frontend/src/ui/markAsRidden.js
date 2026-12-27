// A day without a recording becomes a ride: its planned line, with the day's date.
import { gpxFileName } from '../lib/files.js';
import { cutText } from '../lib/format.js';
import { dayNumbers } from '../lib/tripDays.js';
import { tripToGpx } from '../lib/tripGpx.js';
import { MAX_NAME_LENGTH } from '../lib/tripLimits.js';
import { dayNames } from '../lib/tripNames.js';
import * as i18n from './i18n.js';
import { announce, TOURS_CHANGED } from './events.js';
import { addToDay } from './matchTours.js';
import { TOUR_MAY_BE_STORED, uploadGpx } from './rideUpload.js';
import { state } from './state.js';
import { toast } from './toast.js';
import { askChoice } from './tripChoice.js';
import { wholeRoute } from './tripDayFiles.js';
import { trip } from './tripStore.js';

const t = i18n.t;

const dayLabel = (number) => t('trip.day', { number });

/** @param {string} dayId @param {object} route with its points */
function rideOfPlan(dayId, route) {
  const { gpx } = tripToGpx(trip(), {
    dayIds: [dayId],
    routes: new Map([[dayId, route]]),
    dayLabel,
  });
  const number = dayNumbers(trip()).get(dayId);
  const name = cutText(dayNames(trip()).get(dayId) || dayLabel(number), MAX_NAME_LENGTH);
  return {
    file: new File([gpx], gpxFileName(name), { type: 'application/gpx+xml' }),
    fields: { name, description: t('rides.markedText') },
  };
}

function sayFailure({ message }) {
  const reason = i18n.tApi(message);
  toast(message === TOUR_MAY_BE_STORED ? reason : `${t('rides.failed')} ${reason}`, {
    type: 'error',
  });
}

/** The days that are being stored: a second press would make a second ride. */
const marking = new Set();

async function mark(dayId) {
  const { openCollectionId } = state;
  const route = await wholeRoute(dayId);
  if (!route) return;
  const ride = rideOfPlan(dayId, route);
  let created;
  try {
    created = await uploadGpx(ride);
  } catch (error) {
    sayFailure(error);
    return;
  }
  // Signed out meanwhile: the next person at this browser sees none of it.
  if (!state.user) return;
  state.tours.push({ ...created, description: ride.fields.description });
  announce(TOURS_CHANGED);
  // Closed meanwhile: the trip offers the ride when it is opened again.
  if (state.openCollectionId === openCollectionId && trip()) {
    addToDay({ dayId, tourIds: [created.id] });
  }
}

/** @param {string} dayId */
export async function markAsRidden(dayId) {
  if (marking.has(dayId)) return;
  const isWanted = await askChoice({
    title: t('planner.markDone'),
    message: t('rides.markHint'),
    choices: [{ value: 'mark', label: t('planner.markDone') }],
  });
  if (!isWanted) return;
  marking.add(dayId);
  try {
    await mark(dayId);
  } finally {
    marking.delete(dayId);
  }
}
