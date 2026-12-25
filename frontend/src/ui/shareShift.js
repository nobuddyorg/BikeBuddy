const STORAGE_KEY = 'bikebuddy-home-shift';

const isShift = (value) => value >= 0 && value < 1;

function keptShift() {
  try {
    return Number.parseFloat(localStorage.getItem(STORAGE_KEY));
  } catch {
    return Number.NaN; // blocked: drawn once for this visit
  }
}

function drawnShift() {
  const shift = Math.random();
  try {
    localStorage.setItem(STORAGE_KEY, String(shift));
  } catch {
    // Kept for this visit only.
  }
  return shift;
}

let shift = Number.NaN;

/** How the hidden circles are moved off the home: always the same here, or many pictures reveal it. */
export function homeShift() {
  if (!isShift(shift)) shift = keptShift();
  if (!isShift(shift)) shift = drawnShift();
  return shift;
}
