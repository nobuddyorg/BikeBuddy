// @ts-check

import { addDays } from './localDates.js';

/** @typedef {{ id: string, name: string, startDate?: string, dayCount: number, updatedAt: string }} TripSummary */

/** @param {{ startDate: string, dayCount: number }} trip */
export const lastDate = ({ startDate, dayCount }) => addDays(startDate, dayCount - 1);

/** "3 – 8 Jun 2027", for a trip with a date. @param {{ startDate: string, dayCount: number }} trip @param {string} locale */
export const formatTripDates = (trip, locale) =>
  new Intl.DateTimeFormat(locale, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  }).formatRange(new Date(trip.startDate), new Date(lastDate(trip)));

/** @param {Pick<TripSummary, 'startDate' | 'dayCount'>} trip @param {string} today 'YYYY-MM-DD' where the rider is */
export const isOver = ({ startDate, dayCount }, today) =>
  startDate !== undefined && lastDate({ startDate, dayCount }) < today;

/**
 * The trips still to come or under way, and those that are over. One without a date is still to come.
 *
 * @template {TripSummary} T
 * @param {T[]} trips
 * @param {{ today: string }} now 'YYYY-MM-DD' where the rider is
 */
export const tripsByTime = (trips, { today }) => ({
  ahead: trips.filter((trip) => !isOver(trip, today)),
  over: trips.filter((trip) => isOver(trip, today)),
});
