// How the stops are put into another order is explained until the rider has done it once.
import { readStored, store } from './deviceStorage.js';

const STORAGE_KEY = 'bikebuddy-stops-ordered';

let isNeeded = readStored(STORAGE_KEY) === '';

export const orderHintNeeded = () => isNeeded;

export function stopWasDragged() {
  if (!isNeeded) return;
  isNeeded = false;
  store(STORAGE_KEY, '1');
}
