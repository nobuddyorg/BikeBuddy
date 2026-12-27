// The rides and planned routes of an open collection: their rows, which of them is selected, and dragging them.
import { formatDate, formatDistance } from '../lib/format.js';
import * as i18n from './i18n.js';
import { createIcon, createIconButton, createTextSpan } from './dom.js';
import * as dom from './collectionDom.js';
import { createLineDisc } from './lineDisc.js';
import { pointFrom } from './linePointing.js';
import { panelScrollArea } from './panelScroll.js';
import { createRowDrag } from './rowDrag.js';

const t = i18n.t;

const KEY_STEPS = { ArrowUp: -1, ArrowDown: 1 };

const bindItemDrag = createRowDrag({
  list: dom.collectionTourList,
  placeParts: '.line-disc, .collection-tour-number',
  scrollArea: () => panelScrollArea(dom.collectionPanel),
});

pointFrom({ list: dom.collectionTourList, idOf: ({ dataset: { itemId } }) => itemId });

const rows = () => [...dom.collectionTourList.children];
const rowOf = (itemId) => rows().find((row) => row.dataset.itemId === itemId);
const mainButton = (row) => row.querySelector('.collection-tour-main');

/** The row at this place, else the last one, else the heading. */
export function focusRideAt(index) {
  const row = rows()[index] ?? rows().at(-1);
  (row ? mainButton(row) : dom.collectionTitle).focus();
}

/** @returns {boolean} whether its row is there */
export function focusRide(itemId) {
  const row = rowOf(itemId);
  if (row) mainButton(row).focus();
  return Boolean(row);
}

export const indexOfItem = (itemId) => rows().findIndex((row) => row.dataset.itemId === itemId);

/** Marks the selected row, wherever the list is scrolled to. @param {string} itemId '' for none */
export function markRow(itemId) {
  for (const row of rows()) {
    const isSelected = row.dataset.itemId === itemId;
    row.classList.toggle('selected', isSelected);
    mainButton(row).setAttribute('aria-pressed', String(isSelected));
  }
}

/** And brings it into view, with all that is written about it. @param {string} itemId '' for none */
export function markItem(itemId) {
  markRow(itemId);
  rowOf(itemId)?.scrollIntoView({ block: 'nearest' });
}

const isPlanned = ({ plan }) => plan !== undefined;

function createDisc(item) {
  const { colour, dashed } = item;
  const disc = createLineDisc({ ...item, isPlanned: isPlanned(item) });
  disc.setAttribute('aria-hidden', 'true');
  // As its line, whose colour an earlier one has too.
  disc.style.outline = dashed ? `2px dashed ${colour}` : '';
  return disc;
}

/** When a ride was and how far; of a planned route how far, and that it is planned. */
function factsOf({ tour, plan }) {
  const locale = i18n.intlLocale();
  if (tour) return [formatDate(tour.createdAt, locale), formatDistance(tour.distance, locale)];
  const { distanceKm } = plan;
  return [...(distanceKm ? [formatDistance(distanceKm, locale)] : []), t('collection.rowPlanned')];
}

function createItemText(item) {
  const meta = createTextSpan('collection-tour-meta', factsOf(item).join(' · '));
  const text = document.createElement('span');
  text.className = 'collection-tour-text';
  // The spaces keep the parts apart in the button's name; the disc shows the number.
  text.append(
    createTextSpan('collection-tour-name', item.name),
    ' ',
    createTextSpan(
      'collection-tour-number visually-hidden',
      t('collection.tourNumber', { number: item.number }),
    ),
    ' ',
    meta,
  );
  return text;
}

function createTick() {
  const tick = document.createElement('span');
  tick.className = 'collection-tour-tick';
  tick.append(createIcon('done'), createTextSpan('visually-hidden', t('collection.rowRidden')));
  return tick;
}

