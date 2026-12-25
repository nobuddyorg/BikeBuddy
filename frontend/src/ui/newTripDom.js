// The elements that make a trip, and those that take one out of the app.
const byId = (id) => document.getElementById(id);

export const newTripPanel = byId('new-trip-panel');
export const newTripTitle = byId('new-trip-title');
export const closeNewTripButton = byId('btn-close-new-trip');
export const newTripChosenStart = byId('new-trip-chosen-start');
export const newTripQuestion = byId('new-trip-question');
export const newTripSearch = byId('new-trip-search');
export const newTripSources = byId('new-trip-sources');
export const newTripPlansButton = byId('btn-new-trip-plans');
export const newTripGpxButton = byId('btn-new-trip-gpx');
export const newTripTextButton = byId('btn-new-trip-text');
export const tripPlansModal = byId('trip-plans-modal');
export const closeTripPlansButton = byId('btn-close-trip-plans');
export const tripGpxModal = byId('trip-gpx-modal');
export const closeTripGpxButton = byId('btn-close-trip-gpx');
export const tripTextModal = byId('trip-text-modal');
export const closeTripTextButton = byId('btn-close-trip-text');
export const tripExportModal = byId('trip-export-modal');
export const closeTripExportButton = byId('btn-close-trip-export');
