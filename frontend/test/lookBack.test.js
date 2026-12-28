import { describe, expect, it } from 'vitest';
import {
  lackingIn,
  lookBackOfCollection,
  lookBackOfTrip,
  riddenParts,
  slidesOf,
} from '../src/lib/lookBack.js';
import { dayColours } from '../src/lib/tripDays.js';
import { smallTrip, IDS } from './smallTrip.js';

const LINE = [
  [49.7, 6.6],
  [48.1, 7.3],
];
const photo = (id, more = {}) => ({
  id,
  url: `https://blob.example/${id}`,
  ...more,
});
const ride = (id, more = {}) => ({
  id,
  name: `Ride ${id}`,
  createdAt: '2027-06-04T09:00:00',
  heatmapData: LINE,
  ...more,
});

const NOTHING_KNOWN = new Map();
const routeOf = (distanceKm) => ({
  route: {
    distanceKm,
    points: LINE,
    checkpoints: [
      { pointIndex: 0, km: 0 },
      { pointIndex: 1, km: distanceKm },
    ],
  },
});
const noted = (days) =>
  smallTrip({
    days: smallTrip().days.map((day) => ({ ...day, ...days[day.id] })),
  });
const ofTrip = ({ days = {}, tours = [], routes = NOTHING_KNOWN, cover, ownCover } = {}) =>
  lookBackOfTrip({ trip: { ...noted(days), id: 't1', cover }, routes, tours, ownCover });

