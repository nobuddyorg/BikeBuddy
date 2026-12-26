import { describe, it, expect } from 'vitest';

import { kilometresAlong } from '../src/lib/earthDistance.js';
import { splitTrack } from '../src/lib/trackSplit.js';

const KM_PER_DEGREE = 111.195;
const HOUR = 3_600_000;

/** North along a meridian, a kilometre per point. */
const track = ({ km, kmh, name = 'Alps' }) => {
  const steps = Array.from({ length: km + 1 }, (_, step) => step);
  return {
    name,
    points: steps.map((step) => [step / KM_PER_DEGREE, 8]),
    heights: steps,
    times: kmh ? steps.map((step) => (step / kmh) * HOUR) : [],
  };
};
const lengths = (parts) => parts.map(({ points }) => Math.round(kilometresAlong(points).at(-1)));

describe('splitTrack', () => {
  it('leaves a track that is short enough as it is', () => {
    const short = track({ km: 100 });
    expect(splitTrack(short, { atKm: 100.1 })).toEqual([short]);
    expect(
      splitTrack({ ...short, points: [short.points[0], short.points[0]] }, { atKm: 10 }),
    ).toHaveLength(1);
  });

  it('parts it evenly, each part starting where the one before ended', () => {
    const whole = track({ km: 900, kmh: 50 });
    const parts = splitTrack(whole, { atKm: 400 });
    expect(lengths(parts)).toEqual([300, 300, 300]);
    expect(parts.map(({ name }) => name)).toEqual(['Alps 1/3', 'Alps 2/3', 'Alps 3/3']);
    expect(parts[1].points[0]).toEqual(parts[0].points.at(-1));
    expect(parts.flatMap(({ points }, index) => points.slice(index && 1))).toEqual(whole.points);
    expect(parts.flatMap(({ heights }, index) => heights.slice(index && 1))).toEqual(whole.heights);
    expect(parts.flatMap(({ times }, index) => times.slice(index && 1))).toEqual(whole.times);
  });

  it('names the parts of a track without a name by their number', () => {
    const parts = splitTrack(track({ km: 20, name: '' }), { atKm: 15 });
    expect(parts.map(({ name }) => name)).toEqual(['1/2', '2/2']);
  });

  it('parts by hours of riding, without the stops', () => {
    const ridden = track({ km: 200, kmh: 50 });
    expect(lengths(splitTrack(ridden, { atHours: 2.1 }))).toEqual([100, 100]);
    // A long lunch after 100 km makes the day no longer.
    const rested = {
      ...ridden,
      times: ridden.times.map((time, km) => time + (km > 50 ? 5 * HOUR : 0)),
    };
    expect(lengths(splitTrack(rested, { atHours: 4.1 }))).toEqual([200]);
    expect(lengths(splitTrack(rested, { atHours: 2.1 }))).toEqual([100, 100]);
  });

  it('takes a kilometre in an hour for riding, and slower for a stop', () => {
    const crawling = track({ km: 10, kmh: 1.01 });
    expect(splitTrack(crawling, { atHours: 5 })).toHaveLength(2);
    expect(splitTrack(track({ km: 10, kmh: 0.99 }), { atHours: 5 })).toHaveLength(1);
  });

  it('cuts at the very point where half of the ride is done', () => {
    const points = [
      [0, 8],
      [0.1, 8],
      [0, 8],
    ];
    const [, oneWay] = kilometresAlong(points);
    // One kilometre an hour to the last digit.
    const times = [0, oneWay * HOUR, 2 * oneWay * HOUR];
    const parts = splitTrack({ name: '', points, heights: [], times }, { atHours: oneWay * 1.5 });
    expect(parts.map((part) => part.points)).toEqual([points.slice(0, 2), points.slice(1)]);
  });

  it('is not misled by a clock that runs backwards', () => {
    const ridden = track({ km: 200, kmh: 50 });
    const jumped = {
      ...ridden,
      times: ridden.times.map((time, km) => time - (km > 50 ? HOUR : 0)),
    };
    expect(lengths(splitTrack(jumped, { atHours: 2.1 }))).toEqual([100, 100]);
  });

  it('reckons 45 km an hour without times', () => {
    expect(lengths(splitTrack(track({ km: 180 }), { atHours: 2.1 }))).toEqual([90, 90]);
  });

  it('makes no more parts than are needed to refuse them, and none of a single point', () => {
    expect(splitTrack(track({ km: 100 }), { atKm: 1.5 })).toHaveLength(43);
    const sparse = track({ km: 3 });
    expect(splitTrack(sparse, { atKm: 0.1 })).toHaveLength(3);
  });
});