function createGrip() {
  const grip = document.createElement('span');
  grip.className = 'collection-tour-grip';
  grip.dataset.testid = 'collection-tour-grip';
  grip.append(createIcon('grip'));
  return grip;
}

// Only through the rows; their order changes by dragging or in the menu.
function stepByKey(event) {
  if (!(event.key in KEY_STEPS)) return;
  const row = rows()[indexOfItem(event.currentTarget.dataset.itemId) + KEY_STEPS[event.key]];
  // The key would scroll the page as well.
  event.preventDefault();
  if (row) mainButton(row).focus();
}

function createMainButton(item) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'collection-tour-main';
  button.dataset.testid = 'collection-tour';
  button.dataset.itemId = item.id;
  button.setAttribute('aria-pressed', 'false');
  button.append(createDisc(item), createItemText(item));
  if (!isPlanned(item)) button.append(' ', createTick());
  button.addEventListener('keydown', stepByKey);
  return button;
}

function createMenuButton({ id, name }) {
  const button = createIconButton({
    icon: 'more',
    label: t('collection.tourMenuAria', { name }),
    className: 'btn btn-ghost icon-btn collection-tour-more',
    testId: 'collection-tour-more',
  });
  button.dataset.itemId = id;
  button.setAttribute('aria-expanded', 'false');
  button.setAttribute('aria-controls', dom.collectionTourMenu.id);
  return button;
}

function createWritten({ title, text, quote }) {
  const written = document.createElement('div');
  written.className = 'collection-tour-written';
  written.dataset.testid = 'collection-tour-written';
  const parts = [
    { tag: 'h4', content: title },
    { tag: 'p', content: text },
    { tag: 'blockquote', content: quote },
  ];
  for (const { tag, content } of parts) {
    if (content.trim() === '') continue;
    const element = document.createElement(tag);
    element.textContent = content;
    written.append(element);
  }
  return written;
}

function createRow({ item, texts, hasOrder, onMove }) {
  const { id } = item;
  const row = document.createElement('li');
  row.className = 'collection-tour';
  row.dataset.itemId = id;
  const line = document.createElement('div');
  line.className = 'collection-tour-line';
  const button = createMainButton(item);
  line.append(button, createMenuButton(item));
  row.append(line);
  const written = texts.find(({ tourId }) => tourId === id);
  if (written) row.append(createWritten(written));
  if (hasOrder) {
    const grip = createGrip();
    button.prepend(grip);
    bindItemDrag({ row, button, grip, onMove });
  }
  return row;
}

let builtFrom = '';

const lookOf = ({ id, name, tour, plan }) => [
  id,
  name,
  tour?.createdAt,
  tour?.distance,
  plan?.distanceKm,
  i18n.getLocale(),
];

/**
 * Draws the rows anew only if they changed, so that a save takes none from under a finger; the button
 * that has the focus keeps it.
 */
export function renderRows({ items, texts, onMove }) {
  const key = JSON.stringify([items.map(lookOf), texts]);
  if (key === builtFrom) return;
  builtFrom = key;
  const focused = dom.collectionTourList.contains(document.activeElement)
    ? { ...document.activeElement.dataset }
    : {};
  const hasOrder = items.length > 1;
  dom.collectionTourList.replaceChildren(
    ...items.map((item) => createRow({ item, texts, hasOrder, onMove })),
  );
  if (!focused.itemId) return;
  rowOf(focused.itemId)
    ?.querySelector(`[data-testid="${focused.testid}"]`)
    .focus({ preventScroll: true });
}

/** "Tour 3, Black Forest, 60 km", and of a planned route that it is. */
export function describeItem({ number, name, tour, plan }) {
  const km = tour?.distance ?? plan?.distanceKm;
  const distance = km === undefined ? '' : formatDistance(km, i18n.intlLocale());
  return [
    t('collection.tourSelected', { number, name, distance }),
    plan && t('collection.rowPlanned'),
  ]
    .filter(Boolean)
    .join(', ');
}
