'use strict';

const { lineDay } = require('./lineDay');
const { latitudeAt } = require('../../test/fixtures/stretches');

const LINE = [
  [0, 0],
  [latitudeAt(30), 0],
  [latitudeAt(45), 0],
];

describe('lineDay', () => {
  it('measures the line, at 45 km an hour, and says that it is one', () => {
    expect(lineDay({ points: LINE, heights: [100, 400, 250] })).toStrictEqual({
      distanceKm: 45,
      durationSeconds: 3600,
      isLine: true,
      climbMetres: 300,
      highestMetres: 400,
      curviness: 0,
      checkpoints: [
        { pointIndex: 0, km: 0, seconds: 0 },
        { pointIndex: 2, km: 45, seconds: 3600 },
      ],
      profile: [
        [0, 100],
        [30, 400],
        [45, 250],
      ],
      outline: [
        [0, 0],
        [0.26949, 0],
        [0.40424, 0],
      ],
      points: [
        [0, 0],
        [0.26949, 0],
        [0.40424, 0],
      ],
    });
  });

  it('knows nothing of the climb without heights', () => {
    const day = lineDay({ points: LINE, heights: [] });

    expect(day.profile).toEqual([]);
    expect(day).not.toHaveProperty('climbMetres');
    expect(day).not.toHaveProperty('highestMetres');
  });
});
