// How the stops are put into another order is explained until the rider has done it once.
const STORAGE_KEY = 'bikebuddy-stops-ordered';

function wasDragged() {
  try {
    return localStorage.getItem(STORAGE_KEY) !== null;
  } catch {
    return false;
  }
}

let isNeeded = !wasDragged();

export const orderHintNeeded = () => isNeeded;

export function stopWasDragged() {
  if (!isNeeded) return;
  isNeeded = false;
  try {
    localStorage.setItem(STORAGE_KEY, '1');
  } catch {
    // Blocked: explained again with the next visit.
  }
}
