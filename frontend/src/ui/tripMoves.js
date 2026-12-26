// A day or a stop to another place: by dragging, from its menu, or with an arrow of it.
import { moveDayOut } from '../lib/tripBlocks.js';
import { moveStop } from '../lib/tripChanges.js';
import { dayNumbers } from '../lib/tripDays.js';
import * as i18n from './i18n.js';
import { askChoice } from './tripChoice.js';
import { trip } from './tripStore.js';
import { applyWithUndo } from './tripNotice.js';
import { applyChange } from './tripTalk.js';

const t = i18n.t;

/** What becomes of a loop beyond the nights at its hotel. */
async function moveOut({ dayId, toIndex, number }) {
  const as = await askChoice({
    title: t('trip.moveOutTitle', { number }),
    message: t('trip.moveOutMessage'),
    choices: [
      { value: 'loop', label: t('trip.moveOutLoop') },
      { value: 'ideas', label: t('trip.moveOutIdeas') },
    ],
  });
  if (!as || !trip()) return;
  applyWithUndo(moveDayOut(trip(), { dayId, toIndex, as }), {
    label: t('trip.did.dayMoved', { number }),
  });
}

/** @param {{ dayId: string, move: ReturnType<typeof import('../lib/dayOffers.js').dayMove> }} moved */
export function moveDayBy({ dayId, move }) {
  const number = dayNumbers(trip()).get(dayId) ?? '';
  if ('leaves' in move) {
    moveOut({ dayId, toIndex: move.leaves, number });
    return;
  }
  // Dropped where it was.
  if (move.operation.refused === 'nothingToDo') return;
  applyChange(move.operation, { label: t('trip.did.dayMoved', { number }) });
}

/** To another place within its day. @param {{ stopId: string, index: number }} move */
export function moveStopTo({ stopId, index }) {
  const day = trip().days.find(({ stops }) => stops.some(({ id }) => id === stopId));
  if (!day || day.stops[index]?.id === stopId) return;
  applyChange(moveStop(trip(), { stopId, toDayId: day.id, index }), {
    label: t('trip.did.stopMoved'),
  });
}
