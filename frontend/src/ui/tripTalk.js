// What an open trip says after a change: once in its live region, and why something was refused.
import * as dom from './tripDom.js';
import { tripWords } from './tripSentences.js';
import { change } from './tripStore.js';
import { toast } from './toast.js';

/** For a screen reader, once. @param {string} text */
export function say(text) {
  dom.tripStatus.textContent = text;
}

/** @param {string} code of a `{ refused }` */
export function sayRefusal(code) {
  toast(tripWords().refusal(code), { type: 'error' });
}

/**
 * Changes the open trip as `change` of tripStore.js does, and tells the rider why if it was refused.
 *
 * @param {Parameters<typeof change>[0]} operation
 * @param {{ label: string, group?: string }} step
 * @returns {boolean} whether it was done
 */
export function applyChange(operation, step) {
  const { refused } = change(operation, step);
  if (refused) sayRefusal(refused);
  else say(step.label);
  return refused === '';
}
