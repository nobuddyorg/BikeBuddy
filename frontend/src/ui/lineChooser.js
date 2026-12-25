// The small list at the finger when several lines are in reach.
import * as dom from './collectionDom.js';
import { showElement } from './dom.js';

/**
 * @param {{
 *   entries: { id: string, name: string, meta: string, colour: string, number?: number }[],
 *   at: { x: number, y: number },
 *   onChoose: (id: string) => void,
 * }} choice nearest first; `meta` is the date and the distance; `at` counts in pixels from the map's
 *   corner; `number` only where the lines have one
 */
export function openLineChooser({ entries, at, onChoose }) {
  dom.lineChooserList.replaceChildren();
  dom.lineChooser.style.translate = `${at.x}px ${at.y}px`;
  if (entries.length === 1) onChoose(entries[0].id);
  else if (entries.length > 1) showElement(dom.lineChooser);
}
