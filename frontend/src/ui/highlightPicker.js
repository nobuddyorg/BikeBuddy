// The dialog with all photos of a collection: which of them are highlights.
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

const closeHighlightPicker = () => closeModal(dom.highlightModal);

function showChosen({ button, isChosen }) {
  button.setAttribute('aria-pressed', String(isChosen));
  button
    .querySelector('use')
    .setAttribute('href', `icons.svg#${isChosen ? 'star-filled' : 'star'}`);
}

function createChoice({ photo, name, colour, actions }) {
  const button = createPhotoButton({ photo, name, colour });
  button.dataset.testid = 'highlight-photo';
  const mark = createIcon('star');
  mark.setAttribute('class', 'highlight-mark');
  button.append(mark);
  showChosen({ button, isChosen: actions.isChosen(photo) });
  button.addEventListener('click', () => {
    actions.toggleStar(photo);
    showChosen({ button, isChosen: actions.isChosen(photo) });
  });
  return button;
}

function createPhotos({ entry, tour, colour, actions }) {
  const view = viewOf(entry);
  return tour.images.map(({ id: imageId }) => {
    const reference = { tourId: tour.id, imageId };
    const photo = entry.pictures.get(photoKey(reference)) ?? reference;
    const item = document.createElement('li');
    item.append(createChoice({ photo, name: photoName(view, reference), colour, actions }));
    return item;
  });
}

function createTour({ entry, ride: { tour, number, colour }, actions }) {
  const heading = document.createElement('h3');
  heading.className = 'highlight-tour-name';
  heading.textContent = `${t('collection.tourNumber', { number })} · ${tour.name}`;
  const list = document.createElement('ul');
  list.className = 'collection-highlight-list';
  list.append(...createPhotos({ entry, tour, colour, actions }));
  const section = document.createElement('section');
  section.append(heading, list);
  return { section, list, tour, colour };
}

const hasEveryLink = (entry, { id: tourId, images }) =>
  images.every(({ id: imageId }) => entry.pictures.get(photoKey({ tourId, imageId }))?.thumbUrl);

/** Puts the photos in once their links are there; the button that has the focus keeps it. */
async function readLinks({ entry, list, tour, colour, actions }) {
  if (hasEveryLink(entry, tour) || !(await learnTourPictures(entry, tour.id))) return;
  const focused = [...list.querySelectorAll('button')].indexOf(document.activeElement);
  list.replaceChildren(...createPhotos({ entry, tour, colour, actions }));
  if (focused !== -1) list.querySelectorAll('button')[focused]?.focus({ preventScroll: true });
}

let watching;

function readWhenSeen({ entry, actions, tours }) {
  watching?.disconnect();
  watching = new IntersectionObserver(
    (seen) => {
      for (const { isIntersecting, target } of seen) {
        if (!isIntersecting) continue;
        watching.unobserve(target);
        const shown = tours.find(({ section }) => section === target);
        readLinks({ entry, actions, ...shown });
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

/** @param {{ collectionId: string }} choice a collection that is held; each star saves by itself */
export function openHighlightPicker({ collectionId }) {
  const entry = heldCollection(collectionId);
  shownId = collectionId;
  sayWhatIsNotSaved();
  const actions = photoActions(collectionId);
  const withPhotos = viewOf(entry).rides.filter(({ tour }) => tour.images.length > 0);
  const tours = withPhotos.map((ride) => createTour({ entry, ride, actions }));
  dom.highlightTours.replaceChildren(...tours.map(({ section }) => section));
  setVisible(dom.highlightNone, tours.length === 0);
  setVisible(dom.highlightHint, tours.length > 0);
  openModal(dom.highlightModal);
  readWhenSeen({ entry, actions, tours });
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
