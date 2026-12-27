// What every look back has, whether of a trip, a collection or a year: the cover that starts the slide show,
// the actions, the records and the heights. They are on the page once and move into the slots of the open
// panel (`data-look-back` in index.html). What an action opens loads with the first tap on it.
import { photoKey } from '../lib/collectionView.js';
import { riddenParts } from '../lib/lookBack.js';
import * as i18n from './i18n.js';
import { hideElement, setVisible, showElement } from './dom.js';
import { announce, LOOK_BACK_LEFT } from './events.js';
import * as dom from './lookBackDom.js';
import { renderHeights } from './profileBox.js';
import { renderRecords } from './recordsBox.js';
import { lazily, openOnTap } from './screens.js';
import { loadStyles } from './styles.js';
import { canMakeVideo } from './videoSupport.js';

/** @typedef {import('../lib/lookBack.js').LookBack} LookBack */
/**
 * @typedef {{
 *   lookBack: LookBack, panel: HTMLElement, onSelect: (partId: string) => void, onShare?: () => void,
 *   markPart?: (partId: string) => void,
 * }} Shown `onSelect` marks a part in the panel and on the map, '' lets go; `onShare` opens "Picture to
 *   share", without it there is nothing for a picture; `markPart` marks only the row of a part, '' none,
 *   where the panel has rows
 */

/** @type {Shown | undefined} */
let shown;

const SLOTS = {
  cover: dom.slideShowButton,
  actions: dom.lookBackActions,
  more: dom.lookBackMore,
};

function moveInto(panel) {
  for (const [slot, block] of Object.entries(SLOTS)) {
    const place = panel.querySelector(`[data-look-back="${slot}"]`);
    // Moved again it would lose the focus.
    if (block.parentElement !== place) place.append(block);
  }
}

/** @param {LookBack} lookBack */
function renderCover({ cover, name }) {
  setVisible(dom.slideShowButton, cover !== undefined);
  if (!cover) return;
  dom.slideShowButton.setAttribute('aria-label', i18n.t('slides.aria', { name }));
  const key = photoKey(cover);
  // Read anew it has another link, but is the same picture.
  if (dom.lookBackPicture.querySelector('img')?.dataset.photo === key) return;
  // The only picture of a look back in full size: a thumbnail is a third as wide as the panel.
  const picture = document.createElement('img');
  picture.alt = '';
  picture.src = cover.url;
  picture.dataset.photo = key;
  picture.addEventListener('error', () => picture.remove());
  dom.lookBackPicture.replaceChildren(picture);
}

/** Called on each drawing of the open panel. @param {Shown} next */
export function showLookBack(next) {
  shown = next;
  const { lookBack, panel, onSelect, onShare } = next;
  const parts = riddenParts(lookBack);
  moveInto(panel);
  showElement(dom.lookBackMore);
  renderCover(lookBack);
  const hasLine = parts.some(({ lines }) => lines.length > 0);
  setVisible(dom.takePicture, onShare !== undefined);
  setVisible(dom.takeVideo, hasLine && canMakeVideo());
  const offers = [
    { button: dom.replayButton, isOffered: hasLine },
    { button: dom.takeAlongButton, isOffered: parts.length > 0 || onShare !== undefined },
  ];
  for (const { button, isOffered } of offers) setVisible(button, isOffered);
  setVisible(
    dom.lookBackActions,
    offers.some(({ isOffered }) => isOffered),
  );
  renderRecords({ lookBack, onSelect });
  renderHeights({ lookBack, onSelect });
}

const loadSlideShow = lazily(() => import('./slideShow.js'));
const loadReplay = lazily(async () => {
  const [screen] = await Promise.all([import('./replay.js'), loadStyles('replay')]);
  return screen;
});
const loadTakeAlong = lazily(async () => {
  const [screen] = await Promise.all([
    import('./takeAlong.js'),
    loadStyles('takeAlong'),
    // The choices of its dialog are those of the picture to share.
    loadStyles('share'),
  ]);
  return screen;
});

/** Closed meanwhile, there is nothing to open. */
const openWithShown = (open) => (screen) => shown && open(screen)(shown);

dom.slideShowButton.addEventListener('click', () =>
  openOnTap({
    name: 'slideShow',
    load: loadSlideShow,
    open: openWithShown(({ openSlideShow }) => openSlideShow),
  }),
);
dom.replayButton.addEventListener('click', () =>
  openOnTap({
    name: 'replay',
    load: loadReplay,
    open: openWithShown(({ openReplay }) => openReplay),
  }),
);
dom.takeAlongButton.addEventListener('click', () =>
  openOnTap({
    name: 'takeAlong',
    load: loadTakeAlong,
    open: openWithShown(({ openTakeAlong }) => openTakeAlong),
  }),
);

/** The panel closes or has nothing to show yet, or a trip goes back to its plan. @param {HTMLElement} panel */
export function leaveLookBack(panel) {
  if (shown?.panel !== panel) return;
  shown = undefined;
  Object.values(SLOTS).forEach(hideElement);
  announce(LOOK_BACK_LEFT);
}
