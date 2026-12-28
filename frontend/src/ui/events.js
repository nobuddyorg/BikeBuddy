// Lets a module request a re-render without importing the renderer, which imports it.
const bus = new EventTarget();

export const TOURS_CHANGED = 'tours-changed';
// The list has been read, and with it the map's data where the layout shows a map.
export const TOURS_LOADED = 'tours-loaded';
// It has to be read again: a ride may have been stored without an answer.
export const TOURS_WANTED = 'tours-wanted';
export const PLANS_CHANGED = 'plans-changed';
// About to be drawn anew for whatever reason: other rides, plans, order, tab, or part of the map in view.
export const LISTS_REDRAWN = 'lists-redrawn';
// Another place of the app is shown (places.js).
export const PLACE_CHANGED = 'place-changed';
// What the account knows of the rider has been read.
export const PROFILE_LOADED = 'profile-loaded';
// The list of collections or that of trips.
export const COLLECTIONS_CHANGED = 'collections-changed';
// The open trip, its routes or what saving it has to say (tripStore.js).
export const TRIP_CHANGED = 'trip-changed';
// The one in `state.openCollectionId` is to be shown, as it was just made or changed.
export const TRIP_WANTED = 'trip-wanted';
// What is selected in the open trip (tripSelection.js).
export const TRIP_SELECTED = 'trip-selected';
// Another line is lifted on the map, or none any more (lineSelection.js).
export const LINE_SELECTED = 'line-selected';
// The weather or a closed road of the open trip (tripWeather.js, tripClosures.js).
export const WEATHER_CHANGED = 'weather-changed';
// An open trip is shown from its copy on this device, or again from the API (offlineState.js).
export const OFFLINE_CHANGED = 'offline-changed';
// What is looked back on is no longer shown: the panel has closed, or a trip is back at its plan.
export const LOOK_BACK_LEFT = 'look-back-left';
// The panel of a tour has closed: what lay under it has the map again.
export const TOUR_CLOSED = 'tour-closed';
// The planner has closed: what lay under it has the map again.
export const PLAN_CLOSED = 'plan-closed';
// Before the answer: an older search must not hide the new plan, a newer one stays.
export const NEW_PLAN_SAVING = 'new-plan-saving';
export const PHOTO_LOCATIONS_CHANGED = 'photo-locations-changed';
export const GALLERY_CHANGED = 'gallery-changed';
// The API refused the token and no silent renewal helps: the user has to sign in again.
export const SESSION_EXPIRED = 'session-expired';

export function announce(eventName) {
  bus.dispatchEvent(new Event(eventName));
}

export function whenAnnounced(eventName, listener) {
  bus.addEventListener(eventName, () => listener());
}
