import { describe, expect, it } from 'vitest';
import {
  hasConditions,
  needsLines,
  regionOf,
  ridesByRule,
  ridesToAdd,
  ruleChange,
} from '../src/lib/collectionRule.js';
import { MAX_COLLECTION_ITEMS } from '../src/lib/collectionItems.js';
import { applyOperations, newCollection } from '../src/lib/collections.js';

const ALPS = { south: 46, west: 7, north: 48, east: 12 };
const ride = (id, more = {}) => ({
  ...{ id, name: 'Sunday', createdAt: '2026-06-15T09:00:00', distance: 100 },
  ...more,
});
const on = (id, day) => ride(id, { createdAt: `${day}T09:00:00` });
const collection = (changes = {}) => ({ ...newCollection({ id: 'c1', name: 'June' }), ...changes });

describe('a rule', () => {
  it('says something of the rides only with a condition', () => {
    expect(hasConditions()).toBe(false);
    expect(hasConditions({})).toBe(false);
    expect(hasConditions({ leftOut: ['a'] })).toBe(false);
    expect(hasConditions({ minKm: 100, leftOut: ['a'] })).toBe(true);
  });

  it('needs the lines of the rides only for a region', () => {
    expect(needsLines({ region: ALPS })).toBe(true);
    expect(needsLines({ year: 2026 })).toBe(false);
    expect(needsLines()).toBe(false);
  });

  it('keeps the view of a map that shows more than the world within it', () => {
    expect(regionOf({ south: -100, west: -200, north: 100, east: 200, zoom: 1 })).toEqual({
      ...{ south: -90, west: -180, north: 90, east: 180 },
    });
    expect(regionOf(ALPS)).toEqual(ALPS);
  });
});

describe('the rides of a rule', () => {
  const idsOf = (rule, tours) => ridesByRule({ rule, tours });

  it('are those of its year, its months or both, the newest first', () => {
    const tours = [
      on('may25', '2025-05-31'),
      on('may26', '2026-05-01'),
      on('june26', '2026-06-30'),
    ];
    expect(idsOf({ year: 2026 }, tours)).toEqual(['june26', 'may26']);
    expect(idsOf({ months: [5] }, tours)).toEqual(['may26', 'may25']);
    expect(idsOf({ year: 2026, months: [5, 7] }, tours)).toEqual(['may26']);
    expect(idsOf({ minKm: 1 }, [ride('undated', { createdAt: '' })])).toEqual([]);
  });

  it('are as long as it says, both ends counted; one of unknown length counts as none', () => {
    const tours = [80, 100, 200, 201].map((distance) => ride(String(distance), { distance }));
    tours.push(ride('unknown', { distance: null }));
    expect(idsOf({ minKm: 100, maxKm: 200 }, tours)).toEqual(['100', '200']);
    expect(idsOf({ maxKm: 80 }, tours)).toEqual(['80', 'unknown']);
    expect(idsOf({ minKm: 1 }, tours)).not.toContain('unknown');
  });

  it('have the words of its name, whatever the case, the accents and the spaces', () => {
    const tours = [ride('a', { name: 'Über den Fürkapass' }), ride('b', { name: 'Furt' })];
    expect(idsOf({ name: ' furka ' }, tours)).toEqual(['a']);
    expect(idsOf({ name: 'FUR' }, tours)).toEqual(['a', 'b']);
  });

  it.each([
    ['inside', [[47, 8]], ['a']],
    ['on its lower corner', [[46, 7]], ['a']],
    ['on its upper corner', [[48, 12]], ['a']],
    ['south of it', [[45.9, 8]], []],
    ['north of it', [[48.1, 8]], []],
    ['west of it', [[47, 6.9]], []],
    ['east of it', [[47, 12.1]], []],
    [
      'only passing through',
      [
        [45, 8],
        [47, 8],
        [49, 8],
      ],
      ['a'],
    ],
  ])('lead through its region: %s', (_name, heatmapData, expected) => {
    expect(idsOf({ region: ALPS }, [ride('a', { heatmapData }), ride('no line')])).toEqual(
      expected,
    );
  });

  it('are none without a condition, and none that was taken out by hand', () => {
    const tours = [ride('a'), ride('b')];
    expect(idsOf({}, tours)).toEqual([]);
    expect(idsOf({ year: 2026, leftOut: ['a'] }, tours)).toEqual(['b']);
  });
});

describe('a collection with a rule', () => {
  const tours = [on('may', '2026-05-01'), on('june', '2026-06-01'), on('july', '2026-07-01')];

  it('takes in what fits and is not in it yet, as long as there is room', () => {
    const rule = { year: 2026 };
    expect(ridesToAdd({ collection: collection({ rule, tourIds: ['june'] }), tours })).toEqual([
      'july',
      'may',
    ]);
    const held = Array.from({ length: MAX_COLLECTION_ITEMS - 1 }, (_, index) => `r${index}`);
    expect(ridesToAdd({ collection: collection({ rule, tourIds: held }), tours })).toEqual([
      'july',
    ]);
    const tooMany = [...held, 'x', 'y'];
    expect(ridesToAdd({ collection: collection({ rule, tourIds: tooMany }), tours })).toEqual([]);
    expect(ridesToAdd({ collection: collection(), tours })).toEqual([]);
  });

  it('gets the rides of a new rule, and keeps those that were put in by hand', () => {
    const change = ruleChange({
      collection: collection({ tourIds: ['by hand', 'may'] }),
      rule: { months: [6] },
      tours,
    });
    expect(change).toEqual({
      ...{ kind: 'setRule', rule: { months: [6] }, tourIds: ['june'], goneIds: [] },
    });
  });

  it('lets go what only came in by the rule before, unless it was written about or chosen', () => {
    const photo = (tourId) => ({ tourId, imageId: `of ${tourId}` });
    const changed = (kept) =>
      ruleChange({
        collection: collection({
          rule: { year: 2026, leftOut: ['x'] },
          tourIds: ['may', 'june', 'by hand'],
          ...kept,
        }),
        rule: { months: [7] },
        tours,
      });
    expect(changed({})).toEqual({
      kind: 'setRule',
      rule: { months: [7], leftOut: ['x'] },
      tourIds: ['july'],
      goneIds: ['june', 'may'],
    });
    expect(
      ruleChange({
        collection: collection({ rule: { year: 2026 }, tourIds: ['may', 'june'] }),
        rule: { months: [5, 7] },
        tours,
      }).goneIds,
    ).toEqual(['june']);
    expect(changed({ texts: [{ tourId: 'may', text: 'Snow' }] }).goneIds).toEqual(['june']);
    expect(changed({ highlights: [photo('june')] }).goneIds).toEqual(['may']);
    expect(changed({ cover: photo('june') }).goneIds).toEqual(['may']);
  });

  it('keeps all of them once its rule ends', () => {
    const held = collection({ rule: { year: 2026, leftOut: ['x'] }, tourIds: ['may'] });
    const operation = ruleChange({ collection: held, rule: {}, tours });
    expect(operation).toEqual({ kind: 'setRule', rule: {}, tourIds: [], goneIds: [] });
    const { document } = applyOperations(held, [operation]);
    expect(document).toMatchObject({ tourIds: ['may'], rule: {} });
  });
});
