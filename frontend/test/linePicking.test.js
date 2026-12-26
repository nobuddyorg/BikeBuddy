import { describe, it, expect } from 'vitest';
import {
  boxAround,
  chooserCorner,
  chooserEntries,
  isNearBox,
  linesNear,
  sectionsOf,
} from '../src/lib/linePicking.js';

const line = (id, ...parts) => ({
  id,
  sections: parts.flatMap((part) => sectionsOf(part.map(([x, y]) => ({ x, y })))),
});
const levelLine = (id, y) =>
  line(id, [
    [0, y],
    [100, y],
  ]);
const idsNear = (lines, { x = 50, y = 0, reachPx = 8 } = {}) =>
  linesNear({ lines, point: { x, y }, reachPx }).map(({ id }) => id);

describe('boxAround', () => {
  it('holds every point', () => {
    const points = [
      { x: 3, y: -2 },
      { x: -7, y: 4 },
      { x: 1, y: 9 },
    ];
    expect(boxAround(points)).toEqual({ minX: -7, minY: -2, maxX: 3, maxY: 9 });
  });

  it('is near nothing without points', () => {
    expect(isNearBox({ box: boxAround([]), point: { x: 0, y: 0 }, reach: 1000 })).toBe(false);
  });
});

describe('isNearBox', () => {
  const box = { minX: 10, minY: 20, maxX: 30, maxY: 40 };
  const isNear = (x, y) => isNearBox({ box, point: { x, y }, reach: 5 });

  it('counts the reach on every side', () => {
    expect([isNear(20, 30), isNear(5, 15), isNear(35, 45)]).toEqual([true, true, true]);
    expect([isNear(4.9, 30), isNear(35.1, 30)]).toEqual([false, false]);
    expect([isNear(20, 14.9), isNear(20, 45.1)]).toEqual([false, false]);
  });
});

describe('linesNear', () => {
  it('is the one line in reach', () => {
    expect(
      linesNear({
        lines: [levelLine('far', 30), levelLine('near', 3)],
        point: { x: 50, y: 0 },
        reachPx: 8,
      }),
    ).toEqual([{ id: 'near', distancePx: 3 }]);
  });

  it('is nothing off every line, and still a line at the very end of the reach', () => {
    expect(idsNear([levelLine('a', 8)])).toEqual(['a']);
    expect(idsNear([levelLine('a', 8.1)])).toEqual([]);
    expect(idsNear([])).toEqual([]);
  });

  it('is every line that lies over the nearest or beside it, nearest first', () => {
    expect(idsNear([levelLine('second', 5), levelLine('first', -2)])).toEqual(['first', 'second']);
    expect(idsNear([levelLine('a', 1), levelLine('b', 5), levelLine('c', 5.1)])).toEqual([
      'a',
      'b',
    ]);
  });

  it('keeps the order of the lines where they are one road, there and back', () => {
    const road = [
      { x: 0, y: 0 },
      { x: 7, y: 3 },
      { x: 19, y: 4 },
    ];
    const lines = [
      { id: 'there', sections: sectionsOf(road) },
      { id: 'back', sections: sectionsOf(road.toReversed()) },
    ];
    const hits = linesNear({ lines, point: { x: 2, y: 1 }, reachPx: 8 });
    expect(hits[1].distancePx).toBeLessThan(hits[0].distancePx);
    expect(hits.map(({ id }) => id)).toEqual(['there', 'back']);
  });

  it('is the nearest alone when the others are clearly farther', () => {
    expect(idsNear([levelLine('far', 7), levelLine('near', 1)])).toEqual(['near']);
  });

  // On the map the lines count in units of the whole world, and a zoom only changes the scale.
  it('measures in pixels whatever the lines count in', () => {
    const near = (reachPx) =>
      linesNear({
        lines: [levelLine('first', 0.5), levelLine('second', 0.9), levelLine('third', 1.1)],
        point: { x: 50, y: 0 },
        reachPx,
        pxPerUnit: 8,
      });
    expect(near(4)).toEqual([{ id: 'first', distancePx: 4 }]);
    expect(near(3.9)).toEqual([]);
    expect(near(20).map(({ id }) => id)).toEqual(['first', 'second']);
    const farOut = { lines: [levelLine('a', 10)], point: { x: 50, y: 0 }, pxPerUnit: 0.5 };
    expect(linesNear({ ...farOut, reachPx: 6 })).toEqual([{ id: 'a', distancePx: 5 }]);
  });

  it('leaves a break between two parts empty', () => {
    const broken = line(
      'a',
      [
        [0, 0],
        [20, 0],
      ],
      [
        [80, 0],
        [100, 0],
      ],
    );
    expect(idsNear([broken])).toEqual([]);
    expect(idsNear([broken], { x: 90 })).toEqual(['a']);
  });

  it('measures to the nearest section, not only to the last or to a corner', () => {
    const bent = line('a', [
      [0, 0],
      [100, 0],
      [100, 100],
      [0, 100],
    ]);
    expect(linesNear({ lines: [bent], point: { x: 50, y: 2 }, reachPx: 8 })).toEqual([
      { id: 'a', distancePx: 2 },
    ]);
    // Inside the box, but far from the line.
    expect(idsNear([bent], { x: 50, y: 50 })).toEqual([]);
  });

  it('finds no line in a single point, as none is drawn', () => {
    expect(idsNear([line('a', [[50, 0]])])).toEqual([]);
  });

  it('finds every section of a long line, also where two pieces of it meet', () => {
    const long = line(
      'a',
      Array.from({ length: 121 }, (_, index) => [index * 100, 0]),
    );
    for (let section = 0; section < 120; section += 1) {
      expect(idsNear([long], { x: section * 100 + 50 })).toEqual(['a']);
    }
    expect(long.sections.map(({ points }) => points.length)).toEqual([51, 51, 21]);
  });

  it('makes no section of the last point alone', () => {
    const { sections } = line(
      'a',
      Array.from({ length: 101 }, (_, index) => [index, 0]),
    );
    expect(sections.map(({ points }) => points.length)).toEqual([51, 51]);
  });

  it('looks only at sections whose box is near', () => {
    const { id, sections } = levelLine('a', 0);
    const elsewhere = { minX: 500, minY: 0, maxX: 600, maxY: 0 };
    expect(idsNear([{ id, sections: [{ ...sections[0], box: elsewhere }] }])).toEqual([]);
  });

  // The slowest case: every one of the 200 lines passes near the tap.
  it('answers a tap on 100,000 points within a blink', () => {
    const windingLine = (_, index) =>
      line(
        `line-${index}`,
        Array.from({ length: 500 }, (__, step) => [step * 2, 400 * Math.sin(step / 40 + index)]),
      );
    const lines = Array.from({ length: 200 }, windingLine);
    const tapMs = () => {
      const start = performance.now();
      linesNear({ lines, point: { x: 500, y: 0 }, reachPx: 22 });
      return performance.now() - start;
    };
    // The best of a few: what the machine does meanwhile is not the code's.
    const best = Math.min(...Array.from({ length: 5 }, tapMs));
    expect(best).toBeLessThan(50);
  });

  it('has no trouble with a line of more points than a call takes arguments', () => {
    const long = line(
      'a',
      Array.from({ length: 200_000 }, (_, index) => [index, 0]),
    );
    expect(idsNear([long], { x: 150_000 })).toEqual(['a']);
  });
});

