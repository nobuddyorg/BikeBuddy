// A trip of its own made of the open one.
import { cutText } from '../lib/format.js';
import { copyTrip as copyOf } from '../lib/tripCopies.js';
import { MAX_NAME_LENGTH } from '../lib/tripLimits.js';
import * as i18n from './i18n.js';
import { currentOpenModal } from './modal.js';
import { state } from './state.js';
import { toast } from './toast.js';
import { makeTrip, newId, showTrip } from './tripMaking.js';
import { trip } from './tripStore.js';

const t = i18n.t;

let isCopying = false;

/**
 * Makes a trip of its own of the open one, with its lines but without its dates, and opens it.
 *
 * @param {string} tripId
 */
export async function copyTrip(tripId) {
  if (isCopying) return;
  isCopying = true;
  const original = trip();
  const hideNotice = toast(t('trip.creating'));
  const name = cutText(t('trip.copyName', { name: original.name }), MAX_NAME_LENGTH);
  const { id, problem } = await makeTrip({
    key: JSON.stringify(['copy', tripId, original]),
    make: () => {
      const copy = copyOf(original, { id: newId(), name, newId });
      const lined = copy.days.filter(({ lineId, skipped }) => lineId && !skipped);
      return { trip: copy, lines: lined.map((day) => ({ dayId: day.id })) };
    },
  });
  isCopying = false;
  hideNotice();
  if (problem) toast(problem, { type: 'error' });
  // Gone on meanwhile, or at a dialog, the rider finds it in the list.
  if (id && state.openCollectionId === tripId && !currentOpenModal()) showTrip(id);
}
