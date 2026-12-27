// The dialog with all photos of a collection: which of them are highlights, or which one is the cover.
import { photoKey } from '../lib/collectionView.js';
import * as i18n from './i18n.js';
import * as dom from './collectionDom.js';
import { createIcon, isHidden, setVisible } from './dom.js';
import { closeModal, openModal, wireModalClose } from './modal.js';
import { createPhotoButton, photoName } from './collectionHighlights.js';
import { learnTourPictures, photoActions } from './collectionPhotos.js';
import { heldCollection, viewOf, whenCollectionChanges } from './collectionSaving.js';

const t = i18n.t;

// Links are read a tour at a time, when its photos are about to be seen.
const READ_AHEAD = '300px';

let shownId = '';

/**
 * @typedef {{ titleKey: string, marks: { on: string, off: string }, hasHint: boolean, isChosen: (photo: object) => boolean, choose: (photo: object) => void }} Purpose
 *   what a tap on a photo does; `marks` are icons
 */

const closeHighlightPicker = () => closeModal(dom.highlightModal);

function showChosen({ button, photo, purpose: { isChosen, marks } }) {
  const isOn = isChosen(photo);
  button.setAttribute('aria-pressed', String(isOn));
  button.querySelector('use').setAttribute('href', `icons.svg#${isOn ? marks.on : marks.off}`);
}

/** @param {{ photo: object, name: string, colour: string, purpose: Purpose }} choice */
function createChoice({ photo, name, colour, purpose }) {
  const button = createPhotoButton({ photo, name, colour });
  button.dataset.testid = 'highlight-photo';
  const mark = createIcon(purpose.marks.off);
  mark.setAttribute('class', 'highlight-mark');
  button.append(mark);
  showChosen({ button, photo, purpose });
  button.addEventListener('click', () => {
    purpose.choose(photo);
    showChosen({ button, photo, purpose });
  });
  return button;
}

function createPhotos({ entry, tour, colour, purpose }) {
  const view = viewOf(entry);
  return tour.images.map(({ id: imageId }) => {
    const reference = { tourId: tour.id, imageId };
    const photo = entry.pictures.get(photoKey(reference)) ?? reference;
    const item = document.createElement('li');
    item.append(createChoice({ photo, name: photoName(view, reference), colour, purpose }));
    return item;
  });
}

function createTour({ entry, ride: { tour, number, colour }, purpose }) {
  const heading = document.createElement('h3');
  heading.className = 'highlight-tour-name';
  heading.textContent = `${t('collection.tourNumber', { number })} · ${tour.name}`;
  const list = document.createElement('ul');
  list.className = 'collection-highlight-list';
  list.append(...createPhotos({ entry, tour, colour, purpose }));
  const section = document.createElement('section');
  section.append(heading, list);
  return { section, list, tour, colour };
}

const hasEveryLink = (entry, { id: tourId, images }) =>
  images.every(({ id: imageId }) => entry.pictures.get(photoKey({ tourId, imageId }))?.thumbUrl);

/** Puts the photos in once their links are there; the button that has the focus keeps it. */
async function readLinks({ entry, list, tour, colour, purpose }) {
  if (hasEveryLink(entry, tour) || !(await learnTourPictures(entry, tour.id))) return;
  const focused = [...list.querySelectorAll('button')].indexOf(document.activeElement);
  list.replaceChildren(...createPhotos({ entry, tour, colour, purpose }));
  if (focused !== -1) list.querySelectorAll('button')[focused]?.focus({ preventScroll: true });
}

let watching;

function readWhenSeen({ entry, purpose, tours }) {
  watching?.disconnect();
  watching = new IntersectionObserver(
    (seen) => {
      for (const { isIntersecting, target } of seen) {
        if (!isIntersecting) continue;
        watching.unobserve(target);
        const shown = tours.find(({ section }) => section === target);
        readLinks({ entry, purpose, ...shown });
      }
    },
    { root: dom.highlightTours, rootMargin: READ_AHEAD },
  );
  tours.forEach(({ section }) => watching.observe(section));
}

function sayWhatIsNotSaved() {
  const { state: saving, problem } = heldCollection(shownId).queue.status();
  const texts = { retrying: t('collection.notSaved'), refused: problem };
  dom.highlightStatus.textContent = texts[saving] ?? '';
}

/** @param {string} collectionId one that is held @param {Purpose} purpose */
function openPicker(collectionId, purpose) {
  const entry = heldCollection(collectionId);
  shownId = collectionId;
  sayWhatIsNotSaved();
  dom.highlightTitle.textContent = t(purpose.titleKey);
  const withPhotos = viewOf(entry).rides.filter(({ tour }) => tour.images.length > 0);
  const tours = withPhotos.map((ride) => createTour({ entry, ride, purpose }));
  dom.highlightTours.replaceChildren(...tours.map(({ section }) => section));
  setVisible(dom.highlightNone, tours.length === 0);
  setVisible(dom.highlightHint, purpose.hasHint && tours.length > 0);
  openModal(dom.highlightModal);
  readWhenSeen({ entry, purpose, tours });
}

/** Each star saves by itself. @param {{ collectionId: string }} choice */
export function openHighlightPicker({ collectionId }) {
  const { isChosen, toggleStar: choose } = photoActions(collectionId);
  const marks = { on: 'star-filled', off: 'star' };
  openPicker(collectionId, {
    ...{ titleKey: 'memory.highlights', marks, hasHint: true },
    ...{ isChosen, choose },
  });
}

/** Closes with the choice. @param {{ collectionId: string }} choice */
export function openCoverPicker({ collectionId }) {
  const { isCover: isChosen, useAsCover } = photoActions(collectionId);
  const choose = (photo) => {
    useAsCover(photo);
    closeHighlightPicker();
  };
  // Only the chosen one has a mark in its circle.
  const marks = { on: 'done', off: '' };
  openPicker(collectionId, {
    ...{ titleKey: 'memory.cover', marks, hasHint: false },
    ...{ isChosen, choose },
  });
}

whenCollectionChanges((collectionId) => {
  const isShown = collectionId === shownId && !isHidden(dom.highlightModal);
  if (isShown && heldCollection(collectionId)) sayWhatIsNotSaved();
});
wireModalClose({
  modal: dom.highlightModal,
  closeButton: dom.closeHighlightsButton,
  onClose: closeHighlightPicker,
});
