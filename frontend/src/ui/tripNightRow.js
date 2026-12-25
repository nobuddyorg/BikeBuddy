import * as i18n from './i18n.js';
import { createTextSpan } from './dom.js';

const t = i18n.t;

function createAction({ action, label, ids }) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'btn btn-secondary';
  button.dataset.testid = `trip-night-${action}`;
  Object.assign(button.dataset, { action, ...ids });
  button.textContent = label;
  return button;
}

/**
 * The night after a day, between its card and the next: the hotel or the question where to sleep.
 *
 * Still to come: the booking, the rest-day stepper, the bed and its colour.
 *
 * @param {import('./tripDayCard.js').Reading} reading @param {import('./tripDayCard.js').Known} known
 */
export function createNightRow({ day }, { trip }) {
  const stay = trip.stays.find(({ id }) => id === day.end.stayId);
  const row = document.createElement('li');
  row.className = 'trip-night';
  row.dataset.testid = 'trip-night';
  const ids = { dayId: day.id, stayId: stay?.id ?? '' };
  if (stay) {
    row.append(
      createTextSpan('trip-night-name', stay.name || t('stay.unnamed')),
      createAction({ action: 'open-stay', label: t('stay.details'), ids }),
      createAction({ action: 'move-night', label: t('trip.moveNight'), ids }),
    );
    return row;
  }
  row.append(
    createTextSpan('trip-night-name', t('trip.openNight')),
    createAction({ action: 'move-night', label: t('trip.chooseNight'), ids }),
  );
  return row;
}
