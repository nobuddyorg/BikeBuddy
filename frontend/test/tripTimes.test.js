import { describe, expect, it } from 'vitest';
import { roadBook } from '../src/lib/roadBook.js';
import { tripTimes } from '../src/lib/tripTimes.js';
import { IDS, smallTrip } from './smallTrip.js';

const HOUR = 3600;
const routed = (...seconds) => ({
  routeId: 'r',
  route: {
    distanceKm: seconds.length * 50,
    durationSeconds: seconds.at(-1),
    checkpoints: [0, ...seconds].map((until, index) => ({
      pointIndex: index,
      km: index * 50,
      seconds: until,
    })),
  },
});
const routes = new Map([
  [IDS.RIDE_OUT, routed(HOUR, 1.5 * HOUR, 2 * HOUR)],
  [IDS.RIDE_HOME, { routeId: 'later' }],
]);

describe('tripTimes', () => {
  it('reckons with the time at a stop, and leaves as the whole trip does', () => {
    // An hour of riding to Metz, an hour there, another hour to the hotel.
    expect(tripTimes(smallTrip(), routes)).toEqual(new Map([[IDS.RIDE_OUT, [540, 600, 690, 720]]]));
  });

  it('leaves and pauses as the day says', () => {
    const [first, ...others] = smallTrip().days;
    const long = new Map([[IDS.RIDE_OUT, routed(3 * HOUR)]]);
    const day = { ...first, stops: [], departMinute: 600, breakMinutes: 40 };
    expect(tripTimes(smallTrip({ days: [day, ...others] }), long)).toEqual(
      new Map([[IDS.RIDE_OUT, [600, 820]]]),
    );
  });
});

describe('roadBook', () => {
  const book = roadBook(smallTrip(), routes);

  it('has a page for each day that counts', () => {
    expect(book.map(({ number, date, name, kind }) => [number, date, name, kind])).toEqual([
      [1, '2027-06-04', 'Trier – Hotel Sonne', 'ride'],
      [2, '2027-06-05', 'Rest', 'rest'],
      [3, '2027-06-06', 'Bakery – Trier', 'ride'],
    ]);
  });

  it('says when one gets where, but not what one only rides through', () => {
    expect(book[0]).toMatchObject({
      note: 'Bring a coat',
      way: [
        { name: 'Trier', minute: 540 },
        { name: 'Metz', minute: 600 },
        { name: 'Hotel Sonne', minute: 720 },
      ],
      figures: { distanceKm: 150, durationSeconds: 2 * HOUR, isEstimate: false },
    });
  });

  it('goes without times until there is a route', () => {
    const [, rest, home] = book;
    expect(home.way).toEqual([{ name: 'Bakery' }, { name: 'Trier' }]);
    expect(home.figures).toMatchObject({ isEstimate: true });
    expect([rest.figures, rest.way]).toEqual([undefined, []]);
  });

  it('describes a hotel on the day it is reached', () => {
    expect(book.map(({ hotel }) => hotel?.name)).toEqual(['Hotel Sonne', undefined, undefined]);
  });

  it('comes back to a hotel after another one', () => {
    const [first, second, , last] = smallTrip().days;
    const nightAt = (day, stayId) => ({ ...day, end: { kind: 'stay', stayId } });
    const days = [first, nightAt(second, IDS.OTHER_HOTEL), nightAt(last, IDS.HOTEL)];
    const { startDate, ...undated } = smallTrip({ days });
    const pages = roadBook(undated, new Map());
    expect(startDate).toBeTruthy();
    expect(pages.map(({ hotel }) => hotel?.id)).toEqual([IDS.HOTEL, IDS.OTHER_HOTEL, IDS.HOTEL]);
    expect(pages.map(({ date }) => date)).toEqual(['', '', '']);
  });
});
