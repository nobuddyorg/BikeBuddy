import { positionKey, unnamedStops } from '../lib/planner.js';
import { debounce } from '../lib/debounce.js';
import { lookUpPlaces } from './plannerRequests.js';

// Long enough to drag a stop a few times for one lookup.
const NAME_DELAY_MS = 600;
// Too many lookups, or the place service is down: the same position can still get its name later.
const REFUSED_FOR_NOW = [429, 503];
// The API's Retry-After on a 503. The rider's next change asks again, never a timer: each lookup
// against a service that is down counts towards the API's failure alert.
const REFUSAL_PAUSE_MS = 30_000;

/**
 * Looks up names for tapped and dragged stops, one at a time and each position once. A failure is
 * silent: the stop then shows its coordinates.
 *
 * @param {{ currentStops: () => object[], onNamed: (stop: object) => void }} planner
 */
export function createStopNaming({ currentStops, onNamed }) {
  // By position, so a plan saved before a name arrived shows it when opened again; '' for none.
  const names = new Map();
  let awaitingAnswer = false;
  let pausedUntil = 0;

  function applyKnownNames() {
    for (const { lat, lon } of unnamedStops(currentStops())) {
      const name = names.get(positionKey({ lat, lon }));
      if (name) onNamed({ lat, lon, name });
    }
  }

  const lookUpNext = debounce(async () => {
    if (awaitingAnswer || Date.now() < pausedUntil) return;
    const stop = unnamedStops(currentStops()).find(
      (candidate) => !names.has(positionKey(candidate)),
    );
    if (!stop) return;
    const { lat, lon } = stop;
    names.set(positionKey(stop), '');
    awaitingAnswer = true;
    const { answer, status } = await lookUpPlaces({ at: { lat, lon } });
    awaitingAnswer = false;
    if (REFUSED_FOR_NOW.includes(status)) {
      names.delete(positionKey(stop));
      pausedUntil = Date.now() + REFUSAL_PAUSE_MS;
      return;
    }
    const [place] = answer?.places ?? [];
    if (place) names.set(positionKey(stop), place.name);
    applyKnownNames();
    lookUpNext();
  }, NAME_DELAY_MS);

  return {
    nameNext: () => {
      applyKnownNames();
      lookUpNext();
    },
    forget: () => names.clear(),
  };
}
