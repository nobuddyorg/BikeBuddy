// What the static suite's collections (collection-api.ts) say of trips and of the routes of their days.
// No Playwright here, as there.
import { createHash } from 'node:crypto';
import type { RoadPart } from './api-responses';

export interface Position {
  lat: number;
  lon: number;
}
export type Place = Position & { name: string; countryCode?: string; regionCodes?: string[] };
type TripStop = Place & {
  id: string;
  visitMinutes?: number;
  through?: true;
  filledUp?: true;
};
type Money = { amount: number; currency: string };

/** What a rider keeps beside the days of a trip. */
interface TripHelpers {
  list?: { id: string; text: string; group: string; done?: true }[];
  costs?: {
    people?: number;
    litresPer100Km?: number;
    pricePerLitre?: Money;
    lines: {
      id: string;
      name: string;
      stayId?: string;
      isFuel?: true;
      planned?: Money;
      paid?: Money;
    }[];
  };
  papers?: { id: string; name: string; url: string }[];
}

export interface TripDay {
  id: string;
  title: string;
  note: string;
  stops: TripStop[];
  end: { kind: 'stay' | 'start' | 'place' | 'open'; stayId?: string } & Partial<Place>;
  departMinute?: number;
  breakMinutes?: number;
  motorwayKm?: number;
  motorwayAt?: 'start' | 'end' | 'both';
  curvy?: boolean;
  avoidTolls?: boolean;
  avoidFerries?: boolean;
  avoid?: Position[];
  transfer?: true;
  optional?: true;
  skipped?: true;
  planB?: { stops: TripStop[]; motorwayKm?: number; curvy?: boolean; avoid?: Position[] };
  lineId?: string;
  tourIds?: string[];
  done?: string[];
  skippedStops?: string[];
}

export type TripStay = Place & {
  id: string;
  address: string;
  note: string;
  status: 'idea' | 'booked' | 'toCancel' | 'cancelled';
  bookedFrom?: string;
  bookedNights?: number;
  checkInFromMinute?: number;
  checkInUntilMinute?: number;
  checkOutUntilMinute?: number;
  phone?: string;
  website?: string;
  price?: Money;
  alternativeTo?: string;
  wakeUpAt?: Place;
};

/** What the app sends of a trip, and a new one with its `id`. */
export interface TripBody extends TripHelpers {
  kind: 'trip';
  name: string;
  description: string;
  startDate?: string;
  start: Place;
  defaults: {
    departMinute: number;
    breakMinutes: number;
    motorwayKm: number;
    curvy: boolean;
    avoidTolls?: boolean;
    avoidFerries?: boolean;
    longDayHours: number;
    fuelRangeKm?: number;
  };
  days: TripDay[];
  stays: TripStay[];
  ideas: ({ id: string; name: string; note: string } & Partial<Position>)[];
  calendarSequence: number;
  /** A photo of one of its rides. */
  cover?: { tourId: string; imageId: string };
  archived?: boolean;
}

type Point = [number, number];

export interface MockDayRoute {
  distanceKm: number;
  durationSeconds: number;
  motorwayKm?: number;
  withinMotorwayLimit?: boolean;
  hasToll?: boolean;
  hasFerry?: boolean;
  tolls?: RoadPart[];
  ferries?: RoadPart[];
  hasTimeRestrictions?: boolean;
  isLine?: true;
  climbMetres: number;
  highestMetres: number;
  curviness: number;
  checkpoints: { pointIndex: number; km: number; seconds: number }[];
  profile: Point[];
  outline: Point[];
  points: Point[];
}

/** A line of the rider's own, as an exact import sends it. */
export interface SentLine {
  lineId: string;
  points: Point[];
  heights: number[];
}

export type StoredTrip = TripBody & {
  id: string;
  revision: number;
  createdAt: string;
  updatedAt: string;
};

/** A road over it is not always open. */
export const TIMED_PASS: Place = { name: 'Stelvio pass', lat: 46.5286, lon: 10.4531 };

/** The way over it takes a ferry. */
export const FERRY_PORT: Place = { name: 'Romanshorn', lat: 47.5656, lon: 9.3787 };

