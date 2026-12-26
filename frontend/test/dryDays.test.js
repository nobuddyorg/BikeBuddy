// Another start date, and another order of the days at one place.
import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { dryOrder } from '../src/lib/dryOrder.js';
import { dryStart } from '../src/lib/dryStart.js';

const NONE = { none: true };
const DRY = { isDry: true, isDangerous: false, isKnown: true };
const WET = { ...DRY, isDry: false };
const STORM = { ...DRY, isDangerous: true };
const UNKNOWN = { ...WET, isKnown: false };

/** The weather by day from today, 'd' dry, 'w' wet, 's' stormy, '?' unknown; `rests` are days without a ride. */
const LOOKS = { d: DRY, w: WET, s: STORM, '?': UNKNOWN };
const start = (days, { startsIn, dayCount, rests = [], ...changes }) =>
  dryStart({
    startsIn,
    dayCount,
    lookOf: (index, day) => (rests.includes(index) ? undefined : LOOKS[days[day]]),
    ...changes,
  });

describe('the driest start', () => {
  it('is the one with most dry days', () => {
    expect(start('wwwddddd', { startsIn: 1, dayCount: 3 })).toEqual({ shift: 2, count: 2 });
    expect(start('wdddwwww', { startsIn: 3, dayCount: 3 })).toEqual({ shift: -2, count: 2 });
  });

  it('is the nearest of equals, and of two as near the later', () => {
    expect(start('wdwwwddd', { startsIn: 3, dayCount: 1 })).toEqual({ shift: 2, count: 1 });
    expect(start('wwwwdwww', { startsIn: 2, dayCount: 1 })).toEqual({ shift: 2, count: 1 });
    expect(start('wdwdwwww', { startsIn: 2, dayCount: 1 })).toEqual({ shift: 1, count: 1 });
  });

  it('is none where nothing is gained', () => {
    expect(start('wwdddwww', { startsIn: 2, dayCount: 3 })).toEqual(NONE);
    expect(start('wwwwwwww', { startsIn: 2, dayCount: 3 })).toEqual(NONE);
    expect(start('wdwdwdwd', { startsIn: 1, dayCount: 2 })).toEqual(NONE);
  });

  it('lies within the days whose hours are known, all of the trip', () => {
    expect(start('wwwwwwwd', { startsIn: 6, dayCount: 1 })).toEqual({ shift: 1, count: 1 });
    expect(start('wwwwwwwwd', { startsIn: 7, dayCount: 1 })).toEqual(NONE);
    // The planned dates reach further than anybody can compare.
    expect(start('wddwwwwww', { startsIn: 7, dayCount: 2 })).toEqual(NONE);
    expect(start('wwwwwdddd', { startsIn: 4, dayCount: 3 })).toEqual({ shift: 1, count: 1 });
  });

  it('is never today or before, but a trip that starts today may wait', () => {
    expect(start('dwwwwwww', { startsIn: 1, dayCount: 1 })).toEqual(NONE);
    expect(start('wdwwwwww', { startsIn: 0, dayCount: 1 })).toEqual({ shift: 1, count: 1 });
    expect(start('wdwwwwww', { startsIn: -1, dayCount: 1 })).toEqual(NONE);
  });

  it('is at most three days sooner and seven later', () => {
    expect(start('wdwwwwww', { startsIn: 4, dayCount: 1 })).toEqual({ shift: -3, count: 1 });
    expect(start('wdwwwwww', { startsIn: 5, dayCount: 1 })).toEqual(NONE);
    expect(start('wwwwwwwd', { startsIn: 0, dayCount: 1 })).toEqual({ shift: 7, count: 1 });
    expect(start('wwdwwwww', { startsIn: 1, dayCount: 1, shifts: [2, 3] })).toEqual(NONE);
  });

  it('does not count a day of rest', () => {
    expect(start('wdwddddd', { startsIn: 1, dayCount: 3, rests: [1] })).toEqual(NONE);
    expect(start('wwddwwww', { startsIn: 1, dayCount: 3, rests: [1, 2] })).toEqual({
      ...{ shift: 1, count: 1 },
    });
  });

  it('does not lead into more storm', () => {
    expect(start('wwswwwww', { startsIn: 1, dayCount: 1 })).toEqual(NONE);
    expect(start('wwsdwwww', { startsIn: 1, dayCount: 1 })).toEqual({ shift: 2, count: 1 });
    // One stormy day either way.
    expect(start('wswsdwww', { startsIn: 1, dayCount: 2 })).toEqual({ shift: 2, count: 1 });
  });

  it('is not known where the plan is not, and never one that is not known', () => {
    expect(start('w?dddddd', { startsIn: 1, dayCount: 1 })).toEqual(NONE);
    expect(start('ww?wwwww', { startsIn: 1, dayCount: 1 })).toEqual(NONE);
  });

  it('is the best there is, whatever the weather', () => {
    const weather = fc.array(fc.constantFrom('d', 'w', '?'), { minLength: 8, maxLength: 8 });
    fc.assert(
      fc.property(
        weather,
        fc.integer({ min: 0, max: 7 }),
        fc.integer({ min: 1, max: 8 }),
        (days, startsIn, dayCount) => {
          fc.pre(startsIn + dayCount <= 8);
          const dryFrom = (first) =>
            days.slice(first, first + dayCount).filter((day) => day === 'd').length;
          const planned = days.slice(startsIn, startsIn + dayCount);
          const found = start(days, { startsIn, dayCount });
          const counts = Array.from({ length: 8 - dayCount }, (_, index) => index + 1)
            .filter((first) => first >= startsIn - 3)
            .map(dryFrom);
          const most = planned.includes('?') ? 0 : Math.max(0, ...counts) - dryFrom(startsIn);

          if (most <= 0) expect(found).toEqual(NONE);
          else {
            expect(found.count).toBe(most);
            expect(dryFrom(startsIn + found.shift) - dryFrom(startsIn)).toBe(most);
          }
        },
      ),
    );
  });
});

