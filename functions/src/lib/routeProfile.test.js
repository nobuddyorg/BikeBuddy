'use strict';

const fc = require('fast-check');
const { MAX_PROFILE_POINTS, heightFigures } = require('./routeProfile');

const heightsOf = (elevations) =>
  elevations.map((elevation, index) => ({ km: index / 10, elevation }));

describe('heightFigures', () => {
  it('knows only an empty profile without heights', () => {
    expect(heightFigures([])).toStrictEqual({ profile: [] });
  });

  it('adds up what goes up, without the noise of a flat road', () => {
    const heights = heightsOf([-10, -8, -10, 40, 20, 60, 61]);

    expect(heightFigures(heights)).toEqual({
      climbMetres: 90,
      highestMetres: 61,
      profile: heights,
    });
  });

  it('keeps 200 heights as they are', () => {
    const heights = heightsOf(Array.from({ length: MAX_PROFILE_POINTS }, (_, index) => index % 7));

    expect(heightFigures(heights).profile).toBe(heights);
  });

  it('thins more to the ends and the lowest and highest of each part, in riding order', () => {
    // 99 parts of two: every height between the ends stays but where a part is level.
    const elevations = Array.from({ length: 200 }, (_, index) => 100 + index);
    elevations.splice(1, 0, 101);
    const heights = heightsOf(elevations);

    const { profile } = heightFigures(heights);

    expect(profile[0]).toBe(heights[0]);
    expect(profile.at(-1)).toBe(heights.at(-1));
    // 199 between the ends in parts of three, the first of which starts with a level piece.
    expect(profile.slice(1, 5)).toEqual([heights[1], heights[3], heights[4], heights[6]]);
    expect(profile).toHaveLength(2 + 66 * 2 + 1);
  });

  it('finds the first of the lowest and of the highest wherever in its part it is', () => {
    const parts = [
      [50, 10, 40],
      [90, 20, 90],
      [30, 80, 70],
    ];
    const elevations = [0, ...parts.flat(), ...Array.from({ length: 190 }, () => 0), 0];

    const { profile } = heightFigures(heightsOf(elevations));

    expect(profile.slice(1, 7).map(({ elevation }) => elevation)).toEqual([50, 10, 90, 20, 30, 80]);
  });

  it('never gives more than 200, ascending, with the lowest and the highest place', () => {
    const elevation = fc.integer({ min: -400, max: 5000 });
    fc.assert(
      fc.property(fc.array(elevation, { minLength: 1, maxLength: 1200 }), (elevations) => {
        const heights = heightsOf(elevations);
        const { profile, highestMetres } = heightFigures(heights);
        const kept = profile.map((height) => height.elevation);

        expect(profile.length).toBeLessThanOrEqual(MAX_PROFILE_POINTS);
        expect(Math.max(...kept)).toBe(Math.max(...elevations));
        expect(Math.min(...kept)).toBe(Math.min(...elevations));
        expect(highestMetres).toBe(Math.max(...elevations));
        expect(profile.map(({ km }) => km)).toEqual(
          profile.map(({ km }) => km).toSorted((left, right) => left - right),
        );
      }),
    );
  });
});
