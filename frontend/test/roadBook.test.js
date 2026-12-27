import { describe, expect, it } from 'vitest';
import { daySketch, roadBook } from '../src/lib/roadBook.js';
import { lineColour } from '../src/lib/lineColours.js';
import { IDS, smallTrip, TRIER } from './smallTrip.js';

const HOUR = 3600;
const OUTLINE = [
  [49, 7],
  [48, 7],
];
const routed = (...seconds) => ({
  routeId: 'r',
  route: {
    outline: OUTLINE,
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

describe('roadBook', () => {
  const book = () => roadBook(smallTrip(), routes);

  it('has a page for each day that counts', () => {
    expect(book().map(({ number, date, name, kind }) => [number, date, name, kind])).toEqual([
      [1, '2027-06-04', 'Trier – Hotel Sonne', 'ride'],
      [2, '2027-06-05', 'Rest', 'rest'],
      [3, '2027-06-06', 'Bakery – Trier', 'ride'],
    ]);
  });

  it('says when one gets where, but not what one only rides through', () => {
    expect(book()[0]).toMatchObject({
      note: 'Bring a coat',
      way: [
        { ...TRIER, minute: 540, km: 0 },
        { name: 'Metz', lat: 49.12, lon: 6.177, minute: 600, km: 50 },
        { name: 'Hotel Sonne', lat: 48.079, lon: 7.358, minute: 720, km: 150 },
      ],
      outline: OUTLINE,
      colour: lineColour(0).colour,
      figures: { distanceKm: 150, durationSeconds: 2 * HOUR, isEstimate: false },
    });
  });

  it('names what a loop is ridden through where nothing else says which way to ride', () => {
    const [first, loop, ...others] = smallTrip().days;
    const [east, west] = ['East', 'West'].map((name, index) => {
      return { id: name, name, lat: 48, lon: 7 + index, through: true };
    });
    const wayOver = (stops) => {
      const days = [first, { ...loop, stops }, ...others];
      const { kind, way } = roadBook(smallTrip({ days }), new Map([[IDS.REST, routed(HOUR)]]))[1];
      return [kind, ...way.map(({ name }) => name)];
    };
    const inn = { id: 'inn', name: 'Inn', lat: 48.5, lon: 7.5 };
    expect(wayOver([east, west])).toEqual(['loop', 'Hotel Sonne', 'East', 'West', 'Hotel Sonne']);
    expect(wayOver([east, inn])).toEqual(['loop', 'Hotel Sonne', 'Inn', 'Hotel Sonne']);

    const [{ way }] = roadBook(smallTrip({ days: [{ ...first, stops: [east] }, loop] }), routes);
    expect(way.map(({ name }) => name)).toEqual(['Trier', 'Hotel Sonne']);
  });

  it('goes without times until there is a route', () => {
    const [, rest, home] = book();
    expect(home.way).toEqual([{ name: 'Bakery', lat: 48.08, lon: 7.36 }, TRIER]);
    expect(home.figures).toMatchObject({ isEstimate: true });
    expect([home.outline, home.colour]).toEqual([[], lineColour(1).colour]);
    expect(rest).toMatchObject({ figures: undefined, way: [], outline: [], colour: '' });
  });

  it('says no more than a route knows that is older than the stops', () => {
    const [{ way }] = roadBook(smallTrip(), new Map([[IDS.RIDE_OUT, routed()]]));
    expect(way.map(({ km }) => km)).toEqual([0, undefined, undefined]);
  });

  it('has the hotel of each night, and says when it is reached', () => {
    expect(book().map(({ hotel, isReached }) => [hotel?.name, isReached])).toEqual([
      ['Hotel Sonne', true],
      ['Hotel Sonne', false],
      [undefined, true],
    ]);
  });

  it('comes back to a hotel after another one', () => {
    const [first, second, , last] = smallTrip().days;
    const nightAt = (day, stayId) => ({ ...day, end: { kind: 'stay', stayId } });
    const days = [first, nightAt(second, IDS.OTHER_HOTEL), nightAt(last, IDS.HOTEL)];
    const { startDate, ...undated } = smallTrip({ days });
    const pages = roadBook(undated, new Map());
    expect(startDate).toBeTruthy();
    expect(pages.map(({ hotel }) => hotel?.id)).toEqual([IDS.HOTEL, IDS.OTHER_HOTEL, IDS.HOTEL]);
    expect(pages.map(({ isReached }) => isReached)).toEqual([true, true, true]);
    expect(pages.map(({ date }) => date)).toEqual(['', '', '']);
  });
});

describe('daySketch', () => {
  it('draws the way and its places to one scale, within the drawing', () => {
    const way = [
      { name: 'North', lat: 49, lon: 7 },
      { name: 'South', lat: 48, lon: 7 },
    ];
    const { line, dots } = daySketch({ outline: OUTLINE, way }, { width: 300, height: 200 });
    expect(line).toEqual(dots);
    expect(line.map(({ x }) => Math.round(x))).toEqual([150, 150]);
    const [north, south] = line.map(({ y }) => y);
    expect(north).toBeGreaterThan(0);
    expect(north).toBeLessThan(100);
    expect(north + south).toBeCloseTo(200);
  });
});
