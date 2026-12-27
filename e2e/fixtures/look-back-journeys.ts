// What there is to look back on: a trip that is over, with rides, texts and photos, one day of it never
// ridden, and a collection of rides and a planned route. No Playwright here: e2eTripMockContract.test.js
// sends the trip to the real handlers.
import { mockPhoto, mockPlan, mockTour, type MockTour } from './api-responses';
import { mockCollection, type MockTrip } from './collection-api';
import { mockRoad, type Position } from './trip-api';
import { WEEKEND } from './trips';

/** Where the GPX files of these rides lie, with what `gpxOf` makes of each. */
export const RIDE_FILES = 'https://rides.blob.core.windows.net/gpx-files/';

const [outDay, wineDay, homeDay] = WEEKEND.days;
const [gate, canal, vineyard] = WEEKEND.stays;

/** Along these places on the roads that the API planned between them (trip-api.ts). */
const along = (places: Position[]) =>
  places.slice(1).flatMap((to, index) => mockRoad(places[index], to));

/** Up from the valley to the highest point, which is known of the ride, and down again. */
export function gpxOf({ heatmapData, maxElevation }: MockTour) {
  const [valley, summit] = [150, maxElevation ?? 0];
  const track = heatmapData.map(([lat, lon], index) => {
    const share = Math.sin((index / (heatmapData.length - 1)) * Math.PI);
    const metres = Math.round(valley + share * (summit - valley));
    return `<trkpt lat="${lat}" lon="${lon}"><ele>${metres}</ele></trkpt>`;
  });
  return `<gpx version="1.1"><trk><trkseg>${track.join('')}</trkseg></trk></gpx>`;
}

const rideOf = (number: number) => `${String(number).padStart(8, '0')}-0000-4000-9000-000000000000`;

export const RIDE_OUT = mockTour({
  id: rideOf(11),
  name: 'Out over the hills',
  createdAt: '2025-06-06T07:00:00.000Z',
  distance: 171,
  elevationGain: 1240,
  maxElevation: 610,
  movingSeconds: 11_520,
  heatmapData: along([WEEKEND.start, ...outDay.stops, gate]),
  gpxFileUrl: `${RIDE_FILES}out.gpx`,
  images: ['21', '22', '23', '24', '25'].map((id) =>
    mockPhoto({ id: `photo-out-${id}`, lat: 49.3, lon: 8 }),
  ),
});
export const RIDE_BY_THE_WINE = mockTour({
  id: rideOf(12),
  name: 'Along the wine route',
  createdAt: '2025-06-07T07:00:00.000Z',
  distance: 143,
  elevationGain: 1890,
  maxElevation: 1012,
  movingSeconds: 12_600,
  heatmapData: along([gate, ...wineDay.stops, canal]),
  gpxFileUrl: `${RIDE_FILES}wine.gpx`,
  images: [mockPhoto({ id: 'photo-wine-31' })],
});

export const WRITTEN = 'Rain until noon, then the castle to ourselves.';

/** Four days in June 2025: two ridden, one of rest, and the way home that was never recorded. */
export const RIDDEN_TRIP: MockTrip = {
  ...WEEKEND,
  id: '00000060-0000-4000-8000-000000000000',
  name: 'Vosges in June',
  startDate: '2025-06-06',
  updatedAt: '2025-06-10T00:00:00.000Z',
  stays: [{ ...gate, bookedFrom: '2025-06-06' }, canal, vineyard],
  days: [
    { ...outDay, note: WRITTEN, tourIds: [RIDE_OUT.id] },
    { ...wineDay, tourIds: [RIDE_BY_THE_WINE.id] },
    { ...wineDay, id: '00000060-0000-4000-8000-000000000004', stops: [] },
    homeDay,
  ],
};

const STILL_PLANNED = mockPlan({
  id: '00000061-0000-4000-8000-000000000001',
  name: 'Grand Ballon round',
  route: {
    points: along([
      { lat: 47.9, lon: 7.1 },
      { lat: 48.1, lon: 7.3 },
    ]),
    distanceKm: 88,
    durationSeconds: 7200,
    motorwayKm: 0,
    withinMotorwayLimit: true,
  },
});

/** Both rides of the trip, and a planned route that is on no record and in no replay. */
export const RIDDEN_AND_PLANNED = mockCollection({
  id: '00000062-0000-4000-8000-000000000000',
  name: 'Vosges, all of it',
  description: 'And one more to come.',
  tourIds: [RIDE_OUT.id, RIDE_BY_THE_WINE.id],
  planIds: [STILL_PLANNED.id],
  texts: [{ tourId: RIDE_OUT.id, title: 'The way out', text: WRITTEN, quote: '' }],
});

/** From one hotel to the other the straight way: so far, and so long at the pace of the API's routes. */
const BETWEEN_HOTELS = { km: 125, seconds: 8200 };

/** With all pauses, each took a quarter longer than the road alone. */
const STEADY_RIDES = [1, 2, 3, 4, 5].map((number) =>
  mockTour({
    id: rideOf(20 + number),
    name: `Ride ${number}`,
    createdAt: `2025-08-0${number}T07:00:00.000Z`,
    distance: BETWEEN_HOTELS.km,
    durationSeconds: BETWEEN_HOTELS.seconds * 1.25,
  }),
);

const tripDay = (number: number) => ({
  id: `00000063-0000-4000-8000-00000000000${number}`,
  ...{ title: '', note: '', stops: [] },
  end: { kind: 'stay' as const, stayId: [gate, canal][number % 2].id },
});

/** To and fro between two hotels: five days ridden, and the sixth to come. */
export const PACED_TRIP: MockTrip = {
  ...WEEKEND,
  id: '00000063-0000-4000-8000-000000000000',
  name: 'To and fro',
  startDate: undefined,
  start: { name: gate.name, lat: gate.lat, lon: gate.lon },
  stays: [{ ...canal, id: gate.id, name: gate.name, lat: gate.lat, lon: gate.lon }, canal],
  days: [
    ...STEADY_RIDES.map(({ id }, index) => ({ ...tripDay(index + 1), tourIds: [id] })),
    tripDay(6),
  ],
};

export const pacedAccount = () => ({
  tours: STEADY_RIDES,
  trips: [PACED_TRIP],
});

/** New arrays each time, for `mockAccount`. */
export const lookBackAccount = () => ({
  tours: [RIDE_OUT, RIDE_BY_THE_WINE],
  plans: [STILL_PLANNED],
  trips: [RIDDEN_TRIP],
  collections: [RIDDEN_AND_PLANNED],
});
