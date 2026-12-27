import { describe, expect, it } from 'vitest';
import { replayAt, replayTimeline, stopsUntil } from '../src/lib/replayTimeline.js';

/** One degree to the north. */
const LINE = [
  [0, 0],
  [0.5, 0],
  [1, 0],
];
const photosOf = (id, count) =>
  Array.from({ length: count }, (_, index) => ({ tourId: id, imageId: `${id}${index + 1}` }));
const part = (id, { km, pictures = [], lines = [LINE] } = {}) => ({
  id,
  lines,
  pictures,
  figures: km === undefined ? {} : { km },
});
const days = (count, pictures) =>
  Array.from({ length: count }, (_, index) => {
    const id = `day${index + 1}-`;
    return part(id, { km: 100 + index, pictures: photosOf(id, pictures) });
  });

const lengthsOf = ({ spans }) => spans.map(({ fromSecond, toSecond }) => toSecond - fromSecond);
const shownIn = ({ spans }) =>
  spans.map(({ stops }) => stops.map(({ photo: { imageId } }) => imageId));

describe('when each part of a replay is ridden', () => {
  it('goes by the root of its kilometres', () => {
    const timeline = replayTimeline([part('a', { km: 100 }), part('b', { km: 400 })]);
    expect(timeline.seconds).toBe(45);
    expect(timeline.spans).toEqual([
      expect.objectContaining({ partId: 'a', fromSecond: 0, toSecond: expect.closeTo(15) }),
      expect.objectContaining({
        partId: 'b',
        fromSecond: expect.closeTo(15),
        toSecond: expect.closeTo(45),
      }),
    ]);
  });

  it('measures the line where nobody knows the kilometres', () => {
    const [first, second] = lengthsOf(replayTimeline([part('a'), part('b', { km: 4 * 111.195 })]));
    expect(second / first).toBeCloseTo(2);
  });

  it('gives a ride round one yard, or without a track, the time of a kilometre', () => {
    const timeline = replayTimeline([
      part('a', { km: 0.01 }),
      part('b', { lines: [] }),
      part('c', { km: 1 }),
    ]);
    expect(lengthsOf(timeline)).toEqual([15, 15, 15].map((length) => expect.closeTo(length)));
  });

  it('is no time at all without one', () => {
    expect(replayTimeline([])).toEqual({ seconds: 0, spans: [] });
  });

  it.each([1, 6, 28, 200])('is over after 45 seconds, with %i days', (count) => {
    const { seconds, spans } = replayTimeline(days(count, 4));
    expect(seconds).toBe(45);
    expect(spans).toHaveLength(count);
    expect(spans[count - 1].toSecond).toBeCloseTo(45);
  });
});

describe('the pictures of a replay', () => {
  it('come where they were taken, in the order of the way, and hold the ride for 1.5 seconds', () => {
    const late = { imageId: 'late', lat: 1, lon: 0.1 };
    const middle = { imageId: 'middle', lat: 0.5, lon: 0.1 };
    const { spans } = replayTimeline([part('a', { km: 9, pictures: [late, middle] })]);
    // 42 of the 45 seconds are left to ride.
    expect(spans[0].stops).toEqual([
      { photo: middle, share: expect.closeTo(0.5), fromSecond: expect.closeTo(21) },
      { photo: late, share: expect.closeTo(1), fromSecond: expect.closeTo(43.5) },
    ]);
    expect(spans[0].toSecond).toBeCloseTo(45);
  });

  it('come at even distances where nobody knows the place, or there is no line', () => {
    const { spans } = replayTimeline([
      part('a', { km: 9, pictures: photosOf('a', 3) }),
      part('b', { km: 9, lines: [], pictures: [{ imageId: 'b1', lat: 1, lon: 0 }] }),
      part('c', {
        km: 9,
        pictures: [
          { imageId: 'c1', lat: 1 },
          { imageId: 'c2', lon: 0 },
        ],
      }),
    ]);
    const shares = spans.map(({ stops }) => stops.map(({ share }) => share));
    expect(shares).toEqual([[0.25, 0.5, 0.75], [0.5], [1 / 3, 2 / 3]]);
  });

  it('make a day longer by the time they take', () => {
    const [plain, pictured] = lengthsOf(
      replayTimeline([part('a', { km: 50 }), part('b', { km: 50, pictures: photosOf('b', 2) })]),
    );
    expect(plain).toBeCloseTo(21);
    expect(pictured).toBeCloseTo(24);
  });

  it('are all there as long as there is time to ride', () => {
    const shown = shownIn(replayTimeline(days(6, 3)));
    expect(shown.flat()).toHaveLength(18);
    expect(shown[5]).toEqual(['day6-1', 'day6-2', 'day6-3']);
  });

  it('are the first ones of each day where there are too many', () => {
    const shown = shownIn(replayTimeline(days(9, 4)));
    expect(shown.map((ids) => ids.length)).toEqual(Array(9).fill(2));
    expect(shown[8]).toEqual(['day9-1', 'day9-2']);
  });

  it('are spread over the days where not even each has room for one', () => {
    const shown = shownIn(replayTimeline(days(36, 1)));
    expect(shown.flatMap((ids, index) => (ids.length > 0 ? index : []))).toEqual(
      Array.from({ length: 18 }, (_, index) => 2 * index),
    );
  });

  it('are taken from the days that have more, too', () => {
    const shown = shownIn(
      replayTimeline([
        part('a', { km: 9, pictures: photosOf('a', 1) }),
        part('b', { km: 9, pictures: photosOf('b', 4) }),
      ]),
    );
    expect(shown).toEqual([['a1'], ['b1', 'b2', 'b3', 'b4']]);
  });
});

describe('where the replay is', () => {
  const [photo] = photosOf('b', 1);
  // The first for 21.75 seconds; the second stands still at 32.625, halfway.
  const timeline = replayTimeline([part('a', { km: 9 }), part('b', { km: 9, pictures: [photo] })]);

  it('is as far on the way as the time says', () => {
    expect(replayAt(timeline, 0)).toEqual({ index: 0, share: 0 });
    expect(replayAt(timeline, 10.875)).toEqual({ index: 0, share: expect.closeTo(0.5) });
    expect(replayAt(timeline, 21.75)).toEqual({ index: 1, share: expect.closeTo(0) });
  });

  it('stands still for a picture and then goes on', () => {
    expect(replayAt(timeline, 32.6)).toEqual({ index: 1, share: expect.closeTo(0.499, 3) });
    const held = { index: 1, share: 0.5, held: photo };
    expect(replayAt(timeline, 32.625)).toEqual(held);
    expect(replayAt(timeline, 34.1)).toEqual(held);
    expect(replayAt(timeline, 34.125)).toEqual({ index: 1, share: expect.closeTo(0.5) });
  });

  it('is at the end of the last one when it is over', () => {
    const end = replayAt(timeline, 45);
    expect(end).toEqual({ index: 1, share: expect.closeTo(1) });
    expect(end.share).toBeLessThanOrEqual(1);
    expect(replayAt(timeline, 60).share).toBe(1);
  });

  it('knows the pictures it has stood still for', () => {
    const [stop] = timeline.spans[1].stops;
    expect(stopsUntil(timeline, 32.6)).toEqual([]);
    expect(stopsUntil(timeline, stop.fromSecond)).toEqual([stop]);
    expect(stopsUntil(timeline, 45)).toEqual([stop]);
  });
});
