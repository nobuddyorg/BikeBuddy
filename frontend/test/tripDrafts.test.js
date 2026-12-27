import { describe, expect, it } from 'vitest';
import { tripEnds, tripOf } from '../src/lib/tripDrafts.js';
import { tripBody } from '../src/lib/tripOperations.js';
import { countingIds } from './smallTrip.js';

const TRIER = { name: 'Trier', lat: 49.757, lon: 6.641 };
const METZ = { name: 'Metz', lat: 49.12, lon: 6.177 };
const COLMAR = { name: 'Colmar', lat: 48.079, lon: 7.358 };

const dayTo = (end) => ({ id: `to ${end.name}`, title: '', note: '', stops: [], end });
const read = (ends, start = TRIER) => ({ start, days: ends.map(dayTo), ideas: [] });
const at = (place) => ({ kind: 'place', ...place });

describe('tripEnds', () => {
  it('names the start and the night farthest from it', () => {
    const ends = [at(METZ), at(COLMAR), at(METZ), { kind: 'start' }];
    expect(tripEnds(read(ends))).toEqual({ start: 'Trier', destination: 'Colmar' });
  });

  it.each([
    ['the start has none', [at(METZ)], { ...TRIER, name: '' }],
    ['no night has one', [at({ ...METZ, name: '' })], TRIER],
    ['it is a loop from home', [{ kind: 'start' }], TRIER],
  ])('has no names where %s', (_, ends, start) => {
    expect(tripEnds(read(ends, start))).toBeUndefined();
  });
});

describe('tripOf', () => {
  it('is a new trip of the days that were read', () => {
    const { days } = read([at(METZ)]);
    const start = { ...TRIER, countryCode: 'DE', regionCodes: ['DE-RP'] };
    const { trip } = tripOf(
      { start: { ...start, detail: 'a town' }, days, ideas: [{ id: 'i' }] },
      { id: 't', name: 'x'.repeat(201), newId: countingIds() },
    );
    expect(trip).toMatchObject({ id: 't', kind: 'trip', start, days, ideas: [{ id: 'i' }] });
    expect(trip.start).toEqual(start);
    expect(trip.name.length).toBeLessThanOrEqual(200);
    expect(tripBody(trip)).toMatchObject({ stays: [], calendarSequence: 0 });
    expect(trip).not.toHaveProperty('startDate');
  });

  it('sleeps at a hotel wherever it goes on the next day', () => {
    const { trip } = tripOf(read([at(METZ), at(COLMAR)]), {
      id: 't',
      name: 'A',
      newId: countingIds(),
    });
    expect(trip.stays).toMatchObject([{ ...METZ, status: 'idea' }]);
    expect(trip.days.map(({ end }) => end.kind)).toEqual(['stay', 'place']);
  });

  it('takes a start that has no name', () => {
    const { lat, lon } = TRIER;
    const { trip } = tripOf(read([at(METZ)], { lat, lon }), {
      id: 't',
      name: 'A',
      newId: countingIds(),
    });
    expect(trip.start).toEqual({ name: '', lat, lon });
  });

  it('holds as many ideas as the API stores', () => {
    const withIdeas = (count) => ({ ...read([at(METZ)]), ideas: Array(count).fill({ id: 'i' }) });
    expect(tripOf(withIdeas(60), { id: 't', name: 'A', newId: countingIds() })).toHaveProperty(
      'trip',
    );
    expect(tripOf(withIdeas(61), { id: 't', name: 'A', newId: countingIds() })).toEqual({
      refused: 'tooManyIdeas',
    });
  });
});
