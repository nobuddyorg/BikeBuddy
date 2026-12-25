// The rides of an open collection: their rows, which of them is selected, and dragging them.
import { formatDate, formatDistance } from '../lib/format.js';
import * as i18n from './i18n.js';
import { createIcon, createTextSpan } from './dom.js';
import * as dom from './collectionDom.js';
import { isMobileLayout, map } from './map.js';
import { createRowDrag } from './rowDrag.js';

const t = i18n.t;

const KEY_STEPS = { ArrowUp: -1, ArrowDown: 1 };

// The phone scrolls the page, below its sticky map; the desktop scrolls the panel.
function scrollArea() {
  if (isMobileLayout()) {
    const { bottom } = map.getContainer().getBoundingClientRect();
    return {
      scroller: document.scrollingElement,
      top: Math.max(bottom, 0),
      bottom: window.innerHeight,
    };
  }
  const { top, bottom } = dom.collectionPanel.getBoundingClientRect();
  return { scroller: dom.collectionPanel, top, bottom };
}

const bindRideDrag = createRowDrag({
  list: dom.collectionTourList,
  placeParts: '.collection-disc, .collection-tour-number',
  scrollArea,
});

const rows = () => [...dom.collectionTourList.children];
const rowOf = (tourId) => rows().find((row) => row.dataset.tourId === tourId);
const mainButton = (row) => row.querySelector('.collection-tour-main');

/** The ride at this place, else the last one, else the heading. */
export function focusRideAt(index) {
  const row = rows()[index] ?? rows().at(-1);
  (row ? mainButton(row) : dom.collectionTitle).focus();
}

/** @returns {boolean} whether its row is there */
export function focusRide(tourId) {
  const row = rowOf(tourId);
  if (row) mainButton(row).focus();
  return Boolean(row);
}

export const indexOfRide = (tourId) => rows().findIndex((row) => row.dataset.tourId === tourId);

/** Marks the selected ride and shows all that is written about it. @param {string} tourId '' for none */
export function markRide(tourId) {
  for (const row of rows()) {
    const isSelected = row.dataset.tourId === tourId;
    row.classList.toggle('selected', isSelected);
    mainButton(row).setAttribute('aria-pressed', String(isSelected));
  }
  rowOf(tourId)?.scrollIntoView({ block: 'nearest' });
}

function createDisc({ number, colour, dashed }) {
  const disc = createTextSpan('collection-disc', String(number));
  disc.setAttribute('aria-hidden', 'true');
  disc.style.backgroundColor = colour;
  // As its line, whose colour an earlier one has too.
  disc.style.outline = dashed ? `2px dashed ${colour}` : '';
  return disc;
}

function createRideText({ tour, number }) {
  const locale = i18n.intlLocale();
  const meta = createTextSpan('collection-tour-meta', '');
  meta.append(
    createTextSpan('collection-tour-number', t('collection.tourNumber', { number })),
    ` · ${formatDate(tour.createdAt, locale)} · ${formatDistance(tour.distance, locale)}`,
  );
  const text = document.createElement('span');
  text.className = 'collection-tour-text';
  // The space keeps the two apart in the button's name.
  text.append(createTextSpan('collection-tour-name', tour.name), ' ', meta);
  return text;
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
  const row = rows()[indexOfRide(event.currentTarget.dataset.tourId) + KEY_STEPS[event.key]];
  // The key would scroll the page as well.
  event.preventDefault();
  if (row) mainButton(row).focus();
}

function createMainButton(ride) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'collection-tour-main';
  button.dataset.testid = 'collection-tour';
  button.dataset.tourId = ride.tour.id;
  button.setAttribute('aria-pressed', 'false');
  button.append(createDisc(ride), createRideText(ride));
  button.addEventListener('keydown', stepByKey);
  return button;
}

function createMenuButton({ id, name }) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'btn btn-ghost collection-icon-btn collection-tour-more';
  button.dataset.testid = 'collection-tour-more';
  button.dataset.tourId = id;
  button.setAttribute('aria-label', t('collection.tourMenuAria', { name }));
  button.setAttribute('aria-expanded', 'false');
  button.setAttribute('aria-controls', dom.collectionTourMenu.id);
  button.append(createIcon('more'));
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

function createRow({ ride, texts, hasOrder, onMove }) {
  const { id } = ride.tour;
  const row = document.createElement('li');
  row.className = 'collection-tour';
  row.dataset.tourId = id;
  const line = document.createElement('div');
  line.className = 'collection-tour-line';
  const button = createMainButton(ride);
  line.append(button, createMenuButton(ride.tour));
  row.append(line);
  const written = texts.find(({ tourId }) => tourId === id);
  if (written) row.append(createWritten(written));
  if (hasOrder) {
    const grip = createGrip();
    button.prepend(grip);
    bindRideDrag({ row, button, grip, onMove });
  }
  return row;
}

let builtFrom = '';

/**
 * Draws the rows anew only if they changed, so that a save takes none from under a finger; the button
 * that has the focus keeps it.
 */
export function renderRides({ rides, texts, onMove }) {
  const key = JSON.stringify([
    rides.map(({ tour }) => [tour.id, tour.name, tour.createdAt, tour.distance]),
    texts,
  ]);
  if (key === builtFrom) return;
  builtFrom = key;
  const focused = dom.collectionTourList.contains(document.activeElement)
    ? { ...document.activeElement.dataset }
    : {};
  const hasOrder = rides.length > 1;
  dom.collectionTourList.replaceChildren(
    ...rides.map((ride) => createRow({ ride, texts, hasOrder, onMove })),
  );
  if (!focused.tourId) return;
  rowOf(focused.tourId)
    ?.querySelector(`[data-testid="${focused.testid}"]`)
    .focus({ preventScroll: true });
}
