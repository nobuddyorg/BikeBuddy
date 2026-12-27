// The small list at the finger when several lines are in reach.
import { chooserCorner, chooserEntries } from '../lib/linePicking.js';
import * as i18n from './i18n.js';
import * as dom from './collectionDom.js';
import {
  createTextSpan,
  hideElement,
  isHidden,
  mapContainer,
  setVisible,
  showElement,
} from './dom.js';
import { createLineDisc } from './lineDisc.js';
import { map } from './map.js';
import { createMapSheet } from './menuSheet.js';

const t = i18n.t;

const NOTHING_OPEN = {
  entries: [],
  at: { x: 0, y: 0 },
  onChoose: () => {},
  openedFrom: document.body,
};
let open = NOTHING_OPEN;

/** Closes it without a choice, if it is open. */
export function closeLineChooser() {
  if (isHidden(dom.lineChooser)) return;
  if (dom.lineChooser.contains(document.activeElement))
    open.openedFrom.focus({ preventScroll: true });
  hideElement(dom.lineChooser);
  open = NOTHING_OPEN;
  sheet.leave();
}
const sheet = createMapSheet({ close: closeLineChooser });

function choose(id) {
  const { onChoose } = open;
  closeLineChooser();
  onChoose(id);
}

function createChoice({ id, name, meta, colour, number, isPlanned }) {
  const texts = document.createElement('span');
  texts.className = 'line-choice-texts';
  texts.append(createTextSpan('line-choice-name', name), createTextSpan('line-choice-meta', meta));
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'line-choice';
  button.dataset.testid = 'line-choice';
  button.append(...(number ? [createLineDisc({ number, colour, isPlanned })] : []), texts);
  button.addEventListener('click', () => choose(id));
  const item = document.createElement('li');
  item.append(button);
  return item;
}

/** At the finger, but on a phone, where it stands at the lower edge. */
function place() {
  const { offsetWidth: width, offsetHeight: height } = dom.lineChooser;
  const { left, top, width: mapWidth, height: mapHeight } = mapContainer.getBoundingClientRect();
  const { x, y } = chooserCorner({
    at: open.at,
    size: { width, height },
    frame: { width: mapWidth, height: mapHeight },
  });
  dom.lineChooser.style.translate = `${left + x}px ${top + y}px`;
}

function showAll() {
  const shownBefore = dom.lineChooserList.children.length;
  dom.lineChooserList.append(...open.entries.slice(shownBefore).map(createChoice));
  hideElement(dom.lineChooserAllButton);
  place();
  dom.lineChooserList.children[shownBefore].querySelector('button').focus();
}

/**
 * @param {{
 *   entries: { id: string, name: string, meta: string, colour?: string, number?: number }[],
 *   at: { x: number, y: number },
 *   onChoose: (id: string) => void,
 * }} choice nearest first; `meta` is the date and the distance; `at` counts in pixels from the map's
 *   corner; `colour` and `number` only where the lines have them
 */
export function openLineChooser({ entries, at, onChoose }) {
  open = { entries, at, onChoose, openedFrom: document.activeElement ?? document.body };
  const { shown, moreCount } = chooserEntries({ hits: entries });
  dom.lineChooserTitle.textContent = t('map.linesHere', { count: entries.length });
  dom.lineChooserList.replaceChildren(...shown.map(createChoice));
  dom.lineChooserAllButton.textContent = t('map.showAllLines', { count: entries.length });
  setVisible(dom.lineChooserAllButton, moreCount > 0);
  showElement(dom.lineChooser);
  place();
  sheet.enter();
  dom.lineChooserList.querySelector('button').focus();
}

dom.lineChooserAllButton.addEventListener('click', showAll);
dom.closeLineChooserButton.addEventListener('click', closeLineChooser);
dom.lineChooser.addEventListener('focusout', ({ relatedTarget }) => {
  if (relatedTarget && !dom.lineChooser.contains(relatedTarget)) closeLineChooser();
});
document.addEventListener('pointerdown', ({ target }) => {
  if (!isHidden(dom.lineChooser) && !dom.lineChooser.contains(target)) closeLineChooser();
});
// The list would stand beside lines it is not about.
map.on('movestart', closeLineChooser);
// Capture phase, as in ui/popover.js: a dialog or a selection behind it stays.
document.addEventListener(
  'keydown',
  (event) => {
    if (event.key !== 'Escape' || isHidden(dom.lineChooser)) return;
    event.preventDefault();
    closeLineChooser();
  },
  { capture: true },
);
