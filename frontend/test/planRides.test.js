import { describe, expect, it } from 'vitest';
import { applyOperations, newCollection } from '../src/lib/collections.js';
import {
  isRefused,
  isRiddenIn,
  ridesInPlace,
  ridesToChoose,
  withRefused,
} from '../src/lib/planRides.js';

const pair = (planId, tourId) => ({ planId, tourId });

describe('a no to a ride and a planned route', () => {
  it('is remembered for the two of them alone', () => {
    const refused = withRefused([], [pair('p', 'a')]);

    expect(isRefused(refused)(pair('p', 'a'))).toBe(true);
    expect(isRefused(refused)(pair('p', 'b'))).toBe(false);
    expect(isRefused(refused)(pair('q', 'a'))).toBe(false);
  });

  it('is kept once, and the oldest of many go', () => {
    const many = Array.from({ length: 200 }, (_, index) => pair('p', `${index}`));
    const refused = withRefused(withRefused([], many), [pair('p', '199'), pair('p', 'new')]);

    expect(refused).toHaveLength(200);
    expect(isRefused(refused)(pair('p', '0'))).toBe(false);
    expect(['1', '199', 'new'].every((id) => isRefused(refused)(pair('p', id)))).toBe(true);
  });
});

describe('a ride in the place of a planned route', () => {
  const ALPS = {
    ...newCollection({ id: 'c', name: 'Alps', tourIds: ['a'], planIds: ['p'] }),
    order: 'own',
    itemOrder: ['p', 'a'],
  };

  it('is there with its other recordings, in one go', () => {
    const operations = ridesInPlace({ planId: 'p', tourIds: ['x', 'y', 'z'] });

    const { document, skipped } = applyOperations(ALPS, operations);

    expect(document).toMatchObject({ planIds: [], itemOrder: ['x', 'a', 'y', 'z'] });
    expect(skipped).toEqual([]);
    expect(isRiddenIn(document, pair('p', 'x'))).toBe(true);
  });

  it('is not there where another device was faster', () => {
    expect(isRiddenIn(ALPS, pair('p', 'x'))).toBe(false);
    expect(isRiddenIn(ALPS, pair('p', 'a'))).toBe(false);
    expect(isRiddenIn({ ...ALPS, planIds: [] }, pair('p', 'x'))).toBe(false);
  });
});

describe('the rides to choose from', () => {
  it('begin with those that go there, then the newest', () => {
    const tours = ['2026-05-01', '2026-07-01', '2026-06-01', '2026-04-01'].map((date) => ({
      id: date,
      createdAt: `${date}T08:00:00.000Z`,
    }));
    const fittingIds = ['2026-04-01', '2026-06-01', 'deleted'];

    const { fitting, others } = ridesToChoose({ tours, fittingIds });

    expect(fitting.map(({ id }) => id)).toEqual(['2026-04-01', '2026-06-01']);
    expect(others.map(({ id }) => id)).toEqual(['2026-07-01', '2026-05-01']);
    expect(tours[0].id).toBe('2026-05-01');
  });
});
