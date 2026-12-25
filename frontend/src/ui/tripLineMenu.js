// The menu of the selected line: what can be done at the place on the day that was tapped.
import { dayNumbers } from '../lib/tripDays.js';
import * as i18n from './i18n.js';
import * as dom from './tripDom.js';
import { createRowMenu } from './rowMenu.js';
import { trip } from './tripStore.js';

const menu = createRowMenu({ menu: dom.tripLineMenu, elsewhere: () => dom.tripTitle });

/**
 * Still to come: stop here, sleep here, split here, another road, road closed here.
 *
 * @param {{ dayId: string, km: number, at: { x: number, y: number } }} place `km` from the start of the
 *   day, `at` in the window
 */
export function openLineMenu({ dayId, km, at: { x, y } }) {
  menu.open({
    about: { dayId, km },
    label: i18n.t('trip.lineMenuAria', { number: dayNumbers(trip()).get(dayId) }),
    anchor: { top: y, right: x, bottom: y },
    opener: () => dom.tripDays.querySelector(`[data-action="select-day"][data-day-id="${dayId}"]`),
  });
}
