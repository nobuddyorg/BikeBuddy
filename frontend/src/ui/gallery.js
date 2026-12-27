import { imagesOfTour, indexOfImage } from '../lib/images.js';
import * as i18n from './i18n.js';
import { state } from './state.js';
import {
  addPhotosButton,
  createIcon,
  hideElement,
  imageGrid,
  imageError,
  imageDropzone,
  photosHostingLink,
} from './dom.js';
import { openLightbox } from './lightbox.js';
import { scheduleImageRemoval } from './photoRemoval.js';
import { refreshSelectedTourImages } from './tourData.js';

const t = i18n.t;

/** Each tile of a photo that is not stored yet, by the id of its tour: also while another tour is open. */
const unstoredTiles = new Map();

export function addUnstoredTile({ tile, tourId }) {
  unstoredTiles.set(tile, tourId);
  imageGrid.append(tile);
}

export const forgetUnstoredTile = (tile) => unstoredTiles.delete(tile);

export function resetImageSection() {
  imageGrid.innerHTML = '';
  hideElement(imageError);
  hideElement(photosHostingLink);
  imageDropzone.classList.remove('dragover');
}

function createIconButton({ className, testId, label, glyph, onClick }) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = className;
  if (testId) button.dataset.testid = testId;
  button.setAttribute('aria-label', label);
  button.append(glyph);
  button.addEventListener('click', onClick);
  return button;
}

function openInLightbox(image) {
  const tour = state.tours.find((candidate) => candidate.id === state.selectedTourId);
  const images = tour ? imagesOfTour(tour) : [];
  openLightbox(images, indexOfImage(images, image.id));
}

// Photos older than thumbnails have a signed thumbUrl to a missing blob: try the full image once.
function handleThumbnailErrors({ thumbnail, tile, image }) {
  let triedFullImage = !image.thumbUrl;
  thumbnail.addEventListener('error', () => {
    if (!triedFullImage) {
      triedFullImage = true;
      thumbnail.src = image.url;
      return;
    }
    renderRetryableErrorTile({
      tile,
      message: t('detail.photoLoadError'),
      retryLabel: t('detail.retryLoadAria'),
      onRetry: retryTourImages,
    });
  });
}

const photoOpeners = () => [...imageGrid.querySelectorAll('.image-open')];

// Each photo's own name ("Photo 3 of 7"), renumbered whenever tiles come or go.
export function labelThumbnails() {
  const openers = photoOpeners();
  openers.forEach((opener, index) => {
    opener.setAttribute(
      'aria-label',
      t('detail.photoAria', { current: index + 1, total: openers.length }),
    );
  });
}

// A button around the image, so the keyboard reaches the lightbox too; the button carries the name.
function createOpener(image) {
  const opener = document.createElement('button');
  opener.type = 'button';
  opener.className = 'image-open';
  opener.dataset.testid = 'image-open';
  opener.addEventListener('click', () => openInLightbox(image));
  return opener;
}

// The photo at that place, else the last one, else where new ones are added.
function focusPhotoAt(index) {
  const openers = photoOpeners();
  const adder = [addPhotosButton, imageDropzone].find(({ offsetParent }) => offsetParent !== null);
  (openers[index] ?? openers.at(-1) ?? adder)?.focus();
}

function deleteTile({ image, tile, opener }) {
  const index = photoOpeners().indexOf(opener);
  tile.remove();
  scheduleImageRemoval(image, state.selectedTourId);
  labelThumbnails();
  focusPhotoAt(index);
}

export function createImageTile(image) {
  const tile = document.createElement('figure');
  tile.className = 'image-tile';

  const thumbnail = document.createElement('img');
  thumbnail.className = 'image-thumb';
  thumbnail.dataset.testid = 'image-thumb';
  thumbnail.src = image.thumbUrl || image.url;
  thumbnail.alt = '';
  thumbnail.loading = 'lazy';
  thumbnail.addEventListener('load', () => thumbnail.classList.add('is-loaded'));
  handleThumbnailErrors({ thumbnail, tile, image });
  const opener = createOpener(image);
  opener.appendChild(thumbnail);

  const deleteButton = createIconButton({
    className: 'image-delete',
    testId: 'image-delete',
    label: t('detail.deletePhotoAria'),
    glyph: createIcon('close'),
    onClick: (event) => {
      event.stopPropagation();
      deleteTile({ image, tile, opener });
    },
  });

  tile.append(opener, deleteButton);
  return tile;
}

export function renderErrorTile({ tile, message, role = 'paragraph' }) {
  tile.className = 'image-tile image-tile-error';
  tile.dataset.testid = 'image-tile-error';
  tile.innerHTML = '';

  const messageElement = document.createElement('p');
  messageElement.className = 'image-tile-error-message';
  messageElement.setAttribute('role', role);

  const actions = document.createElement('div');
  actions.className = 'image-tile-actions';
  actions.append(
    createIconButton({
      className: 'image-tile-dismiss',
      testId: 'image-tile-dismiss',
      label: t('detail.dismissPhotoAria'),
      glyph: createIcon('close'),
      onClick: () => {
        forgetUnstoredTile(tile);
        tile.remove();
      },
    }),
  );

  tile.append(messageElement, actions);
  // A screen reader hears what changes in an alert that is there already.
  messageElement.textContent = message;
  labelThumbnails();
}

export function renderRetryableErrorTile({ tile, message, role, retryLabel, onRetry }) {
  renderErrorTile({ tile, message, role });
  tile.querySelector('.image-tile-actions').prepend(
    createIconButton({
      className: 'image-tile-retry',
      testId: 'image-tile-retry',
      label: retryLabel,
      glyph: '↻',
      onClick: onRetry,
    }),
  );
}

// One expired SAS URL means they all are, so every tile is refetched.
async function retryTourImages() {
  const tour = await refreshSelectedTourImages();
  if (tour) renderGallery(tour);
}

export function renderGallery(tour) {
  const focusedIndex = [...imageGrid.children].findIndex((tile) =>
    tile.contains(document.activeElement),
  );
  imageGrid.innerHTML = '';
  (tour.images || []).forEach((image) => imageGrid.appendChild(createImageTile(image)));
  unstoredTiles.forEach((tourId, tile) => tourId === tour.id && imageGrid.append(tile));
  labelThumbnails();
  if (focusedIndex !== -1) focusPhotoAt(focusedIndex);
}
