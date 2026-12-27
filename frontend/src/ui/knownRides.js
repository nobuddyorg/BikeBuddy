import { needsLines, ridesToAdd } from '../lib/collectionRule.js';
import { collectionCards } from '../lib/ridden.js';
import { TOURS_CHANGED, whenAnnounced } from './events.js';
import { localToday } from './localToday.js';
import { offline } from './offlineState.js';
import { state } from './state.js';

const byIdAlone = (ids) => [...new Set(ids)].map((id) => ({ id, isUnknown: true }));

/** Whether the list is here: without it nobody can say that a ride is deleted, or that there is none. */
export const areAllToursKnown = () =>
  !offline.since() && !state.loadingTours && !state.toursLoadFailed;

/** The rides a summary or a trip names. @param {string[]} tourIds */
export const ridesAmong = (tourIds) => (areAllToursKnown() ? state.tours : byIdAlone(tourIds));

/** What fits by a rule, by the summary: worked out anew only for another list of rides. */
let fitting = new WeakMap();
whenAnnounced(TOURS_CHANGED, () => {
  fitting = new WeakMap();
});

/** With the rides that will come in by its rule once it is opened; a region needs lines, which are not read for a card. */
function withRidesByRule(summary) {
  const { rule, tourIds } = summary;
  const { tours } = state;
  if (!rule || needsLines(rule)) return summary;
  if (fitting.get(summary)?.tours !== tours) {
    fitting.set(summary, { tours, added: ridesToAdd({ collection: summary, tours }) });
  }
  return { ...summary, tourIds: [...tourIds, ...fitting.get(summary).added] };
}

/** What is said of collections and trips wherever they are listed. @param {import('../lib/ridden.js').Summary[]} summaries */
export const cardsOf = (summaries) =>
  collectionCards(summaries.map(withRidesByRule), {
    tours: ridesAmong(summaries.flatMap(({ tourIds }) => tourIds)),
    plans: state.plansLoaded
      ? state.plans
      : byIdAlone(summaries.flatMap(({ planIds = [] }) => planIds)),
    today: localToday(),
  });
