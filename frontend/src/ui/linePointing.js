// The mouse over a row shows which line it is about, and over a line which row; a finger points at nothing.
import { lineAt } from './linePicker.js';
import { pointAt } from './lineSelection.js';
import { map } from './map.js';

const BUSY = '.reordering, .sort-menu-list:not(.hidden), .line-chooser:not(.hidden)';

/** @typedef {{ list: HTMLElement, idOf: (row: HTMLElement) => string | undefined }} Rows */

/** @type {Rows[]} */
const lists = [];

/** While something is chosen, dragged or played, the lines and rows keep what they show for that. */
const isBusy = () =>
  map.getContainer().dataset.replayed !== undefined || document.querySelector(BUSY) !== null;

/** @param {string} lineId '' for none */
function markRow(lineId) {
  for (const { list, idOf } of lists) {
    for (const row of /** @type {Iterable<HTMLElement>} */ (list.children)) {
      row.classList.toggle('pointed', lineId !== '' && idOf(row) === lineId);
    }
  }
}

/**
 * For a list whose rows are about lines of the map; it hears of rows that are drawn anew as well.
 *
 * @param {Rows} rows `idOf` answers which line a row is about
 */
export function pointFrom({ list, idOf }) {
  lists.push({ list, idOf });
  list.addEventListener('pointerover', ({ pointerType, target }) => {
    if (pointerType !== 'mouse' || isBusy()) return;
    const row = [...list.children].find((each) => each.contains(/** @type {Node} */ (target)));
    pointAt((row && idOf(/** @type {HTMLElement} */ (row))) ?? '');
  });
  list.addEventListener('pointerleave', () => pointAt(''));
}

let nextLook = 0;

const container = map.getContainer();
container.addEventListener('pointermove', (event) => {
  if (event.pointerType !== 'mouse') return;
  // Once for each frame: the way to every line is long.
  cancelAnimationFrame(nextLook);
  nextLook = requestAnimationFrame(() => {
    // Pressed, it moves the map or a pin.
    markRow(event.buttons === 0 && !isBusy() ? lineAt(event) : '');
  });
});
container.addEventListener('pointerleave', () => {
  cancelAnimationFrame(nextLook);
  markRow('');
});
