// Rides of three years with what the app finds in them by itself: a trip nobody made a collection of, a ride
// a year ago today, and years to look back on.
import { mockTour, type MockTour } from './api-responses';
import { mockCollection } from './collection-api';

type LatLon = [number, number];

/** Four days after the last ride. */
export const TODAY = '2026-08-20T10:00:00+02:00';

const HOME: LatLon = [50.1, 8.7];
const GERARDMER: LatLon = [48.07, 6.88];
const COLMAR: LatLon = [48.08, 7.36];

/** From place to place with a bend, so that no line is hidden under another. */
function wayBetween([fromLat, fromLon]: LatLon, [toLat, toLon]: LatLon): LatLon[] {
  return Array.from({ length: 41 }, (_, index): LatLon => {
    const share = index / 40;
    const bend = Math.sin(share * Math.PI) * 0.25;
    return [
      fromLat + share * (toLat - fromLat) + bend / 2,
      fromLon + share * (toLon - fromLon) + bend,
    ];
  });
}

const roundFrom = ([lat, lon]: LatLon, size: number): LatLon[] =>
  Array.from({ length: 41 }, (_, index): LatLon => {
    const angle = (index / 40) * 2 * Math.PI;
    return [lat + size * (1 - Math.cos(angle)), lon + size * 1.5 * Math.sin(angle)];
  });

const ride = (number: number, tour: Partial<MockTour> & { name: string }) =>
  mockTour({ id: `${String(number).padStart(8, '0')}-0000-4000-a000-000000000000`, ...tour });

const round = (number: number, about: { name: string; day: string; distance: number }) =>
  ride(number, {
    ...{ name: about.name, distance: about.distance, elevationGain: about.distance * 9 },
    createdAt: `${about.day}T08:00:00.000Z`,
    heatmapData: roundFrom(HOME, about.distance / 500),
  });

export const A_YEAR_AGO = round(1, {
  name: 'Taunus in the heat',
  day: '2025-08-20',
  distance: 140,
});
export const TRIP = [
  { name: 'To the Vosges', day: '2026-08-14', distance: 310, from: HOME, to: GERARDMER },
  { name: 'Crest road', day: '2026-08-15', distance: 120, from: GERARDMER, to: COLMAR },
  { name: 'Home over the Rhine', day: '2026-08-16', distance: 280, from: COLMAR, to: HOME },
].map(({ name, day, distance, from, to }, index) =>
  ride(10 + index, {
    ...{ name, distance, elevationGain: distance * 11, maxElevation: 900 + index * 100 },
    createdAt: `${day}T08:00:00.000Z`,
    heatmapData: wayBetween(from, to),
  }),
);
const MAY = [
  round(20, { name: 'Feldberg round', day: '2026-05-03', distance: 95 }),
  round(21, { name: 'Odenwald round', day: '2026-05-17', distance: 160 }),
];

export const MADE_BY_HAND = mockCollection({
  id: '00000070-0000-4000-8000-000000000000',
  name: 'Rounds from home',
  tourIds: [MAY[0].id],
});

/** New arrays each time, for `mockAccount`. */
export const yearsAccount = () => ({
  tours: [
    ...[...TRIP].reverse(),
    ...[...MAY].reverse(),
    round(31, { name: 'Late in the year', day: '2025-11-02', distance: 400 }),
    A_YEAR_AGO,
    round(32, { name: 'First one', day: '2024-06-01', distance: 60 }),
  ],
  collections: [MADE_BY_HAND],
});
