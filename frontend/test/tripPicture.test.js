import { describe, expect, it } from 'vitest';
import { tripPicture } from '../src/lib/tripPicture.js';
import { IDS, smallTrip } from './smallTrip.js';

const { RIDE_OUT, RIDE_HOME } = IDS;
const OUTLINE = [
  [49.757, 6.641],
  [48.079, 7.358],
];
const route = (changes = {}) => ({
  routeId: 'r',
  distanceKm: 210,
  durationSeconds: 14_400,
  climbMetres: 900,
  outline: OUTLINE,
  checkpoints: [
    { pointIndex: 0, km: 0, seconds: 0 },
    { pointIndex: 1, km: 210, seconds: 14_400 },
  ],
  ...changes,
});
const ROUTES = new Map([
  [RIDE_OUT, route()],
  [RIDE_HOME, route({ distanceKm: 100 })],
]);
const pictureOf = (trip = smallTrip(), { routes = ROUTES, today = '2026-01-01' } = {}) =>
  tripPicture(trip, { routes, today, dayLabel: (number) => `Day ${number}` });

describe('the picture of a trip', () => {
  it('shows its days as rides, with the number and colour they have in the trip', () => {
    const { title, rides } = pictureOf();

    expect(title).toBe(smallTrip().name);
    expect(rides).toEqual([
      {
        tour: {
          id: RIDE_OUT,
          name: 'Trier – Hotel Sonne',
          distance: 210,
          elevationGain: 900,
          movingSeconds: 14_400,
          heatmapData: OUTLINE,
        },
        number: 1,
        colour: expect.stringMatching(/^#/),
        dashed: false,
        isPlanned: true,
      },
      expect.objectContaining({ number: 3, dashed: false }),
    ]);
    expect(rides[1].colour).not.toBe(rides[0].colour);
  });

  it('leaves out a day that has no route yet', () => {
    const { rides } = pictureOf(smallTrip(), { routes: new Map([[RIDE_HOME, route()]]) });
    expect(rides.map(({ tour }) => tour.id)).toEqual([RIDE_HOME]);
  });

  it('calls a day without a name by its number', () => {
    const [first] = smallTrip().days;
    const day = {
      ...first,
      title: '',
      stops: [],
      end: { kind: 'place', lat: 48, lon: 7, name: '' },
    };
    const start = { lat: 49.757, lon: 6.641, name: '' };
    const { rides } = pictureOf(smallTrip({ start, days: [day] }));
    expect(rides[0].tour.name).toBe('Day 1');
  });

  it('knows where the home is, and all days, those of rest too', () => {
    expect(pictureOf().planned).toEqual({ start: [49.757, 6.641], dayCount: 3 });
  });

  it('tells the date only once the trip is over: nobody is at home before', () => {
    const { startDate } = smallTrip();
    expect(startDate).toBe('2027-06-04');
    expect(pictureOf(smallTrip(), { today: '2027-06-06' }).planned).not.toHaveProperty('startDate');
    expect(pictureOf(smallTrip(), { today: '2027-06-07' }).planned).toEqual({
      start: [49.757, 6.641],
      dayCount: 3,
      startDate,
    });
  });
});