const POINTS_A_LEG = 60;
const OUTLINE_STEP = 6;
const KM_PER_DEGREE = 111.32;
const KM_PER_HOUR = 55;
const LINE_KM_PER_HOUR = 45;
// How far the road swings to both sides of the straight line, as a share of its length.
const SWING = 0.05;

const DAY_NOT_FOUND = { error: 'errors.dayNotFound' };
const DAY_INCOMPLETE = { error: 'errors.dayIncomplete' };
const DAY_LINE_MISSING = { error: 'errors.dayLineMissing' };

const pairOf = ({ lat, lon }: Position): Point => [Number(lat.toFixed(5)), Number(lon.toFixed(5))];
const hashOf = (parts: unknown[]) =>
  createHash('sha256').update(JSON.stringify(parts)).digest('hex');

/** The days to ride, with the places the route leads over, none where the rider rests. */
function daysToRide({ start, days, stays }: TripBody) {
  const stayOf = (stayId?: string) => stays.find(({ id }) => id === stayId);
  const arrival = ({ end }: TripDay): Position | undefined => {
    if (end.kind === 'start') return start;
    if (end.kind === 'stay') return stayOf(end.stayId);
    return end.lat === undefined || end.lon === undefined
      ? undefined
      : { lat: end.lat, lon: end.lon };
  };
  const active = days.filter(({ skipped }) => !skipped);
  return active.flatMap((day, index): { day: TripDay; places: Position[] | undefined }[] => {
    const before = active[index - 1];
    const slept = before && stayOf(before.end.stayId);
    const isBackThere = before?.end.stayId === day.end.stayId;
    const morning = slept && !isBackThere ? (slept.wakeUpAt ?? slept) : slept;
    const from = before ? (morning ?? arrival(before)) : start;
    const to = arrival(day);
    if (day.lineId) return [{ day, places: [] }];
    if (!from || !to) return [{ day, places: undefined }];
    const isRound = from.lat === to.lat && from.lon === to.lon;
    return isRound && day.stops.length === 0 ? [] : [{ day, places: [from, ...day.stops, to] }];
  });
}

type RoutedDay = { day: TripDay; places: Position[] };

/** Those of them whose ends are known. */
const routedDays = (trip: TripBody) =>
  daysToRide(trip).flatMap(({ day, places }): RoutedDay[] => (places ? [{ day, places }] : []));

function fingerprintOf(
  { day, places }: RoutedDay,
  { defaults, isFirst, isLast }: Pick<TripBody, 'defaults'> & { isFirst: boolean; isLast: boolean },
) {
  if (day.lineId) return hashOf(['line', day.lineId]);
  const motorwayKm = day.motorwayKm ?? (isFirst || isLast ? defaults.motorwayKm : 0);
  const usualEnd = isFirst ? 'both' : 'end';
  const motorwayAt = day.motorwayAt ?? (isLast ? usualEnd : 'start');
  const curvy = day.stops.length === 0 && (day.curvy ?? defaults.curvy);
  const roads = day.transfer
    ? [0, 'start', false, true]
    : [motorwayKm, motorwayKm === 0 ? 'start' : motorwayAt, curvy, false];
  const avoid = (day.avoid ?? []).map(pairOf).sort((one, other) => {
    return one[0] - other[0] || one[1] - other[1];
  });
  const avoided = [
    ...((day.avoidTolls ?? defaults.avoidTolls) ? ['noTolls'] : []),
    ...((day.avoidFerries ?? defaults.avoidFerries) ? ['noFerries'] : []),
  ];
  return hashOf([1, places.map(pairOf), ...roads, avoid, ...avoided]);
}

const routesOf = (trip: TripBody) =>
  routedDays(trip).map((reading, index, { length }) => ({
    ...reading,
    dayId: reading.day.id,
    routeId: fingerprintOf(reading, {
      defaults: trip.defaults,
      isFirst: index === 0,
      isLast: index === length - 1,
    }),
  }));

export const dayRoutesOf = (trip: TripBody) =>
  routesOf(trip).map(({ dayId, routeId }) => ({ dayId, routeId }));

const rounded = (value: number) => Number(value.toFixed(1));

