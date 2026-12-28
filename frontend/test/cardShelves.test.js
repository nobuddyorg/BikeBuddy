import { describe, expect, it } from 'vitest';
import { cardShelves } from '../src/lib/cardShelves.js';

const TRIP = { id: 't', kind: 'trip' };
const OLD_TRIP = { id: 'to', kind: 'trip', archived: true };
const COLLECTION = { id: 'c', kind: 'collection' };
const OLD_COLLECTION = { id: 'co', kind: 'collection', archived: true };
const EVERY = [OLD_TRIP, TRIP, COLLECTION, OLD_COLLECTION];

describe('cardShelves', () => {
  it.each([
    ['all', [TRIP, COLLECTION], [OLD_TRIP, OLD_COLLECTION]],
    ['trip', [TRIP], [OLD_TRIP]],
    ['collection', [COLLECTION], [OLD_COLLECTION]],
  ])('shows %s, and the same kind in the archive', (filter, open, archived) => {
    expect(cardShelves(EVERY, filter)).toEqual({ isMixed: true, filter, open, archived });
  });

  it('offers a choice as long as the other kind is in the archive', () => {
    expect(cardShelves([TRIP, OLD_COLLECTION], 'collection')).toMatchObject({
      isMixed: true,
      open: [],
      archived: [OLD_COLLECTION],
    });
  });

  it('shows what there is where only one kind is left, whatever was chosen before', () => {
    expect(cardShelves([COLLECTION], 'trip')).toEqual({
      isMixed: false,
      filter: 'all',
      open: [COLLECTION],
      archived: [],
    });
    expect(cardShelves([], 'trip')).toEqual({
      isMixed: false,
      filter: 'all',
      open: [],
      archived: [],
    });
  });
});
