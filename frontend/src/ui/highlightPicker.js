// The dialog with all photos of a collection or a trip: which of them are highlights, or which one is the cover.
import { photoKey } from '../lib/collectionView.js';
import * as i18n from './i18n.js';
import * as dom from './collectionDom.js';
import { createIcon, isHidden, setVisible } from './dom.js';
import { closeModal, openModal, wireModalClose } from './modal.js';
import { createPhotoButton, photoName } from './collectionHighlights.js';
import { learnTourPictures, ownCoverOf, photoActions } from './collectionPhotos.js';
import { heldCollection, viewOf, whenCollectionChanges } from './collectionSaving.js';
import { renderOwnCover } from './ownCover.js';

const t = i18n.t;

// Links are read a tour at a time, when its photos are about to be seen.
const READ_AHEAD = '300px';

let shownId = '';

/**
 * @typedef {{ titleKey: string, mark: string, hasHint: boolean, isChosen: (photo: object) => boolean, choose: (photo: object) => void }} Purpose
 *   what a tap on a photo does; `mark` is the icon on a chosen one
 */

/**
 * @typedef {{
 *   rides: { tour: { id: string, images: { id: string }[] }, heading: string, colour: string }[],
 *   photoOf: (reference: object) => object, nameOf: (reference: object) => string,
 *   readLinks: (tour: object) => Promise<boolean>,
 * }} Source where the photos are from, those rides that have some; `photoOf` a photo with its links once these
 *   are there, and `readLinks` whether they came
 */

export const closePhotoChoice = () => closeModal(dom.highlightModal);

const showChosen = ({ button, photo, purpose: { isChosen } }) =>
  button.setAttribute('aria-pressed', String(isChosen(photo)));

/** @param {{ photo: object, name: string, colour: string, purpose: Purpose }} choice */
function createChoice({ photo, name, colour, purpose }) {
  const button = createPhotoButton({ photo, name, colour });
  button.dataset.testid = 'highlight-photo';
  const mark = createIcon(purpose.mark);
  mark.setAttribute('class', 'highlight-mark');
  mark.dataset.testid = 'highlight-mark';
  button.append(mark);
  showChosen({ button, photo, purpose });
  button.addEventListener('click', () => {
    purpose.choose(photo);
    showChosen({ button, photo, purpose });
  });
  return button;
}

function createPhotos({ source, tour, colour, purpose }) {
  return tour.images.map(({ id: imageId }) => {
    const reference = { tourId: tour.id, imageId };
    const photo = source.photoOf(reference);
    const item = document.createElement('li');
    item.append(createChoice({ photo, name: source.nameOf(reference), colour, purpose }));
    return item;
  });
}

function createTour({ source, ride: { tour, heading: text, colour }, purpose }) {
  const heading = document.createElement('h3');
  heading.className = 'highlight-tour-name';
  heading.textContent = text;
  const list = document.createElement('ul');
  list.className = 'collection-highlight-list';
  list.append(...createPhotos({ source, tour, colour, purpose }));
  const section = document.createElement('section');
  section.append(heading, list);
  return { section, list, tour, colour };
}

const hasEveryLink = (source, { id: tourId, images }) =>
  images.every(({ id: imageId }) => source.photoOf({ tourId, imageId }).thumbUrl);

/** Puts the photos in once their links are there; the button that has the focus keeps it. */
async function readLinks({ source, list, tour, colour, purpose }) {
  if (hasEveryLink(source, tour) || !(await source.readLinks(tour))) return;
  const focused = [...list.querySelectorAll('button')].indexOf(document.activeElement);
  list.replaceChildren(...createPhotos({ source, tour, colour, purpose }));
  if (focused !== -1) list.querySelectorAll('button')[focused]?.focus({ preventScroll: true });
}

let watching;

function readWhenSeen({ source, purpose, tours }) {
  watching?.disconnect();
  watching = new IntersectionObserver(
    (seen) => {
      for (const { isIntersecting, target } of seen) {
        if (!isIntersecting) continue;
        watching.unobserve(target);
        const shown = tours.find(({ section }) => section === target);
        readLinks({ source, purpose, ...shown });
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

/**
 * @param {{ heldId: string, source: Source, purpose: Purpose, ownCover?: import('./ownCover.js').OwnCover }} choice
 *   `heldId` of the collection or trip; `ownCover` where a picture of the rider's own can be chosen as well
 */
export function openPhotoChoice({ heldId, source, purpose, ownCover }) {
  shownId = heldId;
  sayWhatIsNotSaved();
  dom.highlightTitle.textContent = t(purpose.titleKey);
  const tours = source.rides.map((ride) => createTour({ source, ride, purpose }));
  dom.highlightTours.replaceChildren(...tours.map(({ section }) => section));
  renderOwnCover(ownCover);
  setVisible(dom.highlightNone, tours.length === 0 && !ownCover);
  setVisible(dom.highlightHint, purpose.hasHint && tours.length > 0);
  openModal(dom.highlightModal);
  readWhenSeen({ source, purpose, tours });
}

/** @returns {Source} */
function photosOfCollection(collectionId) {
  const entry = heldCollection(collectionId);
  return {
    rides: viewOf(entry)
      .rides.filter(({ tour }) => tour.images.length > 0)
      .map(({ tour, number, colour }) => ({
        tour,
        heading: `${t('collection.tourNumber', { number })} · ${tour.name}`,
        colour,
      })),
    photoOf: (reference) => entry.pictures.get(photoKey(reference)) ?? reference,
    nameOf: (reference) => photoName(viewOf(entry), reference),
    readLinks: (tour) => learnTourPictures(entry, tour.id),
  };
}

/** Each star saves by itself. @param {{ collectionId: string }} choice */
export function openHighlightPicker({ collectionId }) {
  const { isChosen, toggleStar: choose } = photoActions(collectionId);
  openPhotoChoice({
    heldId: collectionId,
    source: photosOfCollection(collectionId),
    purpose: {
      titleKey: 'memory.highlights',
      mark: 'star-filled',
      hasHint: true,
      isChosen,
      choose,
    },
  });
}

/** Closes with the choice. @param {{ collectionId: string }} choice */
export function openCoverPicker({ collectionId }) {
  const { isCover: isChosen, useAsCover } = photoActions(collectionId);
  const choose = async (photo) => {
    await useAsCover(photo);
    closePhotoChoice();
  };
  openPhotoChoice({
    heldId: collectionId,
    source: photosOfCollection(collectionId),
    ownCover: ownCoverOf(collectionId),
    purpose: {
      titleKey: 'memory.cover',
      mark: 'done',
      hasHint: false,
      isChosen,
      choose,
    },
  });
}

whenCollectionChanges((collectionId) => {
  const isShown = collectionId === shownId && !isHidden(dom.highlightModal);
  if (isShown && heldCollection(collectionId)) sayWhatIsNotSaved();
});
wireModalClose({
  modal: dom.highlightModal,
  closeButton: dom.closeHighlightsButton,
  onClose: closePhotoChoice,
});
