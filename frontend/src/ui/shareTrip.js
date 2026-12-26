// "Picture to share" in the menu of a trip.
import { dayNumbers, routedDays } from '../lib/tripDays.js';
import { tripPicture } from '../lib/tripPicture.js';
import * as i18n from './i18n.js';
import { localToday } from './localToday.js';
import { currentOpenModal } from './modal.js';
import { openShareDialog } from './shareDialog.js';
import { state } from './state.js';
import { toast } from './toast.js';
import { isKnown, loadRoutesWithNotice } from './tripRouteLoading.js';
import { trip } from './tripStore.js';

const t = i18n.t;

const dayLabel = (number) => t('trip.day', { number });

export async function shareTrip() {
  const tripId = state.openCollectionId;
  const isWanted = () => state.openCollectionId === tripId;
  const dayIds = routedDays(trip()).map(({ id }) => id);
  const { found, problem } = await loadRoutesWithNotice(dayIds, {
    isEnough: isKnown,
    isWanted,
  });
  // Calculating takes its time: by now a dialog may be open.
  if (!isWanted() || currentOpenModal()) return;
  const picture = tripPicture(trip(), { routes: found, today: localToday(), dayLabel });
  if (problem || picture.rides.length === 0) {
    toast(problem || t('trip.noRoute'), { type: 'error' });
    return;
  }
  const numbers = dayNumbers(trip());
  const missing = dayIds.filter((id) => !found.has(id)).map((id) => dayLabel(numbers.get(id)));
  if (missing.length > 0) toast(t('trip.gpxMissing', { days: missing.join(', ') }));
  await openShareDialog({ ...picture, photos: [] });
}