const kmBetween = ([lat, lon]: Point, [toLat, toLon]: Point) =>
  KM_PER_DEGREE * Math.hypot(toLat - lat, (toLon - lon) * Math.cos((lat * Math.PI) / 180));

const kmAlong = (points: Point[]) =>
  points.slice(1).reduce((km, point, index) => km + kmBetween(points[index], point), 0);

/** A road that swings about the straight line; `turns` tells one road between two places from another. */
export function mockRoad(from: Position, to: Position, turns = 5): Point[] {
  const [north, east] = [to.lat - from.lat, to.lon - from.lon];
  return Array.from({ length: POINTS_A_LEG + 1 }, (_, step) => {
    const share = step / POINTS_A_LEG;
    const swing = SWING * Math.sin(share * turns * Math.PI);
    return pairOf({
      lat: from.lat + north * share - east * swing,
      lon: from.lon + east * share + north * swing,
    });
  });
}

/** What the API makes of a line, near enough: its figures are the mock's own. */
function measured(
  { points, stopIndexes, speed }: { points: Point[]; stopIndexes: number[]; speed: number },
  facts: Partial<MockDayRoute>,
): MockDayRoute {
  let km = 0;
  const along = points.map((point, index) => {
    if (index > 0) km += kmBetween(points[index - 1], point);
    return km;
  });
  const checkpoints = stopIndexes.map((pointIndex) => ({
    pointIndex,
    km: rounded(along[pointIndex]),
    seconds: Math.round((along[pointIndex] / speed) * 3600),
  }));
  return {
    distanceKm: rounded(km),
    durationSeconds: Math.round((km / speed) * 3600),
    ...facts,
    climbMetres: Math.round(km * 9),
    highestMetres: 720,
    curviness: 42.5,
    checkpoints,
    profile: along.map((at, index) => [
      rounded(at),
      Math.round(450 + 270 * Math.sin((index / points.length) * Math.PI * 3)),
    ]),
    outline: points.filter((_, index) => index % OUTLINE_STEP === 0 || index === points.length - 1),
    points,
  };
}

function ferryOver(legs: Point[][], index: number): RoadPart {
  const before = legs.slice(0, index).reduce((km, leg) => km + kmAlong(leg), 0);
  return [rounded(before), rounded(before + kmAlong(legs[index]))];
}

function calculated(places: Position[]) {
  const legs = places.slice(1).map((to, index) => mockRoad(places[index], to));
  const points = legs.flatMap((leg, index) => (index === 0 ? leg : leg.slice(1)));
  // The way on from the port, unless the day ends there.
  const ferries = legs.flatMap((leg, index): RoadPart[] =>
    places[index].lat === FERRY_PORT.lat ? [ferryOver(legs, index)] : [],
  );
  const facts = {
    motorwayKm: 0,
    withinMotorwayLimit: true,
    hasToll: false,
    hasFerry: ferries.length > 0,
    tolls: [],
    ferries,
    hasTimeRestrictions: places.some(({ lat }) => lat === TIMED_PASS.lat),
  };
  const stopIndexes = places.map((_, index) => index * POINTS_A_LEG);
  return measured({ points, stopIndexes, speed: KM_PER_HOUR }, facts);
}

const exact = ({ points }: SentLine) =>
  measured(
    { points, stopIndexes: [0, points.length - 1], speed: LINE_KM_PER_HOUR },
    { isLine: true },
  );

const summaryOf = ({ points, ...summary }: MockDayRoute) => {
  void points;
  return summary;
};

