import * as i18n from './i18n.js';
import { bindLongPress, bindRowSwipe } from './rowGestures.js';
import { createIcon, setVisible } from './dom.js';
import { showItems } from './keyedList.js';
import { createLineDisc } from './lineDisc.js';

// The rows of the sidebar's two lists, planned and done.

// textContent, never innerHTML: names are user-supplied.
function createTextDiv(className, text) {
  const div = document.createElement('div');
  div.className = className;
  div.textContent = text;
  return div;
}

function createNameElement(name) {
  const nameElement = createTextDiv('tour-item-name', name);
  nameElement.dataset.testid = 'tour-item-name';
  nameElement.title = name; // the full name, for one longer than its two lines
  return nameElement;
}

function createDeleteBackground() {
  const background = document.createElement('div');
  background.className = 'tour-item-delete-bg';
  background.setAttribute('aria-hidden', 'true');
  const icon = createIcon('trash');
  icon.classList.add('tour-item-delete-icon');
  background.append(icon);
  return background;
}

function createCheckbox() {
  const checkbox = document.createElement('input');
  checkbox.type = 'checkbox';
  checkbox.className = 'tour-item-checkbox';
  // The row itself is the checkbox for keyboards and screen readers.
  checkbox.inert = true;
  return checkbox;
}

function createDetails({ name, meta }) {
  const details = document.createElement('div');
  details.className = 'tour-item-details';
  details.append(createNameElement(name), createTextDiv('tour-item-meta', meta));
  return details;
}

/** Another status leaves the row in its place: one made anew loses its height, and the list jumps. */
function updateRow(row, { active, selecting, checked, lines = [] }) {
  row.classList.toggle('active', active);
  const checkbox = row.querySelector('.tour-item-checkbox');
  checkbox.checked = checked;
  setVisible(checkbox, selecting);
  const content = row.querySelector('.tour-item-content');
  content.querySelector('.line-disc')?.remove();
  checkbox.after(...lines.map(createLineDisc));
  content.setAttribute('role', selecting ? 'checkbox' : 'button');
  if (selecting) content.setAttribute('aria-checked', String(checked));
  else content.removeAttribute('aria-checked');
  if (active) content.setAttribute('aria-current', 'true');
  else content.removeAttribute('aria-current');
}

function bindRowInteractions(content, { isSelecting, onOpen, onToggle, onHold, onDelete }) {
  content.addEventListener('click', ({ shiftKey: isRun }) =>
    isSelecting() ? onToggle({ isRun }) : onOpen(content),
  );
  // Shift would mark the text from the last click to here.
  content.addEventListener('mousedown', (event) => {
    if (event.shiftKey && isSelecting()) event.preventDefault();
  });
  content.addEventListener('keydown', (event) => {
    // Space would also scroll the list.
    if (event.key !== 'Enter' && event.key !== ' ' && event.key !== 'Spacebar') return;
    event.preventDefault();
    content.click();
  });
  bindLongPress(content, () => {
    if (isSelecting()) return false;
    onHold();
    return true;
  });
  bindRowSwipe(content, onDelete);
}

function createRow(item, actions) {
  const row = document.createElement('li');
  row.id = `tour-item-${item.id}`;
  row.dataset.testid = 'tour-item';
  row.className = 'tour-item';

  const content = document.createElement('div');
  content.className = 'tour-item-content';
  content.dataset.testid = 'tour-item-content';
  content.tabIndex = 0;
  content.append(createCheckbox(), createDetails(item));
  bindRowInteractions(content, actions);

  row.append(createDeleteBackground(), content);
  return row;
}

/**
 * `item` is what the row shows, `status` how, and `actions` what a click, hold or swipe does. The `lines` of a
 * status, one at most, are what the map shows of it.
 */
export const listRow = ({ item, status, actions }) => ({
  key: item.id,
  look: item,
  create: () => createRow(item, actions),
  update: (row) => updateRow(row, status),
});

const wordsRow = ({ key, labelKey }) => ({
  key,
  create() {
    const row = document.createElement('li');
    row.className = 'tour-empty';
    row.textContent = i18n.t(labelKey);
    return row;
  },
});

/** What a list says when the filters leave nothing of it. */
export const NO_MATCH_ROW = wordsRow({ key: 'no-match', labelKey: 'tours.noMatch' });

/** What the list of tours says when all of them lie in their trips. */
export const ALL_IN_TRIPS_ROW = wordsRow({ key: 'all-in-trips', labelKey: 'tours.allInTrips' });

/** Shows these rows of `listRow` alone; the one that has the focus keeps it, also with another name or place. */
export function showRows(list, rows) {
  // The list itself can have the focus: Firefox makes a scrolling one a Tab stop.
  const focusedId = list.contains(document.activeElement)
    ? document.activeElement.closest('.tour-item')?.id
    : '';
  showItems(list, rows);
  if (!focusedId) return;
  const row = document.getElementById(focusedId);
  row?.querySelector('.tour-item-content').focus({ preventScroll: true });
}
