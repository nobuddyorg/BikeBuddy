// The best photos of an open collection.
import { panelPhotos, photoKey } from '../lib/collectionView.js';
import * as i18n from './i18n.js';
import { createIcon, setVisible } from './dom.js';
import * as dom from './collectionDom.js';
import { openCollectionPhotos, photoActions } from './collectionPhotos.js';

const t = i18n.t;

// Two rows; with fewer stars, suggestions fill them up.
const TILES = 6;

/** @param {{ tours: object[] }} view @param {{ tourId: string, imageId: string }} photo */
export function photoName({ tours }, { tourId, imageId }) {
  const { name, images } = tours.find(({ id }) => id === tourId);
  const number = images.findIndex(({ id }) => id === imageId) + 1;
  return t('memory.photoAria', { number, name });
}

function createThumbnail({ url, thumbUrl }) {
  const image = document.createElement('img');
  image.className = 'image-thumb';
  image.alt = '';
  image.loading = 'lazy';
  image.src = thumbUrl ?? url;
  image.addEventListener('error', () => {
    // Photos older than thumbnails have a signed thumbUrl to a missing blob.
    if (image.getAttribute('src') === url) image.remove();
    else image.src = url;
  });
  return image;
}

/** A photo as a button; the colour of its ride stays where the photo is gone. */
export function createPhotoButton({ photo, name, colour }) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'image-open collection-photo';
  button.style.backgroundColor = colour;
  button.setAttribute('aria-label', name);
  if (photo.url) button.append(createThumbnail(photo));
  return button;
}

function createStar({ photo, name, onPress }) {
  const star = document.createElement('button');
  star.type = 'button';
  star.className = 'highlight-star';
  star.dataset.testid = 'highlight-star';
  star.dataset.photo = photoKey(photo);
  star.setAttribute('aria-pressed', String(photo.isChosen));
  star.setAttribute('aria-label', `${t('memory.star')}: ${name}`);
  star.title = t(photo.isChosen ? 'memory.unstar' : 'memory.star');
  star.append(createIcon(photo.isChosen ? 'star-filled' : 'star'));
  star.addEventListener('click', onPress);
  return star;
}

let builtFrom = '';

/** @param {{ collectionId: string, view: ReturnType<import('./collectionSaving.js').viewOf> }} shown */
export function renderHighlights({ collectionId, view }) {
  const { tours, rides, highlights } = view;
  setVisible(
    dom.collectionHighlights,
    tours.some(({ images }) => images.length > 0),
  );
  const photos = panelPhotos({ highlights, tours, atLeast: TILES });
  const names = photos.map((photo) => photoName(view, photo));
  // Another collection may show the very same photos, whose stars are then its own.
  const key = JSON.stringify([collectionId, photos, names]);
  if (key === builtFrom) return;
  builtFrom = key;
  const actions = photoActions(collectionId);
  const { activeElement } = document;
  const focusedPhoto = dom.collectionHighlightList.contains(activeElement)
    ? activeElement.dataset.photo
    : '';
  const tiles = photos.map((photo, index) => {
    const { colour } = rides.find(({ tour }) => tour.id === photo.tourId);
    const open = createPhotoButton({ photo, name: names[index], colour });
    open.dataset.testid = 'collection-photo';
    open.addEventListener('click', () => openCollectionPhotos(photos, index));
    const star = createStar({
      photo,
      name: names[index],
      onPress: () => actions.toggleStar(photo),
    });
    const tile = document.createElement('li');
    tile.className = 'collection-highlight';
    tile.dataset.testid = 'collection-highlight';
    tile.append(open, star);
    return tile;
  });
  dom.collectionHighlightList.replaceChildren(...tiles);
  if (focusedPhoto) {
    const star = tiles.find((tile) => tile.lastChild.dataset.photo === focusedPhoto);
    (star?.lastChild ?? dom.chooseHighlightsButton).focus({ preventScroll: true });
  }
}
