// A group of collections or trips on top of a list: a few rows, the others behind "Show all".
import * as i18n from './i18n.js';
import { createTextSpan, setVisible } from './dom.js';
import { createThumb } from './collectionThumb.js';

const t = i18n.t;

const FEW = 3;

/** @typedef {{ id: string, name: string, meta: string, coverUrl?: string, tourCount: number }} Row */

/** @param {Row} row */
function createRow({ id, name, meta, coverUrl, tourCount }) {
  const text = document.createElement('span');
  text.className = 'collection-row-text';
  // The space keeps the two apart in the button's name.
  text.append(
    createTextSpan('collection-row-name', name),
    ' ',
    createTextSpan('collection-row-meta', meta),
  );
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'collection-row';
  button.dataset.testid = 'collection-row';
  button.dataset.collectionId = id;
  button.append(createThumb({ coverUrl, tourCount }), text);
  const item = document.createElement('li');
  item.append(button);
  return item;
}

/**
 * @param {{ group: HTMLElement, list: HTMLElement, showAllButton: HTMLElement }} parts
 * @returns {{ show: (rows: Row[]) => void, focusRow: (id: string) => boolean }} `focusRow` answers
 *   whether there is one: that of this id, else the first
 */
export function createSummaryList({ group, list, showAllButton }) {
  let showsAll = false;
  /** @type {Row[]} */
  let rows = [];
  // What the rows were built from: a map that moves renders the sidebar, and their covers would flicker.
  let builtFrom = '';

  const buttons = () =>
    /** @type {HTMLElement[]} */ ([...list.querySelectorAll('.collection-row')]);

  function focusRow(id) {
    const row = buttons().find(({ dataset }) => dataset.collectionId === id) ?? buttons()[0];
    row?.focus({ preventScroll: true });
    return row !== undefined;
  }

  function draw(shown) {
    const key = JSON.stringify(shown);
    if (key === builtFrom) return;
    builtFrom = key;
    const { activeElement } = document;
    const focusedId = list.contains(activeElement) ? activeElement.dataset.collectionId : '';
    list.replaceChildren(...shown.map(createRow));
    if (focusedId) focusRow(focusedId);
  }

  function show(everyRow) {
    rows = everyRow;
    // A button in the place of a single row would hide it for nothing.
    const shown = showsAll || rows.length === FEW + 1 ? rows : rows.slice(0, FEW);
    setVisible(group, rows.length > 0);
    setVisible(showAllButton, shown.length < rows.length);
    showAllButton.textContent = t('collection.showAll', { count: rows.length });
    draw(shown);
  }

  showAllButton.addEventListener('click', () => {
    showsAll = true;
    show(rows);
    buttons()[FEW]?.focus({ preventScroll: true });
  });
  return { show, focusRow };
}