describe('chooserEntries', () => {
  const hits = Array.from({ length: 8 }, (_, index) => ({ id: `${index}`, distancePx: index }));

  it('shows six, and counts the rest', () => {
    expect(chooserEntries({ hits })).toEqual({ shown: hits.slice(0, 6), moreCount: 2 });
  });

  it('shows all when they fit', () => {
    expect(chooserEntries({ hits: hits.slice(0, 6) })).toEqual({
      shown: hits.slice(0, 6),
      moreCount: 0,
    });
    expect(chooserEntries({ hits: hits.slice(0, 2), most: 3 })).toEqual({
      shown: hits.slice(0, 2),
      moreCount: 0,
    });
  });
});

describe('chooserCorner', () => {
  const size = { width: 200, height: 100 };
  const frame = { width: 400, height: 300 };
  const cornerAt = (x, y) => chooserCorner({ at: { x, y }, size, frame });

  it('is below the finger, centred on it', () => {
    expect(cornerAt(200, 50)).toEqual({ x: 100, y: 64 });
    expect(cornerAt(200, 178)).toEqual({ x: 100, y: 192 });
  });

  it('is above the finger where there is no room below', () => {
    expect(cornerAt(200, 179)).toEqual({ x: 100, y: 65 });
  });

  it('keeps clear of every edge', () => {
    expect(cornerAt(0, 50).x).toBe(8);
    expect(cornerAt(400, 50).x).toBe(192);
  });

  it('lies over the finger where neither side has room', () => {
    const low = (height, y) =>
      chooserCorner({ at: { x: 200, y }, size, frame: { width: 400, height } }).y;
    expect(low(200, 100)).toBe(92);
    // One pixel more above the finger, and it fits there.
    expect([low(200, 121), low(200, 122)]).toEqual([92, 8]);
  });

  it('starts at the edge where it is larger than the map', () => {
    expect(
      chooserCorner({ at: { x: 50, y: 40 }, size, frame: { width: 150, height: 80 } }),
    ).toEqual({ x: 8, y: 8 });
  });
});
