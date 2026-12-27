import { readStored, store } from './deviceStorage.js';

const STORAGE_KEY = 'bikebuddy-home-shift';

const isShift = (value) => value >= 0 && value < 1;

const keptShift = () => Number.parseFloat(readStored(STORAGE_KEY));

function drawnShift() {
  const shift = Math.random();
  store(STORAGE_KEY, String(shift));
  return shift;
}

let shift = Number.NaN;

/** How the hidden circles are moved off the home: always the same here, or many pictures reveal it. */
export function homeShift() {
  if (!isShift(shift)) shift = keptShift();
  if (!isShift(shift)) shift = drawnShift();
  return shift;
}