describe('a trip looked back on', () => {
  it('has a part for each day that counts, with what was ridden in the place of the plan', () => {
    const tours = [ride('a', { distance: 210, elevationGain: 900, maxElevation: 1200 })];
    const { parts, ...rest } = ofTrip({
      days: { [IDS.RIDE_OUT]: { tourIds: ['a'] } },
      tours,
    });

    expect(parts.map(({ id, kind, number }) => [id, kind, number])).toEqual([
      [IDS.RIDE_OUT, 'ridden', 1],
      [IDS.REST, 'rest', 2],
      [IDS.RIDE_HOME, 'planned', 3],
    ]);
    expect(parts[0]).toEqual({
      ...dayColours(smallTrip()).get(IDS.RIDE_OUT),
      id: IDS.RIDE_OUT,
      kind: 'ridden',
      number: 1,
      count: 1,
      date: '2027-06-04',
      name: 'Trier – Hotel Sonne',
      places: ['Trier', 'Hotel Sonne'],
      lines: [LINE],
      figures: { km: 210, climbMetres: 900, highestMetres: 1200 },
      text: { title: '', text: 'Bring a coat', quote: '' },
      pictures: [],
      tourIds: ['a'],
    });
    expect(rest).toStrictEqual({
      id: 't1',
      kind: 'trip',
      name: 'To the Vosges',
      description: 'With friends',
      from: '2027-06-04',
      to: '2027-06-06',
      totals: {
        km: 210,
        climbMetres: 900,
        highestMetres: 1200,
        withoutTime: [IDS.RIDE_OUT],
        ridden: 1,
        planned: 1,
      },
      photos: [],
      placesFromStart: expect.any(Array),
    });
  });

  it('shows a planned day with its length and line, which no sum counts', () => {
    const routes = new Map([[IDS.RIDE_HOME, routeOf(300)]]);
    const { parts, totals } = ofTrip({ routes });
    expect(parts[2]).toMatchObject({
      kind: 'planned',
      figures: { plannedKm: 300 },
      lines: [LINE],
    });
    expect(totals).toStrictEqual({ ridden: 0, planned: 2 });
  });

  it('draws a day without a route from place to place, and a day of rest not at all', () => {
    const { parts } = ofTrip();
    expect(parts[2].lines).toHaveLength(1);
    expect(parts[2].lines[0][0]).toEqual([48.08, 7.36]);
    expect(parts[1].lines).toEqual([]);
  });

  it('has no line where nothing says where a day leads', () => {
    const { parts } = ofTrip({
      days: { [IDS.RIDE_HOME]: { end: { kind: 'open' } } },
    });
    expect(parts[2]).toMatchObject({ kind: 'planned', lines: [] });
  });

  it('knows how far its places lie from where it starts', () => {
    const { placesFromStart } = ofTrip();
    const kilometres = placesFromStart.map(({ name, km }) => [name, Math.round(km / 10) * 10]);
    expect(kilometres[0]).toEqual(['Trier', 0]);
    expect(kilometres).toContainEqual(['Hotel Sonne', 190]);
    const stops = [{ id: 'near', name: 'Beside the start', lat: 49.75, lon: 6.64 }];
    const over = ofTrip({ days: { [IDS.REST]: { stops } } }).placesFromStart;
    expect(over.find(({ name }) => name === stops[0].name).km).toBeLessThan(5);
  });

  it('names only the places it knows, before and after a night that is still open', () => {
    const { parts } = ofTrip({
      days: { [IDS.RIDE_OUT]: { end: { kind: 'open' } } },
      // Asked for, and not answered yet.
      routes: new Map([[IDS.RIDE_OUT, {}]]),
    });
    expect(parts[0].places).toEqual(['Trier']);
    expect(parts[0].figures).toEqual({});
    expect(parts[1].places).toEqual(['Hotel Sonne']);
  });

  it('names a day that ends where it began by up to two places it leads over', () => {
    const stop = (name) => ({ id: name || 'unnamed', name, lat: 48, lon: 7 });
    const nameOver = (names, more = {}) =>
      ofTrip({ days: { [IDS.REST]: { title: '', stops: names.map(stop), ...more } } }).parts[1]
        .name;
    expect(nameOver(['Grand Ballon'])).toBe('Hotel Sonne – Grand Ballon');
    expect(nameOver(['', 'Colmar', 'Grand Ballon', 'Munster', 'Turckheim'])).toBe(
      'Hotel Sonne – Colmar – Munster',
    );
    expect(nameOver(['Colmar', 'Munster'], { skippedStops: ['Colmar'] })).toBe(
      'Hotel Sonne – Munster',
    );
    expect(nameOver(['Colmar'], { title: ' Over the crest ' })).toBe('Over the crest');
    const onTheWay = { stops: [stop('Metz')] };
    const { parts } = ofTrip({
      days: { [IDS.RIDE_OUT]: onTheWay, [IDS.RIDE_HOME]: onTheWay },
    });
    expect(parts.map(({ name }) => name)).not.toContainEqual(expect.stringContaining('Metz'));
  });

  it('names no stop of a day round from the start, which may lie beside the home', () => {
    const stops = [{ id: 'bakery', name: 'Bakery next door', lat: 49.7, lon: 6.6 }];
    const { parts } = ofTrip({
      days: { [IDS.RIDE_OUT]: { stops, end: { kind: 'start' } } },
    });
    expect(parts[0].name).toBe('Trier');
  });

  it('keeps the planned length beside what was ridden, and leaves out what nobody knows', () => {
    const routes = new Map([[IDS.RIDE_OUT, routeOf(190)]]);
    const { parts } = ofTrip({
      routes,
      tours: [ride('a')],
      days: { [IDS.RIDE_OUT]: { tourIds: ['a'] } },
    });
    expect(parts[0].figures).toStrictEqual({ plannedKm: 190 });
  });

  it('is as fast as all rides of the day together, if each knows how long it moved', () => {
    const [first, second] = [
      { distance: 100, movingSeconds: 7200 },
      { distance: 50, movingSeconds: 3600 },
    ];
    const averageOf = (...known) =>
      ofTrip({
        tours: known.map((figures, index) => ride(String(index), figures)),
        days: {
          [IDS.RIDE_OUT]: { tourIds: known.map((_, index) => String(index)) },
        },
      }).parts[0].figures.averageKmh;
    expect(averageOf(first, second)).toBe(50);
    expect(averageOf(first, { distance: 50 })).toBeUndefined();
    expect(averageOf(first, { distance: 50, movingSeconds: 0 })).toBeUndefined();
  });

  it('forgets a ride that was deleted', () => {
    const { parts } = ofTrip({
      days: { [IDS.RIDE_OUT]: { tourIds: ['gone'] } },
    });
    expect(parts[0]).toMatchObject({ kind: 'planned', tourIds: [] });
  });

  it('takes a ride on a day of rest for ridden, in the colour of a day of rest', () => {
    const days = { [IDS.REST]: { tourIds: ['a'] } };
    const { parts, totals } = ofTrip({ days, tours: [ride('a')] });
    expect(parts[1]).toMatchObject({
      kind: 'ridden',
      colour: '#64748b',
      dashed: false,
    });
    expect(totals).toMatchObject({ ridden: 1, planned: 2 });
  });

  it('joins days of rest in a row that say nothing', () => {
    const rest = (id, more = {}) => ({
      ...{ id, title: '', note: '', stops: [], ...more },
      end: { kind: 'stay', stayId: IDS.HOTEL },
    });
    const [out, , , home] = smallTrip().days;
    const kindsOf = (...rests) =>
      lookBackOfTrip({
        trip: { ...smallTrip({ days: [out, ...rests, home] }), id: 't1' },
        routes: NOTHING_KNOWN,
        tours: [],
      }).parts.map(({ kind, count }) => `${kind} ${count}`);
    expect(kindsOf(rest('r1'), rest('r2'), rest('r3'))).toEqual([
      'planned 1',
      'rest 3',
      'planned 1',
    ]);
    expect(kindsOf(rest('r1'), rest('r2', { note: 'At the lake' }), rest('r3'))).toEqual([
      ...['planned 1', 'rest 1', 'rest 1', 'rest 1', 'planned 1'],
    ]);
    expect(kindsOf(rest('r1', { title: 'Market' }), rest('r2'))).toHaveLength(4);
  });

  it('may begin with a day of rest', () => {
    const [first, ...others] = smallTrip().days;
    const resting = { ...first, stops: [], note: '', end: { kind: 'start' } };
    const { parts } = lookBackOfTrip({
      trip: { ...smallTrip({ days: [resting, ...others] }), id: 't1' },
      routes: NOTHING_KNOWN,
      tours: [],
    });
    expect(parts[0]).toMatchObject({
      id: IDS.RIDE_OUT,
      kind: 'rest',
      count: 1,
    });
  });

  it('has the text of a day as it was meant, without the spaces around it', () => {
    const { parts } = ofTrip({
      days: { [IDS.REST]: { title: ' Rest ', note: '  \n' } },
    });
    expect(parts[1].text).toEqual({ title: 'Rest', text: '', quote: '' });
  });

  it('without a start has the dates of its rides, the earlier one of a day with two', () => {
    const dated = (id, day) => ride(id, { createdAt: `${day}T09:00:00` });
    const { parts, from, to } = lookBackOfTrip({
      trip: {
        ...noted({
          [IDS.RIDE_OUT]: { tourIds: ['b', 'a'] },
          [IDS.RIDE_HOME]: { tourIds: ['c'] },
        }),
        startDate: undefined,
        id: 't1',
      },
      routes: NOTHING_KNOWN,
      tours: [dated('a', '2027-07-01'), dated('b', '2027-07-02'), dated('c', '2027-07-05')],
    });
    expect(parts.map(({ date }) => date)).toEqual(['2027-07-01', '', '2027-07-05']);
    expect({ from, to }).toEqual({ from: '2027-07-01', to: '2027-07-05' });
  });

  it('has at most four photos of a day, spread over all, and the first one as its cover', () => {
    const images = Array.from({ length: 10 }, (_, index) =>
      photo(`p${index}`, { lat: 48, lon: 7 }),
    );
    const { parts, cover, photos } = ofTrip({
      days: {
        [IDS.RIDE_OUT]: { tourIds: ['a'] },
        [IDS.RIDE_HOME]: { tourIds: ['b'] },
      },
      tours: [
        ride('a', { images: [...images, { id: 'without a link' }] }),
        ride('b', { images: [photo('q0')] }),
      ],
    });
    expect(parts[0].pictures.map(({ imageId }) => imageId)).toEqual(['p0', 'p2', 'p5', 'p7']);
    expect(cover).toEqual({
      ...{ tourId: 'a', imageId: 'p0', url: 'https://blob.example/p0' },
      ...{ lat: 48, lon: 7 },
    });
    expect(photos.map(({ imageId }) => imageId)).toEqual(['p0', 'p2', 'p5', 'p7', 'q0']);
  });

  it('has the picture of the rider’s own as its cover, and no more photos for it', () => {
    const ownCover = { tourId: 't1', imageId: 'own', url: 'own.jpg', thumbUrl: 'own_thumb.jpg' };
    const planned = ofTrip({ ownCover });

    expect(planned.cover).toEqual(ownCover);
    expect(planned.photos).toEqual([]);
    expect(slidesOf(planned)).toEqual([ownCover]);
  });

  it('shows its photos one after the other, before them a cover that is none of them', () => {
    const [first, second, other] = ['1', '2', '3'].map((imageId) => ({ tourId: 'a', imageId }));
    const photos = [first, second];

    expect(slidesOf({ photos, cover: other })).toEqual([other, first, second]);
    expect(slidesOf({ photos, cover: { ...second } })).toEqual(photos);
    expect(slidesOf({ photos })).toEqual(photos);
  });

  it('has the cover that was chosen, also one it does not show otherwise, as long as it is there', () => {
    const images = Array.from({ length: 10 }, (_, index) => photo(`p${index}`));
    const coverOf = (cover) =>
      ofTrip({
        days: { [IDS.RIDE_OUT]: { tourIds: ['a'] } },
        tours: [ride('a', { images }), ride('b', { images: [photo('q')] })],
        cover,
      }).cover.imageId;

    expect(coverOf({ tourId: 'a', imageId: 'p3' })).toBe('p3');
    expect(coverOf({ tourId: 'a', imageId: 'gone' })).toBe('p0');
    expect(coverOf({ tourId: 'b', imageId: 'q' })).toBe('p0');
  });

  it('replays, compares and counts only what was ridden', () => {
    const lookBack = ofTrip({
      days: { [IDS.RIDE_HOME]: { tourIds: ['a'] } },
      tours: [ride('a')],
    });
    expect(riddenParts(lookBack).map(({ id }) => id)).toEqual([IDS.RIDE_HOME]);
  });

  it('leaves out a line of a single point', () => {
    const tours = [ride('a', { heatmapData: [[48, 7]] })];
    const { parts } = ofTrip({
      days: { [IDS.RIDE_OUT]: { tourIds: ['a'] } },
      tours,
    });
    expect(parts[0]).toMatchObject({ kind: 'ridden', lines: [] });
  });
});

