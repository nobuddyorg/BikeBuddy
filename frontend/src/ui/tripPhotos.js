// The photos of a trip, which are those of its rides.
import { state } from './state.js';
import { readRides } from './lookBackData.js';

const ridesOf = ({ days }) => days.flatMap(({ tourIds = [] }) => tourIds);

/** In the order in which they were ridden. How many photos a ride has is known before the photos are. */
export const ridesWithPhotos = (trip) =>
  ridesOf(trip).flatMap((tourId) =>
    state.tours.filter(
      ({ id, images, photoCount = 0 }) => id === tourId && (images?.length ?? photoCount) > 0,
    ),
  );

export const readPhotos = (trip) => readRides(ridesWithPhotos(trip).map(({ id }) => id));
