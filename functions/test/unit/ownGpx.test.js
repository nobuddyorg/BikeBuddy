'use strict';

// What the app writes as a GPX file has to be a ride for the upload.

const { parseGpx } = require('../../src/lib/parseGpx');

const lib = (name) => import(`../../../frontend/src/lib/${name}.js`);
const HOME = { name: 'Trier', lat: 49.757, lon: 6.641 };
const DAY = {
  id: 'day',
  title: 'Moselle & back',
  stops: [{ id: 'stop', name: 'Metz', lat: 49.12, lon: 6.177 }],
  end: { kind: 'start' },
};

test('a day of a trip is read with its name, its date and its heights', async () => {
  const { tripToGpx } = await lib('tripGpx');
  const { gpx } = tripToGpx(
    { name: 'Trip', start: HOME, days: [DAY], stays: [] },
    {
      dayIds: ['day'],
      routes: new Map([
        [
          'day',
          {
            points: [
              [49.757, 6.641],
              [49.12, 6.177],
              [49.757, 6.641],
            ],
            profile: [
              [0, 130],
              [80, 330],
              [160, 130],
            ],
          },
        ],
      ]),
      numbers: new Map([['day', 1]]),
      dates: new Map([['day', '2027-06-04']]),
      dayLabel: (number) => `Day ${number}`,
    },
  );
  expect(parseGpx(gpx)).toMatchObject({
    name: 'Day 1: Moselle & back',
    date: '2027-06-04T12:00:00.000Z',
    distanceKm: expect.closeTo(157, -1),
    minElevation: 130,
    maxElevation: 330,
    durationSeconds: null,
  });
});
