import * as i18n from './i18n.js';
import { bindLongPress, bindRowSwipe } from './rowGestures.js';
import { setVisible } from './dom.js';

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

const SVG_NAMESPACE = 'http://www.w3.org/2000/svg';

function createTrashIcon() {
  const icon = document.createElementNS(SVG_NAMESPACE, 'svg');
  icon.setAttribute('class', 'tour-item-delete-icon');
  icon.setAttribute('fill', 'currentColor');
  icon.setAttribute('aria-hidden', 'true');
  const use = document.createElementNS(SVG_NAMESPACE, 'use');
  use.setAttribute('href', 'icons.svg#trash');
  icon.appendChild(use);
  return icon;
}

function createDeleteBackground() {
  const background = document.createElement('div');
  background.className = 'tour-item-delete-bg';
  background.setAttribute('aria-hidden', 'true');
  background.appendChild(createTrashIcon());
  return background;
}

function createCheckbox({ selecting, checked }) {
  const checkbox = document.createElement('input');
  checkbox.type = 'checkbox';
  checkbox.className = 'tour-item-checkbox';
  checkbox.checked = checked;
  // The row itself is the checkbox for keyboards and screen readers.
  checkbox.inert = true;
  setVisible(checkbox, selecting);
  return checkbox;
}

function createDetails({ name, meta }) {
  const details = document.createElement('div');
  details.className = 'tour-item-details';
  details.append(createNameElement(name), createTextDiv('tour-item-meta', meta));
  return details;
}

function describeRow(content, { active, selecting, checked }) {
  if (selecting) {
    content.setAttribute('role', 'checkbox');
    content.setAttribute('aria-checked', String(checked));
  } else {
    content.setAttribute('role', 'button');
  }
  if (active) content.setAttribute('aria-current', 'true');
}

function bindRowInteractions(content, { selecting, onOpen, onToggle, onHold, onDelete }) {
  content.addEventListener('click', () => (selecting ? onToggle() : onOpen(content)));
  content.addEventListener('keydown', (event) => {
    // Space would also scroll the list.
    if (event.key !== 'Enter' && event.key !== ' ' && event.key !== 'Spacebar') return;
    event.preventDefault();
    content.click();
  });
  bindLongPress(content, () => {
    if (selecting) return false;
    onHold();
    return true;
  });
  bindRowSwipe(content, onDelete);
}

/** `item` is what the row shows, `status` how, and `actions` what a click, hold or swipe does. */
export function createListRow({ item, status, actions }) {
  const row = document.createElement('li');
  row.id = `tour-item-${item.id}`;
  row.dataset.testid = 'tour-item';
  row.className = 'tour-item' + (status.active ? ' active' : '');

  const content = document.createElement('div');
  content.className = 'tour-item-content';
  content.dataset.testid = 'tour-item-content';
  content.tabIndex = 0;
  describeRow(content, status);
  content.append(createCheckbox(status), createDetails(item));
  bindRowInteractions(content, { selecting: status.selecting, ...actions });

  row.append(createDeleteBackground(), content);
  return row;
}

/** What a list says when the filters leave nothing of it. */
export function createNoMatchRow() {
  const row = document.createElement('li');
  row.className = 'tour-empty';
  row.textContent = i18n.t('tours.noMatch');
  return row;
}

/** Replaces the rows of a list; the row that has the focus keeps it. */
export function showRows(list, rows) {
  // The list itself can have the focus: Firefox makes a scrolling one a Tab stop.
  const focusedId = list.contains(document.activeElement)
    ? document.activeElement.closest('.tour-item')?.id
    : '';
  list.replaceChildren(...rows);
  if (!focusedId) return;
  const row = rows.find(({ id }) => id === focusedId);
  row?.querySelector('.tour-item-content').focus({ preventScroll: true });
}
