import { describe, expect, it } from 'vitest';
import {
  choiceForId,
  collectionKey,
  holding,
  withCollection,
  withoutCollection,
} from '../src/lib/collectionSummaries.js';

describe('holding', () => {
  it.each([
    [['a'], 'all'],
    [['a', 'b'], 'all'],
    [['a', 'x'], 'some'],
    [['x'], 'none'],
    [[], 'none'],
  ])('%j are in the collection: %s', (tourIds, expected) => {
    expect(holding({ tourIds: ['a', 'b', 'c'] }, { tourIds })).toBe(expected);
  });
});

describe('the list of collections', () => {
  const summary = (id, name, updatedAt) => ({ id, name, updatedAt, tourIds: [] });
  const list = [summary('1', 'Alps 2026', '2026-07-02'), summary('2', 'Ardèche', '2026-07-01')];

  it('has a changed or a new one where the API would list it', () => {
    const changed = summary('2', 'Ardèche', '2026-07-03');
    expect(withCollection(list, changed)).toEqual([changed, list[0]]);
    const old = summary('3', 'Eifel', '2025-01-01');
    expect(withCollection(list, old)).toEqual([...list, old]);
  });

  it('loses a deleted one', () => {
    expect(withoutCollection(list, '1')).toEqual([list[1]]);
    expect(collectionKey('1')).toBe('collection:1');
  });
});

describe('choiceForId', () => {
  it('is always the same one for the same id', () => {
    const choices = ['sea', 'hills', 'heath'];
    expect(choiceForId('', choices)).toBe('sea');
    expect(choiceForId('a', choices)).toBe('hills');
    expect(choiceForId('b', choices)).toBe('heath');
    expect(choiceForId('ab', choices)).toBe('sea');
  });
});