/** `plan` as 'L' for a loop and 'r' for a rest; `dry` says for each day which loops look dry on it. */
const order = (plan, dry) =>
  dryOrder({
    isLoop: [...plan].map((kind) => kind === 'L'),
    looksDry: (item, slot) => (typeof dry === 'string' ? dry[slot] === 'd' : dry[item][slot]),
  });

describe('the driest order of the days at one place', () => {
  it('rests on the wet day', () => {
    expect(order('Lr', 'wd')).toEqual({ order: [1, 0], count: 1 });
    expect(order('rL', 'dw')).toEqual({ order: [1, 0], count: 1 });
    expect(order('LrL', 'wdd')).toEqual({ order: [1, 0, 2], count: 1 });
  });

  it('stays where nothing is gained', () => {
    expect(order('Lr', 'dw')).toEqual(NONE);
    expect(order('Lr', 'dd')).toEqual(NONE);
    expect(order('Lr', 'ww')).toEqual(NONE);
    expect(order('LL', 'wd')).toEqual(NONE);
    expect(order('rr', 'wd')).toEqual(NONE);
    expect(order('', '')).toEqual(NONE);
  });

  it('moves no day that need not move', () => {
    expect(order('LLrr', 'dwwd')).toEqual({ order: [0, 3, 2, 1], count: 1 });
    expect(order('LrrL', 'wdwd')).toEqual({ order: [1, 0, 2, 3], count: 1 });
  });

  it('changes two loops that are each dry on the day of the other', () => {
    const dry = [
      [false, true],
      [true, false],
    ];
    expect(order('LL', dry)).toEqual({ order: [1, 0], count: 2 });
  });

  it('moves a dry loop on where that makes room for a wet one', () => {
    const dry = [
      [false, true, false],
      [false, true, true],
      [false, false, false],
    ];
    expect(order('LLr', dry)).toEqual({ order: [2, 0, 1], count: 1 });
  });

  it('takes no dry day away from a loop for nothing', () => {
    const [onFirst, onLast] = [
      [true, false, false, false],
      [false, false, false, true],
    ];
    expect(order('LLLr', [onFirst, onFirst, onLast, []])).toEqual({
      ...{ order: [0, 1, 3, 2], count: 1 },
    });
  });

  const permutations = (items) =>
    items.length === 0
      ? [[]]
      : items.flatMap((item, index) =>
          permutations(items.toSpliced(index, 1)).map((others) => [item, ...others]),
        );

  it('is as good as the best of all orders', () => {
    const days = fc.integer({ min: 1, max: 5 }).chain((count) => {
      const flags = fc.array(fc.boolean(), { minLength: count, maxLength: count });
      return fc.tuple(flags, fc.array(flags, { minLength: count, maxLength: count }));
    });
    fc.assert(
      fc.property(days, ([isLoop, dry]) => {
        const all = [...isLoop.keys()];
        const looksDry = (item, slot) => dry[item][slot];
        const dryLoops = (items) =>
          items.filter((item, slot) => isLoop[item] && looksDry(item, slot)).length;
        const most = Math.max(...permutations(all).map(dryLoops));
        const found = dryOrder({ isLoop, looksDry });

        if (most === dryLoops(all)) expect(found).toEqual(NONE);
        else {
          expect([...found.order].sort()).toEqual(all);
          expect(dryLoops(found.order)).toBe(most);
          expect(found.count).toBe(most - dryLoops(all));
        }
      }),
    );
  });
});
