import { setVisible } from './dom.js';
import * as dom from './stayDom.js';

/**
 * Moves the night along the two routes beside it, with the kilometres of both days live.
 *
 * Still to come: the slider (lib/daySchedule.js, pointAtKm) and "Sleep here".
 *
 * @param {{ routes: import('../lib/tripRoutes.js').Route[] }} beside those of the days before and after,
 *   which only then have their points
 */
export function showPushNight({ routes }) {
  setVisible(
    dom.pushNight,
    routes.length > 0 && routes.every(({ points }) => points !== undefined),
  );
}
