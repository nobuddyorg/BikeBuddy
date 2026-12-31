import { describe, it, expect } from 'vitest';
import { homesFor, linesBehind, linesWithoutHome, wholeLines } from '../src/lib/shareLines.js';

const CIRCLE = { radiusKm: 5, shift: 0.3 };
const HOME = [48, 8];
// Along the 48th parallel a tenth of a degree is 7.4 kilometres.
const eastwards = (from, to) =>
  Array.from({ length: Math.round((to - from) * 100) + 1 }, (_, index) => [48, from + index / 100]);
const ride = (id, ...parts) => ({ id, colour: '#1d4ed8', parts });
const FROM_HOME = ride('home', eastwards(8, 9));

const kmFromHome = ([lat, lon]) =>
  Math.hypot(lat - HOME[0], (lon - HOME[1]) * Math.cos((48 * Math.PI) / 180)) * 111.195;
const nearest = ({ lines }) =>
  Math.min(...lines.flatMap(({ parts }) => parts.flat()).map(kmFromHome));

describe('wholeLines', () => {
  it('are the lines as they are', () => {
    expect(wholeLines([FROM_HOME])).toEqual({
      lines: [FROM_HOME],
      mostlyHiddenIds: [],
      problem: '',
    });
  });

  it('fail if no point is known of any, and only then', () => {
    expect(wholeLines([ride('a', []), ride('b')]).problem).toBe('share.failed');
    expect(wholeLines([ride('a', []), FROM_HOME]).problem).toBe('');
  });
});

describe('linesWithoutHome', () => {
  it('hides the start and the end of the ride', () => {
    const answer = linesWithoutHome({ lines: [FROM_HOME], allLines: [FROM_HOME] }, CIRCLE);
    expect(answer).toMatchObject({ mostlyHiddenIds: [], problem: '' });
    expect(answer.lines[0]).toMatchObject({ id: 'home', colour: '#1d4ed8' });
    // The centre is moved by up to two fifths.
    expect(nearest(answer)).toBeGreaterThan(3);
    expect(nearest(answer)).toBeLessThan(7.5);
  });

  it('hides the home of another tour, which is not on the picture', () => {
    const passing = ride('passing', eastwards(7, 9));
    expect(nearest(linesWithoutHome({ lines: [passing], allLines: [passing] }, CIRCLE))).toBe(0);
    const answer = linesWithoutHome({ lines: [passing], allLines: [passing, FROM_HOME] }, CIRCLE);
    expect(nearest(answer)).toBeGreaterThan(3);
    expect(answer.lines[0].parts).toHaveLength(2);
  });

  it('hides the home of a shown tour the list has lost meanwhile', () => {
    const other = ride('other', eastwards(18, 19));
    const answer = linesWithoutHome({ lines: [FROM_HOME], allLines: [other] }, CIRCLE);
    expect(nearest(answer)).toBeGreaterThan(3);
  });

  it('hides the start of a planned trip, but not the hotels its days lead to', () => {
    const days = [ride('d1', eastwards(8, 9)), ride('d2', eastwards(9, 10))];
    const answer = linesWithoutHome({ lines: days, allLines: [], start: HOME }, CIRCLE);
    expect(nearest(answer)).toBeGreaterThan(3);
    expect(answer.lines[1].parts).toEqual([eastwards(9, 10)]);
    expect(answer.lines[0].parts.flat().at(-1)).toEqual([48, 9]);
  });

  it('hides the homes of all tours on the picture of a trip too', () => {
    const passing = ride('d1', eastwards(7, 9));
    const trip = { lines: [passing], start: [48, 7] };
    const answer = linesWithoutHome({ ...trip, allLines: [FROM_HOME] }, CIRCLE);
    expect(nearest(answer)).toBeGreaterThan(3);
  });

  it.each([
    ['of another tour', { lines: [FROM_HOME], allLines: [FROM_HOME, ride('a', [])] }],
    ['of a tour without parts', { lines: [FROM_HOME], allLines: [ride('a')] }],
    ['of a shown tour', { lines: [ride('a', []), FROM_HOME], allLines: [FROM_HOME] }],
  ])('shows nothing while the points %s are unknown', (_case, rides) => {
    expect(linesWithoutHome(rides, CIRCLE)).toEqual({
      lines: [],
      mostlyHiddenIds: [],
      problem: 'share.homeUnknown',
    });
  });

  it('names what is mostly hidden, and says when nothing is left', () => {
    const short = ride('short', eastwards(8, 8.02));
    const both = [FROM_HOME, short];
    const some = linesWithoutHome({ lines: both, allLines: both }, CIRCLE);
    expect(some).toMatchObject({ mostlyHiddenIds: ['short'], problem: '' });

    const none = linesWithoutHome({ lines: [short], allLines: both }, CIRCLE);
    expect(none.problem).toBe('share.nothingLeft');
  });
});

describe('homesFor', () => {
  it('takes them from all the tours and, for a planned trip, from its start', () => {
    const other = ride('other', eastwards(18, 19));
    expect(homesFor({ lines: [FROM_HOME], allLines: [other] })).toEqual([
      { lat: 48, lon: 18 },
      { lat: 48, lon: 19 },
      { lat: 48, lon: 8 },
      { lat: 48, lon: 9 },
    ]);
    expect(homesFor({ lines: [], allLines: [], start: [47, 7] })).toEqual([
      { lat: 47, lon: 7 },
      { lat: 47, lon: 7 },
    ]);
  });
});

describe('linesBehind', () => {
  const long = (lat, points) =>
    Array.from({ length: points }, (_, index) => [lat, 8 + index / 1000]);

  it('leaves out what the picture shows and what is no road', () => {
    const behind = linesBehind({
      lines: [ride('shown', eastwards(8, 9))],
      allLines: [ride('shown', eastwards(8, 9)), ride('other', eastwards(9, 10)), ride('few', [])],
    });
    expect(behind).toHaveLength(1);
    expect(behind[0]).toMatchObject({ id: 'behind', parts: [eastwards(9, 10)] });
  });

  it('keeps every point while they all fit', () => {
    const behind = linesBehind({
      lines: [],
      allLines: [ride('a', long(48, 10_000)), ride('b', long(49, 10_000))],
    });
    expect(behind.map(({ parts: [part] }) => part.length)).toEqual([10_000, 10_000]);
  });

  it(
    'thins them out together beyond the budget of the pale layer',
    () => {
      const behind = linesBehind({
        lines: [],
        allLines: [1, 2, 3].map((lat) => ride(`r${lat}`, long(40 + lat, 10_000))),
      });
      // 30 000 points into 20 000: each keeps its two ends, the rest goes by its length.
      expect(behind.map(({ parts: [part] }) => part.length)).toEqual([6666, 6666, 6666]);
    },
    // The 30 000 points take the test past the default five seconds on a slow runner.
    20_000,
  );
});
