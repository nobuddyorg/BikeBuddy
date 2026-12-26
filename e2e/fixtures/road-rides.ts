// What a rider recorded on the weekend of trips.ts, and what they did not ride there.
import { mockTour } from './api-responses';
import { mockRoad, type Position } from './trip-api';
import { WEEKEND } from './trips';

const [first, second] = WEEKEND.days;
const nightAfter = ({ end }: typeof first): Position => {
  const stay = WEEKEND.stays.find(({ id }) => id === end.stayId);
  if (!stay) throw new Error('the day ends at no hotel');
  return stay;
};

/** Along these places on the roads that the API planned between them (trip-api.ts). */
const along = (places: Position[]) =>
  places.slice(1).flatMap((to, index) => mockRoad(places[index], to));

const SECOND_DAY = along([nightAfter(first), ...second.stops, nightAfter(second)]);

const rideOf = (number: number) => `${String(number).padStart(8, '0')}-0000-4000-9000-000000000000`;

/** All of day 2, on its date; it left at 09:00. */
export const RIDE_THAT_FITS = mockTour({
  id: rideOf(1),
  name: 'Along the wine route',
  createdAt: '2090-06-03T07:00:00.000Z',
  distance: 130,
  heatmapData: SECOND_DAY,
});

/** The same roads one day later, by a phone or camera with the wrong date. */
export const RIDE_A_DAY_LATER = mockTour({
  id: rideOf(2),
  name: 'Wine route, wrong date',
  createdAt: '2090-06-04T07:00:00.000Z',
  distance: 130,
  heatmapData: SECOND_DAY,
});

/** On the date of day 2, but around Hamburg. */
export const RIDE_ELSEWHERE = mockTour({
  id: rideOf(3),
  name: 'Harbour round',
  createdAt: '2090-06-03T07:00:00.000Z',
  distance: 40,
  heatmapData: along([
    { lat: 53.5503, lon: 9.992 },
    { lat: 53.8655, lon: 10.6866 },
  ]),
});
