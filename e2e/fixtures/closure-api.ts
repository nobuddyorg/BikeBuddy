// What the API says about closed roads. No Playwright here: the contract test of the weather mocks holds
// it to functions/src/lib/closureAnswer.js, which writes the real answer.
import type { Position, StoredTrip } from './trip-api';

export type ClosureAnswer =
  | { closed: false; unchecked?: true }
  | { closed: true; at: Position; detourKm?: number; detourSeconds?: number };

const NOTHING_CLOSED: ClosureAnswer = { closed: false };

/** The way round the Stelvio pass in January, as the routing server found it. */
export const PASS_CLOSED: ClosureAnswer = {
  closed: true,
  at: { lat: 46.5286, lon: 10.4531 },
  detourKm: 50.8,
  detourSeconds: 6492,
};

/** The same where no other road leads there. */
export const NO_WAY_ROUND: ClosureAnswer = { closed: true, at: PASS_CLOSED.at };

/** For a road that the API has nothing to compare with. */
export const NOT_CHECKED: ClosureAnswer = { closed: false, unchecked: true };

const error = (status: number, key: string) => ({ status, body: { error: `errors.${key}` } });

export function createClosureApi({ trips }: { trips: () => StoredTrip[] }) {
  let answer = NOTHING_CLOSED;
  let outage = { status: 0, key: '' };
  const asked: string[] = [];
  return {
    show: (wanted: ClosureAnswer) => void (answer = wanted),
    /** Refuses as the API does, e.g. 503 with 'routingUnavailable', until `repair`. */
    breakDown: (status: number, key: string) => void (outage = { status, key }),
    repair: () => void (outage = { status: 0, key: '' }),
    /** The days of each request, in turn. */
    asked: () => asked,
    answer(tripId: string, { dayId }: { dayId: string }) {
      asked.push(dayId);
      const trip = trips().find(({ id }) => id === tripId);
      if (!trip) return error(404, 'collectionNotFound');
      if (!trip.days.some(({ id }) => id === dayId)) return error(404, 'dayNotFound');
      if (!trip.startDate) return error(400, 'dayUndated');
      if (outage.status) return error(outage.status, outage.key);
      return { status: 200, body: answer };
    },
  };
}