/** The routes that are stored: those of the trips it starts with are calculated already. */
export function createRouteStore(trips: StoredTrip[]) {
  const byTrip = new Map<string, Map<string, MockDayRoute>>();
  const routesFor = (tripId: string) => {
    const routes = byTrip.get(tripId) ?? new Map<string, MockDayRoute>();
    byTrip.set(tripId, routes);
    return routes;
  };
  const store = (tripId: string, { routeId, route }: { routeId: string; route: MockDayRoute }) => {
    routesFor(tripId).set(routeId, route);
    return { status: 200, body: { routeId, ...route } };
  };
  for (const trip of trips) {
    for (const { day, routeId, places } of routesOf(trip)) {
      if (!day.lineId) store(trip.id, { routeId, route: calculated(places) });
    }
  }

  return {
    /** As the answer of a trip has them: without their points, each only once. */
    summaries: (trip: StoredTrip) => {
      const named = new Set(dayRoutesOf(trip).map(({ routeId }) => routeId));
      return [...routesFor(trip.id)]
        .filter(([routeId]) => named.has(routeId))
        .map(([routeId, route]) => ({ routeId, ...summaryOf(route) }));
    },
    answer: (trip: StoredTrip, wanted: { dayId: string } | SentLine) => {
      if ('lineId' in wanted) {
        const routeId = hashOf(['line', wanted.lineId]);
        return store(trip.id, { routeId, route: exact(wanted) });
      }
      if (!trip.days.some(({ id }) => id === wanted.dayId)) {
        return { status: 404, body: DAY_NOT_FOUND };
      }
      const day = routesOf(trip).find(({ dayId }) => dayId === wanted.dayId);
      if (!day) return { status: 400, body: DAY_INCOMPLETE };
      const { routeId, places } = day;
      const known = [...byTrip.values()].flatMap((routes) => routes.get(routeId) ?? []);
      if (known.length > 0) return store(trip.id, { routeId, route: known[0] });
      if (day.day.lineId) return { status: 400, body: DAY_LINE_MISSING };
      return store(trip.id, { routeId, route: calculated(places) });
    },
    forget: (tripId: string) => void byTrip.delete(tripId),
  };
}

const ridesOf = (days: TripDay[]) => days.flatMap(({ tourIds = [] }) => tourIds);

const placesOf = ({ start, days, stays }: TripBody) => {
  const names = [
    start.name,
    ...days.flatMap(({ title, stops, end }) => [title, ...stops.map(({ name }) => name), end.name]),
    ...stays.flatMap(({ name, address }) => [name, address]),
  ];
  return [...new Set(names.filter(Boolean))];
};

function lengthOf(trip: TripBody, routes: { routeId: string; distanceKm: number }[]) {
  const kilometres = dayRoutesOf(trip).map(
    ({ routeId }) => routes.find((route) => route.routeId === routeId)?.distanceKm,
  );
  const known = kilometres.filter((km) => km !== undefined);
  if (known.length === 0 || known.length < kilometres.length) return {};
  const sum = known.reduce((total, km) => total + km, 0);
  return { distanceKm: Math.round(sum * 10) / 10 };
}

/** A row of the list. @param routes the summaries of its routes that are there */
export const tripSummary = (
  trip: StoredTrip,
  routes: { routeId: string; distanceKm: number }[],
  coverUrl?: string,
) => ({
  id: trip.id,
  kind: trip.kind,
  name: trip.name,
  ...(trip.startDate && { startDate: trip.startDate }),
  dayCount: trip.days.length,
  ridesByDay: daysToRide(trip).map(({ day }) => day.tourIds ?? []),
  ...lengthOf(trip, routes),
  places: placesOf(trip),
  tourCount: ridesOf(trip.days).length,
  tourIds: ridesOf(trip.days),
  updatedAt: trip.updatedAt,
  ...(trip.archived && { archived: true }),
  ...(coverUrl && { coverUrl }),
});

/** A day without the rides that are gone from the account. */
function dayView({ tourIds = [], ...day }: TripDay, ownTourIds: string[]): TripDay {
  const existing = tourIds.filter((tourId) => ownTourIds.includes(tourId));
  return { ...day, ...(existing.length > 0 && { tourIds: existing }) };
}

/** What the app reads of a trip, without what only the API needs. */
export const tripView = (trip: StoredTrip, ownTourIds: string[]) => ({
  id: trip.id,
  kind: trip.kind,
  name: trip.name,
  description: trip.description,
  startDate: trip.startDate,
  start: trip.start,
  defaults: trip.defaults,
  days: trip.days.map((day) => dayView(day, ownTourIds)),
  stays: trip.stays,
  ideas: trip.ideas,
  list: trip.list,
  costs: trip.costs,
  papers: trip.papers,
  cover: trip.cover,
  ...(trip.archived && { archived: true }),
  calendarSequence: trip.calendarSequence,
  revision: trip.revision,
  createdAt: trip.createdAt,
  updatedAt: trip.updatedAt,
});
