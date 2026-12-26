import { collectionCards } from '../lib/ridden.js';
import { localToday } from './localToday.js';
import { offline } from './offlineState.js';
import { state } from './state.js';

const byIdAlone = (ids) => [...new Set(ids)].map((id) => ({ id, isUnknown: true }));

/** The rides a summary or a trip names: without the list nobody can say that one of them is deleted. @param {string[]} tourIds */
export const ridesAmong = (tourIds) =>
  offline.since() || state.loadingTours || state.toursLoadFailed ? byIdAlone(tourIds) : state.tours;

/** What is said of collections and trips wherever they are listed. @param {import('../lib/ridden.js').Summary[]} summaries */
export const cardsOf = (summaries) =>
  collectionCards(summaries, {
    tours: ridesAmong(summaries.flatMap(({ tourIds }) => tourIds)),
    plans: state.plansLoaded
      ? state.plans
      : byIdAlone(summaries.flatMap(({ planIds = [] }) => planIds)),
    today: localToday(),
  });
