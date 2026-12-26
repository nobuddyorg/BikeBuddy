// The elements of the rain map. Beside it: weatherDom.js for the weather in the panel.
const byId = (id) => document.getElementById(id);

export const rainMapButton = byId('btn-rain-map');
export const rainMap = byId('rain-map');
export const playButton = byId('btn-rain-play');
export const playIcon = byId('rain-play-icon');
export const timeInput = byId('rain-time');
export const clock = byId('rain-clock');
export const closeButton = byId('btn-close-rain');
export const rainText = byId('rain-text');
export const rainStatus = byId('rain-status');
