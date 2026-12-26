import { createIcon } from './dom.js';

/** One sentence under the fields it is about, with a sign where something does not fit. @param {HTMLElement} element @param {{ text: string, isWarning?: boolean }} note */
export function showNote(element, { text, isWarning = false }) {
  // Written again, a screen reader would say it again.
  if (element.textContent === text) return;
  element.replaceChildren(...(isWarning && text ? [createIcon('warning')] : []), text);
}
