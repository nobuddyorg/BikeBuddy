// @ts-check

// The most the API takes of a trip (functions/src/lib/tripSchema.js, validation.js).

export const MAX_TRIP_DAYS = 42;
/** Of the days that have a route. */
export const MAX_ROUTE_DAYS = 31;
export const MAX_DAY_STOPS = 8;
/** Recorded rides. */
export const MAX_DAY_TOURS = 5;
export const MAX_TRIP_STAYS = 60;
export const MAX_TRIP_IDEAS = 60;
export const MAX_AVOIDED = 5;
/** Lines of the list: to pack, or to do. */
export const MAX_LIST_ITEMS = 100;
export const MAX_COST_LINES = 100;
export const MAX_PAPERS = 30;
export const MAX_PEOPLE = 20;
export const MAX_LITRES_PER_100_KM = 50;
/** How far a full tank lasts. */
export const FUEL_RANGE_KM = { min: 50, max: 1000 };
export const MAX_LINE_POINTS = 5000;
export const MAX_NAME_LENGTH = 200;
export const MAX_NOTE_LENGTH = 2000;
/** All texts of a trip together. */
export const MAX_TRIP_CHARACTERS = 100_000;
