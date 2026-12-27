import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { daysAsPlanned, offerOfPace, riderPace } from '../src/lib/riderPace.js';

const HOUR = 3600;
const FOUR_HOURS = 4 * HOUR;
const START = '2027-06-03T07:00:00.000Z';

const ride = (changes = {}) => ({
  ...{ id: 'ride', createdAt: START, distance: 200, durationSeconds: 5 * HOUR },
  ...changes,
});
const day = (changes = {}) => ({ id: 'day', stops: [], tourIds: ['ride'], ...changes });
const daysOf = ({
  days = [day()],
  route = { distanceKm: 200, durationSeconds: FOUR_HOURS },
  tours = [ride()],
}) => daysAsPlanned({ trip: { days }, routes: new Map([['day', { route }]]), tours });

const AS_PLANNED = [{ plannedSeconds: FOUR_HOURS, riddenSeconds: 5 * HOUR }];

describe('a day that was ridden as planned', () => {
  it('says how long the road takes, and how long the rider was out', () => {
    expect(daysOf({})).toEqual(AS_PLANNED);
  });

  it('counts the time at its stops as planned', () => {
    const stops = [{ visitMinutes: 30 }, {}, { visitMinutes: 15 }];
    expect(daysOf({ days: [day({ stops })] })).toEqual([
      { plannedSeconds: FOUR_HOURS + 45 * 60, riddenSeconds: 5 * HOUR },
    ]);
  });

  it('lasts from the first start to the last end of its rides', () => {
    const tours = [
      ride({
        id: 'late',
        createdAt: '2027-06-03T11:00:00.000Z',
        distance: 90,
        durationSeconds: HOUR,
      }),
      ride({ id: 'early', distance: 110, durationSeconds: 3 * HOUR }),
    ];
    const days = [day({ tourIds: ['late', 'early', 'deleted'] })];
    expect(daysOf({ days, tours })).toEqual(AS_PLANNED);
  });

  it('is none without a ride, a route, or a ride that knows its time', () => {
    expect(daysOf({ days: [day({ tourIds: undefined })] })).toEqual([]);
    expect(daysOf({ tours: [] })).toEqual([]);
    expect(daysOf({ route: undefined, days: [day({ id: 'other' })] })).toEqual([]);
    expect(daysOf({ tours: [ride({ durationSeconds: null })] })).toEqual([]);
    expect(daysOf({ tours: [ride({ durationSeconds: undefined })] })).toEqual([]);
    expect(daysOf({ days: [day({ skipped: true })] })).toEqual([]);
  });

  it('does not wait for a second ride that knows no time', () => {
    const tours = [ride(), ride({ id: 'other', distance: 0, durationSeconds: null })];
    expect(daysOf({ tours, days: [day({ tourIds: ['ride', 'other'] })] })).toEqual([]);
  });

  it.each([
    [169, 0],
    [170, 1],
    [240, 1],
    [241, 0],
    [undefined, 0],
  ])('went about as far as planned: 200 km, and %s km ridden', (distance, count) => {
    expect(daysOf({ tours: [ride({ distance })] })).toHaveLength(count);
  });

  it.each([
    [2.39, 0],
    [2.4, 1],
    [10, 1],
    [10.01, 0],
  ])('was recorded from start to end: 4 h planned, and %s h ridden', (hours, count) => {
    expect(daysOf({ tours: [ride({ durationSeconds: hours * HOUR })] })).toHaveLength(count);
  });
});

describe('the pace of a rider', () => {
  const daysWith = (...shares) =>
    shares.map((share) => ({ plannedSeconds: 1000, riddenSeconds: 1000 * (1 + share) }));

  it('is not known from fewer than five days', () => {
    expect(riderPace([])).toEqual({ share: 0, days: 0 });
    expect(riderPace(daysWith(0.2, 0.2, 0.2, 0.2))).toEqual({ share: 0, days: 0 });
  });

  it('is that of the day in the middle, so that one long lunch changes nothing', () => {
    const { share, days } = riderPace(daysWith(1.4, 0.1, 0.3, 0.2, 0.05));
    expect(share).toBeCloseTo(0.2);
    expect(days).toBe(5);
  });

  it('lies between the two in the middle of an even number', () => {
    expect(riderPace(daysWith(0.4, 0.1, 0.3, 0.2, 0, 1)).share).toBeCloseTo(0.25);
  });
});

describe('what is offered for a day', () => {
  it('are the pauses that make up for it, and how much longer that is than so planned', () => {
    const { share, days, breakMinutes } = offerOfPace({ share: 0.215, days: 6 }, 15);
    expect({ days, breakMinutes }).toEqual({ days: 6, breakMinutes: 25 });
    // Two hours and a quarter are planned, 2 h 25.8 min needed.
    expect(share).toBeCloseTo(0.08);
  });

  it('is nothing once it was taken over, or while nothing is known', () => {
    expect(offerOfPace({ share: 0.215, days: 6 }, 25)).toBeUndefined();
    expect(offerOfPace({ share: 0.215, days: 6 }, 24)).toBeUndefined();
    expect(offerOfPace({ share: 0.215, days: 6 }, 20)).toMatchObject({ breakMinutes: 25 });
    expect(offerOfPace({ share: 0, days: 0 }, 60)).toBeUndefined();
  });

  it('are shorter pauses for who is faster, but never less than none', () => {
    const offer = offerOfPace({ share: -0.1, days: 5 }, 20);
    expect(offer.breakMinutes).toBe(0);
    expect(offer.share).toBeCloseTo(0.9 / (1 + 20 / 120) - 1);
    expect(offerOfPace({ share: -0.1, days: 5 }, 0)).toBeUndefined();
  });

  it('are never more than a day can hold', () => {
    expect(offerOfPace({ share: 1.4, days: 5 }, 20).breakMinutes).toBe(120);
  });
});

it('offers nothing more once its pauses were taken over, whatever the rider needs', () => {
  fc.assert(
    fc.property(
      fc.array(fc.double({ min: -0.4, max: 1.5, noNaN: true }), { minLength: 5, maxLength: 12 }),
      fc.integer({ min: 0, max: 120 }),
      (shares, planned) => {
        const pace = riderPace(
          shares.map((share) => ({ plannedSeconds: 1000, riddenSeconds: 1000 * (1 + share) })),
        );
        const offer = offerOfPace(pace, planned);
        const breakMinutes = offer?.breakMinutes ?? planned;
        expect(offerOfPace(pace, breakMinutes)).toBeUndefined();
        expect(breakMinutes).toBeGreaterThanOrEqual(0);
        expect(breakMinutes).toBeLessThanOrEqual(120);
        // Longer pauses for who needs longer than planned, shorter ones for who does not.
        expect(Math.sign(offer?.share ?? 0) * (breakMinutes - planned)).toBeGreaterThanOrEqual(0);
      },
    ),
  );
});
