import { needsLines, ridesToAdd } from '../lib/collectionRule.js';
import { collectionCards } from '../lib/ridden.js';
import { TOURS_CHANGED, whenAnnounced } from './events.js';
import { localToday } from './localToday.js';
import { offline } from './offlineState.js';
import { state } from './state.js';

const byIdAlone = (ids) => [...new Set(ids)].map((id) => ({ id, isUnknown: true }));

/** The rides a summary or a trip names: without the list nobody can say that one of them is deleted. @param {string[]} tourIds */
export const ridesAmong = (tourIds) =>
  offline.since() || state.loadingTours || state.toursLoadFailed ? byIdAlone(tourIds) : state.tours;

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