describe('a collection looked back on', () => {
  const COLLECTION = {
    id: 'c1',
    name: 'Alps',
    description: 'In June',
    texts: [{ tourId: 'a', title: 'Up', text: 'Cold', quote: 'Brr', ignored: true }],
  };
  const NO_PHOTOS = { chosen: [], suggested: [] };
  const line = (number) => ({
    number,
    colour: `#00000${number}`,
    dashed: number === 2,
  });
  const rideItem = (tour, number) => ({
    id: tour.id,
    name: tour.name,
    ...line(number),
    tour,
  });
  const planItem = (plan, number) => ({
    id: plan.id,
    name: plan.name,
    ...line(number),
    plan,
  });
  const look = (items, highlights = NO_PHOTOS) =>
    lookBackOfCollection({ collection: COLLECTION, items, highlights });

  it('has a part for each ride and each planned route, in the order and colours of its list', () => {
    const tour = ride('a', {
      distance: 100,
      minElevation: 200,
      maxElevation: 900,
    });
    const plan = {
      id: 'p',
      name: 'Furka',
      distanceKm: 60,
      places: ['Realp'],
      outline: LINE,
    };
    expect(look([rideItem(tour, 1), planItem(plan, 2)])).toEqual({
      id: 'c1',
      kind: 'collection',
      name: 'Alps',
      description: 'In June',
      from: '2027-06-04',
      to: '2027-06-04',
      parts: [
        {
          ...{
            id: 'a',
            kind: 'ridden',
            number: 1,
            count: 1,
            colour: '#000001',
            dashed: false,
          },
          ...{ date: '2027-06-04', name: 'Ride a', places: [], lines: [LINE] },
          figures: { km: 100, highestMetres: 900 },
          text: { title: 'Up', text: 'Cold', quote: 'Brr' },
          pictures: [],
          tourIds: ['a'],
        },
        {
          ...{
            id: 'p',
            kind: 'planned',
            number: 2,
            count: 1,
            colour: '#000002',
            dashed: true,
          },
          ...{ date: '', name: 'Furka', places: ['Realp'], lines: [LINE] },
          figures: { plannedKm: 60 },
          text: { title: '', text: '', quote: '' },
          pictures: [],
          tourIds: [],
        },
      ],
      totals: {
        ...{ km: 100, highestMetres: 900, ridden: 1, planned: 1 },
        ...{ withoutTime: ['a'], withoutClimb: ['a'] },
      },
      photos: [],
      placesFromStart: [],
    });
  });

  it('takes a planned route it knows little of as it is', () => {
    const { parts, from, to } = look([planItem({ id: 'p', name: 'Furka' }, 1)]);
    expect(parts[0]).toMatchObject({ places: [], lines: [], figures: {} });
    expect({ from, to }).toEqual({ from: '', to: '' });
  });

  it('goes from its first ride to its last, in whatever order they are, dated or not', () => {
    const dated = (id, createdAt) => ride(id, { createdAt });
    const rides = [
      dated('b', '2027-06-09T09:00:00'),
      dated('a', '2027-06-04T09:00:00'),
      dated('c', '2027-06-06T09:00:00'),
      dated('undated', ''),
    ];
    const { from, to, parts } = look(rides.map((tour, index) => rideItem(tour, index + 1)));
    expect({ from, to }).toEqual({ from: '2027-06-04', to: '2027-06-09' });
    expect(parts[3].date).toBe('');
  });

  it('shows the chosen photos before the suggested ones, with where and when they were taken', () => {
    const images = [
      photo('one', { lat: 48.5, lon: 7.5, takenAt: '2027-06-04T10:00:00' }),
      ...['two', 'three', 'four', 'five'].map((id) => photo(id)),
    ];
    const picture = (imageId, tourId = 'a') => ({
      tourId,
      imageId,
      url: `signed/${imageId}`,
    });
    const cover = picture('two');
    const { parts, photos, ...rest } = look([rideItem(ride('a', { images }), 1)], {
      chosen: [cover, picture('one', 'other ride')],
      suggested: ['one', 'three', 'four', 'five', 'gone'].map((id) => picture(id)),
      cover,
    });
    expect(photos).toEqual([
      cover,
      {
        ...picture('one'),
        lat: 48.5,
        lon: 7.5,
        takenAt: '2027-06-04T10:00:00',
      },
      ...['three', 'four', 'five'].map((id) => picture(id)),
    ]);
    expect(parts[0].pictures).toEqual(photos.slice(0, 4));
    expect(rest.cover).toBe(cover);
  });

  it('has no photo of a ride that came without them', () => {
    const chosen = [{ tourId: 'a', imageId: 'one', url: 'signed' }];
    expect(look([rideItem(ride('a'), 1)], { chosen, suggested: [] }).photos).toEqual([]);
  });
});

describe('what the sums leave out', () => {
  it('is each part with a ride that does not say how long it moved or climbed', () => {
    const whole = { movingSeconds: 60, elevationGain: 0 };
    const parts = [
      { id: 'whole', rides: [whole] },
      { id: 'no time', rides: [whole, { ...whole, movingSeconds: 0 }] },
      { id: 'no heights', rides: [{ movingSeconds: 60 }, whole] },
      { id: 'a day of rest', rides: [] },
    ];
    expect(lackingIn(parts)).toStrictEqual({
      withoutTime: ['no time'],
      withoutClimb: ['no heights'],
    });
    expect(lackingIn(parts.slice(0, 1))).toStrictEqual({});
  });
});
