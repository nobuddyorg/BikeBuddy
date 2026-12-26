// A ride that is gone for good leaves the day it was in, without a step for Undo: it would bring back a
// ride nobody can open.
import { removeTours } from '../lib/tripChanges.js';
import { changeQuietly, trip } from './tripStore.js';

/** @param {string[]} tourIds */
export function removeFromDays(tourIds) {
  if (trip()) changeQuietly(removeTours(trip(), { tourIds }));
}
