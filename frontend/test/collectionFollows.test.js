import { describe, expect, it } from 'vitest';
import { MAX_COLLECTION_ITEMS } from '../src/lib/collectionItems.js';
import { applyOperations, collectionBody, newCollection } from '../src/lib/collections.js';

const JUNE = { year: 2026, months: [6] };
const collection = (changes = {}) => ({
  ...newCollection({ id: 'c1', name: 'June', tourIds: ['a', 'b'] }),
  ...changes,
});
const many = (count, name) => Array.from({ length: count }, (_, index) => `${name}${index}`);
const after = (operation, before) => {
  const { document, skipped } = applyOperations(collection(before), [operation]);
  expect(skipped).toEqual([]);
  return document;
};

describe('the operations on a collection with a rule', () => {
  it('gives it the rule, with the rides that come in and without those that go', () => {
    const photo = (tourId) => ({ tourId, imageId: `of ${tourId}` });
    const document = after(
      { kind: 'setRule', rule: JUNE, tourIds: ['b', 'c'], goneIds: ['a'] },
      { highlights: [photo('a'), photo('b')], cover: photo('a') },
    );
    expect(document).toMatchObject({
      ...{ rule: JUNE, tourIds: ['b', 'c'], highlights: [photo('b')] },
    });
    expect(document).not.toHaveProperty('cover');
  });

  it('takes in only as many rides as it has room for', () => {
    const tourIds = many(MAX_COLLECTION_ITEMS, 'r');
    const document = after({ kind: 'setRule', rule: JUNE, tourIds, goneIds: ['a'] });
    expect(document.tourIds).toHaveLength(MAX_COLLECTION_ITEMS);
    expect(document.tourIds).toContain('b');
    expect(document.tourIds).not.toContain(tourIds[MAX_COLLECTION_ITEMS - 1]);
  });

  it('lets rides follow that fit, but none that was taken out since', () => {
    const rule = { ...JUNE, leftOut: ['c'] };
    expect(after({ kind: 'follow', tourIds: ['b', 'c', 'd'] }, { rule }).tourIds).toEqual([
      ...['a', 'b', 'd'],
    ]);
  });

  it('lets all follow while none was taken out', () => {
    expect(after({ kind: 'follow', tourIds: ['c'] }, { rule: JUNE }).tourIds).toContain('c');
  });

  it.each([
    ['without a rule', {}],
    ['whose rule has ended', { rule: {} }],
  ])('lets none follow into one %s', (_name, before) => {
    const operation = { kind: 'follow', tourIds: ['c'] };
    expect(applyOperations(collection(before), [operation]).skipped).toEqual([operation]);
  });

  it('remembers a ride that is taken out, until it is added again', () => {
    const removed = after({ kind: 'remove', itemIds: ['a', 'not in it'] }, { rule: JUNE });
    expect(removed).toMatchObject({ tourIds: ['b'], rule: { ...JUNE, leftOut: ['a'] } });

    const { document } = applyOperations(removed, [{ kind: 'add', tourIds: ['a'] }]);
    expect(document.tourIds).toContain('a');
    expect(document.rule).toEqual(JUNE);
  });

  it('remembers one ride once, and 200 at most, the oldest fall off', () => {
    const leftOut = many(200, 'x');
    const [oldest, ...younger] = leftOut;
    const ruleAfter = (rule) => after({ kind: 'remove', itemIds: ['a'] }, { rule }).rule;
    expect(ruleAfter({ ...JUNE, leftOut })).toEqual({ ...JUNE, leftOut: [...younger, 'a'] });
    expect(ruleAfter({ ...JUNE, leftOut })).not.toContain(oldest);
    expect(ruleAfter({ ...JUNE, leftOut: ['a'] }).leftOut).toEqual(['a']);
  });

  it('leaves a planned route that is added or taken out to the rider', () => {
    const rule = { ...JUNE, leftOut: ['x'] };
    const added = after({ kind: 'add', planIds: ['p'] }, { rule });
    expect(added).toMatchObject({ planIds: ['p'], rule });
    expect(applyOperations(added, [{ kind: 'remove', itemIds: ['p'] }]).document.rule).toEqual(
      rule,
    );
  });

  it('remembers nothing without a condition', () => {
    const remove = { kind: 'remove', itemIds: ['a'] };
    expect(after(remove)).not.toHaveProperty('rule');
    expect(after(remove, { rule: {} }).rule).toEqual({});
  });
});

describe('what is sent of a rule', () => {
  it('is the rule, an empty one to end it, and nothing where there never was one', () => {
    expect(collectionBody(collection({ rule: JUNE })).rule).toEqual(JUNE);
    expect(collectionBody(collection({ rule: {} })).rule).toEqual({});
    expect(collectionBody(collection())).not.toHaveProperty('rule');
  });
});
