// @ts-check

import { distanceKm } from './earthDistance.js';
import { addDays, dateOf, daysBetween } from './localDates.js';
import { dayOfRide } from './searchDates.js';

/** @typedef {import('./lookBack.js').Ride} Ride */
/** @typedef {import('./earthDistance.js').Position} Position */
/** @typedef {{ startDate: string, dayCount: number, tourIds: string[], km: number }} Suggestion */
/** @typedef {{ tours: Ride[], taken: string[], refused: string[], today: string }} Known */
/** @typedef {{ tour: Ride, date: string, from: Position, to: Position }} Leg */
/** @typedef {Leg & { home: Position }} HomedLeg `home`: where the rider started from in those days */

// A ride that begins as near as this to the end of the one before goes on from there.
const SAME_PLACE_KM = 15;
const AWAY_KM = 80;
// One day of rest in between.
const MOST_DAYS_APART = 2;
// Where a rider starts from changes over the years, so only the rides around count.
const RIDES_AROUND = 25;
/** As many as the API keeps; the oldest fall off, and may be asked about again. */
const MAX_REFUSED = 500;
const CELLS_PER_DEGREE = 10;
const DAYS_WORTH_ASKING = 30;

/** One date, or none where it has none. @param {Ride} tour @returns {string[]} */
const dateOfRide = ({ createdAt }) => dayOfRide(createdAt).map(dateOf);

/** @param {[number, number]} point */
const positionOf = ([lat, lon]) => ({ lat, lon });

/** Those with a line and a date, in the order in which they were ridden. @param {Ride[]} tours @returns {Leg[]} */
const legsOf = (tours) =>
  tours
    .toSorted((one, other) => one.createdAt.localeCompare(other.createdAt))
    .flatMap((tour) => {
      const { heatmapData: points = [] } = tour;
      if (points.length === 0) return [];
      const ends = { from: positionOf(points[0]), to: positionOf(points[points.length - 1]) };
      return dateOfRide(tour).map((date) => ({ tour, date, ...ends }));
    });

/** @param {Position} place */
const cellOf = ({ lat, lon }) =>
  [lat, lon].map((degrees) => Math.round(degrees * CELLS_PER_DEGREE)).join();

/** Where most of these rides begin; the earliest of them where none is ahead. @param {Leg[]} legs */
function usualStart(legs) {
  /** @type {Map<string, Position[]>} */
  const starts = new Map();
  for (const { from } of legs) {
    const cell = cellOf(from);
    starts.set(cell, [...(starts.get(cell) ?? []), from]);
  }
  const [[start]] = [...starts.values()].sort((one, other) => other.length - one.length);
  return start;
}

/** Where the rider starts from, for this many rides after each other. @param {Leg[]} legs */
const homesAlong = (legs) =>
  Array.from({ length: Math.ceil(legs.length / RIDES_AROUND) }, (_, block) => {
    const first = block * RIDES_AROUND;
    return usualStart(legs.slice(Math.max(0, first - RIDES_AROUND), first + 2 * RIDES_AROUND));
  });

/** @param {Leg[]} legs @returns {HomedLeg[]} */
function withHomes(legs) {
  const homes = homesAlong(legs);
  return legs.map((leg, index) => ({ ...leg, home: homes[Math.floor(index / RIDES_AROUND)] }));
}

/** @param {Leg} before @param {Leg} leg */
const beginsWhereEnded = (before, leg) => distanceKm(before.to, leg.from) <= SAME_PLACE_KM;

/** Whether a ride goes on where the one before ended, with every night far from home. @param {Leg} before @param {HomedLeg} leg */
function goesOn(before, leg) {
  const { home } = leg;
  const daysApart = daysBetween(before.date, leg.date);
  if (daysApart > MOST_DAYS_APART || !beginsWhereEnded(before, leg)) return false;
  return distanceKm(before.to, home) >= (daysApart === 0 ? SAME_PLACE_KM : AWAY_KM);
}

/** @param {HomedLeg[]} legs @returns {HomedLeg[][]} each ride in one of them, most of them alone */
function journeys(legs) {
  /** @type {HomedLeg[][]} */
  const found = [];
  for (const [index, leg] of legs.entries()) {
    if (index > 0 && goesOn(legs[index - 1], leg)) found[found.length - 1].push(leg);
    else found.push([leg]);
  }
  return found;
}

/** @param {{ date: string }[]} rides */
const hasDaysInRow = (rides) =>
  rides.slice(1).some(({ date }, index) => daysBetween(rides[index].date, date) === 1);

/** Whether a trip had begun the day before, with a first night that was not far from home. @param {HomedLeg[]} before @param {HomedLeg[]} journey */
function isDayBefore(before, [first]) {
  const last = before[before.length - 1];
  return (
    daysBetween(before[0].date, first.date) === 1 &&
    beginsWhereEnded(last, first) &&
    distanceKm(last.to, first.home) > SAME_PLACE_KM
  );
}

/** Back where it began, or so long ago that nothing more will follow. @param {Leg[]} journey @param {string} today */
function isOver(journey, today) {
  const [first, last] = [journey[0], journey[journey.length - 1]];
  const isBack = distanceKm(first.from, last.to) <= SAME_PLACE_KM;
  return isBack || daysBetween(last.date, today) > MOST_DAYS_APART;
}

/** @param {Leg[]} journey @returns {Suggestion} */
function suggestionOf(journey) {
  const [{ date: startDate }] = journey;
  const { date: endDate } = journey[journey.length - 1];
  return {
    startDate,
    dayCount: daysBetween(startDate, endDate) + 1,
    tourIds: journey.map(({ tour }) => tour.id),
    km: journey.reduce((sum, { tour }) => sum + (tour.distance ?? 0), 0),
  };
}

/** The rides that were no trip, out of what the account, this device and the last answer say. @param {string[][]} lists the oldest first */
export const joinRefused = (...lists) => [...new Set(lists.flat())].slice(-MAX_REFUSED);

/** @param {{ taken: string[], refused: string[] }} known */
function openAmong({ taken, refused }) {
  const settled = new Set([...taken, ...refused]);
  return (/** @type {Ride} */ { id }) => !settled.has(id);
}

/**
 * Rides on days in a row away from home that are in no collection and no trip yet, the latest first. One
 * day of rest may lie between two of them. Without its line a ride says nothing.
 *
 * `taken` are the ids of the rides that are in one, `refused` of those the rider said were no trip: one of
 * them is enough. `today` is where the rider is, 'YYYY-MM-DD'.
 *
 * @type {(known: Known) => Suggestion[]}
 */
export function suggestTrips({ tours, taken, refused, today }) {
  const isOpen = openAmong({ taken, refused });
  const found = journeys(withHomes(legsOf(tours))).filter((journey) =>
    journey.every(({ tour }) => isOpen(tour)),
  );
  return found
    .flatMap((journey, index) => {
      if (!hasDaysInRow(journey)) return [];
      const before = found[index - 1];
      return [before && isDayBefore(before, journey) ? [...before, ...journey] : journey];
    })
    .filter((journey) => isOver(journey, today))
    .map(suggestionOf)
    .reverse();
}

/** Whether the dates alone leave room for a trip of late, so that it is worth asking for the lines. @param {Known} known */
export function mayHaveBeenTrip({ tours, taken, refused, today }) {
  const from = addDays(today, -DAYS_WORTH_ASKING);
  const dates = tours
    .filter(openAmong({ taken, refused }))
    .flatMap(dateOfRide)
    .filter((date) => date >= from)
    .sort();
  return hasDaysInRow(dates.map((date) => ({ date })));
}
