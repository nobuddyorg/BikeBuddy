import { describe, expect, it } from 'vitest';
import { changed, helperParts } from '../src/lib/tripParts.js';

const PLACE = { id: 'a', lat: 47.9, lon: 7.1, countryCode: 'FR', regionCodes: ['FR-68'] };

describe('what has an id beside the days', () => {
  it('is nothing on a trip without a list, costs and papers', () => {
    expect(helperParts({})).toEqual([]);
  });

  it('is each line of them', () => {
    const [item, cost, paper] = ['i', 'c', 'p'].map((id) => ({ id }));

    expect(helperParts({ list: [item], costs: { lines: [cost] }, papers: [paper] })).toEqual([
      item,
      cost,
      paper,
    ]);
  });
});

describe('a place that is changed', () => {
  it('forgets its country and region where it moves', () => {
    expect(changed(PLACE, { changes: { lat: 46, lon: 8 } })).toEqual({ id: 'a', lat: 46, lon: 8 });
    const moved = { lat: 46, lon: 8, countryCode: 'CH' };
    expect(changed(PLACE, { changes: moved })).toEqual({ id: 'a', ...moved });
  });

  it('keeps them otherwise', () => {
    expect(changed(PLACE, { changes: { name: 'Col' } })).toEqual({ ...PLACE, name: 'Col' });
    expect(changed({ ...PLACE, note: 'x' }, { unset: ['note'] })).toEqual(PLACE);
  });
});
