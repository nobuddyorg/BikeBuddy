// @ts-check

import { fold, foldedWords } from './searchText.js';
import { plansInOrder } from './plans.js';
import { dayOfRide, daysOfTrip, dayTests } from './searchDates.js';
import { explain, explainScattered, isScattered, NO_RANK, rankOf } from './searchMatch.js';
import { inOrder } from './tours.js';

/** @typedef {{ id: string, name?: string, description?: string, createdAt?: string, distance?: number | null, elevationGain?: number | null, photoCount?: number }} Tour */
/** @typedef {{ id: string, name: string, updatedAt?: string, places?: string[], distanceKm?: number }} Plan */
/** @typedef {{ id: string, name: string, updatedAt?: string, places?: string[], km?: number, startDate?: string, dayCount?: number }} Collection or a trip, as its card has it */
/** @typedef {{ tours: Tour[], plans: Plan[], collections: Collection[], sort: string, locale: string }} Account as the lists are loaded and sorted */
/** @typedef {{ km?: number, year?: number, photos?: number, climb?: number }} Facts what is known of a ride or a plan */
/** @typedef {import('./searchMatch.js').Entry & { id: string, facts: Facts }} Entry */
/** @typedef {import('./searchMatch.js').Wanted} Wanted */
/** @typedef {import('./searchMatch.js').Explained & { id: string }} Hit */
/** @typedef {'done' | 'planned' | 'collections'} Kind */
/** @typedef {{ word: string, filters: string[], today: string, most: Record<Kind, number> }} Asked `filters` by the names of FILTERS; `most` hits of each kind are explained */
/** @typedef {{ ids: string[], hits: Hit[] }} Found all of them, the best first, and the first ones explained */

const LONG_KM = 200;
const STEEP_METRES_PER_KM = 15;
const YEAR_LENGTH = 4;

/** What is not known of a planned route leaves it out. @type {{ name: string, isMet: (facts: Facts, thisYear: number) => boolean }[]} */
const FILTERS = [
  { name: 'thisYear', isMet: ({ year }, thisYear) => year === thisYear },
  { name: 'long', isMet: ({ km = 0 }) => km > LONG_KM },
  { name: 'photos', isMet: ({ photos = 0 }) => photos > 0 },
  { name: 'steep', isMet: ({ climb = 0, km = 0 }) => climb > STEEP_METRES_PER_KM * km },
];

/** @param {string} written a name from a Mac has "ö" as two characters, which a mark would part */
function searched(written) {
  const text = written.normalize('NFC');
  return { text, folded: fold(text) };
}

/** @param {{ id: string, name?: string, places?: string[], description?: string }} described */
const textsOf = ({ id, name = '', places = [], description = '' }) => ({
  id,
  name: searched(name),
  places: places.map(searched),
  description: searched(description),
});

/** @param {Tour} tour @returns {Entry} */
function entryOfTour(tour) {
  const days = dayOfRide(tour.createdAt);
  const facts = {
    year: days[0]?.year,
    km: tour.distance ?? undefined,
    climb: tour.elevationGain ?? undefined,
    photos: tour.photoCount,
  };
  return { ...textsOf(tour), days, facts };
}

/** A plan has no day, and a collection no facts, as the filters are about one ride or route. @param {Plan & Collection} item @returns {Entry} */
const entryOf = (item) => ({
  ...textsOf(item),
  days: daysOfTrip(item),
  facts: { km: item.distanceKm },
});

/** @param {Collection} collection */
const keysOfCollection = ({ name, updatedAt, km }) => ({
  name,
  createdAt: updatedAt,
  distance: km,
});

/** @param {string} word @param {string} locale @returns {Wanted[]} */
function wantedIn(word, locale) {
  const words = foldedWords(word);
  const tests = dayTests(words, locale);
  return words.map((one, index) => ({ word: one, isSaidOf: tests[index] }));
}

/** Those that have all words, the best first and else in their order. @param {Entry[]} entries @param {Wanted[]} wanted */
function bestOf(entries, wanted) {
  if (wanted.length === 0) return entries;
  return entries
    .map((entry) => ({ entry, rank: rankOf(entry, wanted) }))
    .filter(({ rank }) => rank !== NO_RANK)
    .sort((one, other) => other.rank - one.rank)
    .map(({ entry }) => entry);
}

/** @param {Entry[]} entries @param {Wanted[]} wanted */
const scatteredOf = (entries, wanted) => entries.filter((entry) => isScattered(entry, wanted));

/**
 * Prepares the lists that are loaded, so that every letter typed is answered at once.
 *
 * @param {Account} account
 * @returns {(asked: Asked) => { isAsked: boolean } & Record<Kind, Found>} without a word and a filter
 *   nothing is asked, and nothing found; with a filter no collection is, as they are about rides and routes
 */
export function createSearch({ tours, plans, collections, sort, locale }) {
  /** @type {{ kind: Kind, entries: Entry[] }[]} */
  const lists = [
    { kind: 'done', entries: inOrder(tours, { sort, locale }).map(entryOfTour) },
    { kind: 'planned', entries: plansInOrder(plans, { sort, locale }).map(entryOf) },
    {
      kind: 'collections',
      entries: inOrder(collections, { sort, locale, keysOf: keysOfCollection }).map(entryOf),
    },
  ];

  return ({ word, filters, today, most }) => {
    const wanted = wantedIn(word, locale);
    const isAsked = wanted.length > 0 || filters.length > 0;
    const thisYear = Number(today.slice(0, YEAR_LENGTH));
    const passes = (/** @type {Entry} */ { facts }) =>
      FILTERS.every(({ name, isMet }) => !filters.includes(name) || isMet(facts, thisYear));
    const looked = lists.map(({ kind, entries }) => ({
      kind,
      entries: isAsked ? entries.filter(passes) : [],
    }));
    /** @param {{ find: typeof bestOf, say: typeof explain }} way */
    const foundBy = ({ find, say }) =>
      looked.map(({ kind, entries }) => ({ kind, say, entries: find(entries, wanted) }));

    const exact = foundBy({ find: bestOf, say: explain });
    const isMiss = exact.every(({ entries }) => entries.length === 0);
    const found = isMiss ? foundBy({ find: scatteredOf, say: explainScattered }) : exact;
    const [done, planned, listed] = found.map(({ kind, say, entries }) => ({
      ids: entries.map(({ id }) => id),
      hits: entries.slice(0, most[kind]).map((entry) => ({ id: entry.id, ...say(entry, wanted) })),
    }));
    return { isAsked, done, planned, collections: listed };
  };
}

const MOST_SEARCHES = 5;

/** The last searches with this one first, each of them once. @param {string[]} searches @param {string} word */
export function withSearch(searches, word) {
  const latest = word.trim();
  if (latest === '') return searches;
  const { long } = fold(latest);
  const others = searches.filter((search) => fold(search).long !== long);
  return [latest, ...others].slice(0, MOST_SEARCHES);
}
