import { isVerticalIntent } from '../lib/gestures.js';
import { clampIndex, imagesOfTour, wrapIndex } from '../lib/images.js';
import * as i18n from './i18n.js';
import {
  showElement,
  hideElement,
  setVisible,
  lightboxModal,
  lightboxStage,
  lightboxImage,
  lightboxError,
  lightboxCounter,
  lightboxNavbar,
  lightboxDeleteButton,
  closeLightboxButton,
} from './dom.js';
import * as memoryDom from './collectionDom.js';
import { openModal, closeModal } from './modal.js';
import { scheduleImageRemoval } from './photoRemoval.js';
import { refreshSelectedTourImages } from './tourData.js';
import { createClickGuard } from './clickGuard.js';
import { announce, GALLERY_CHANGED } from './events.js';

const t = i18n.t;

const SWIPE_THRESHOLD_PX = 50;

// Photos carry their tourId: a pin opened on the full map can show several tours' photos.
let photos = [];
let currentIndex = 0;
// Set while the photos are a collection's: it can only choose among them, never delete one.
let memory;
// Set while they are a slide show: a tap goes on to the next one, and none can be changed.
let renewSlides;
let hasDeleted = false;

const currentPhoto = () => photos[currentIndex];

function renderLightbox() {
  const photo = currentPhoto();
  if (!photo) return;
  hideElement(lightboxError);
  showElement(lightboxImage);
  lightboxImage.src = photo.url;
  lightboxCounter.textContent = t('lightbox.counter', {
    current: currentIndex + 1,
    total: photos.length,
  });
  for (const part of [lightboxNavbar, lightboxCounter]) setVisible(part, photos.length > 1);
  setVisible(lightboxDeleteButton, Boolean(photo.tourId) && !memory && !renewSlides);
  setVisible(memoryDom.lightboxMemory, Boolean(memory));
  if (memory) renderMemory(photo);
  // Ready by the time of the next tap.
  if (renewSlides) new Image().src = photos[nextIndex(1)].url;
}

function renderMemory(photo) {
  const isChosen = memory.isChosen(photo);
  const isCover = memory.isCover(photo);
  memoryDom.lightboxStarButton.setAttribute('aria-pressed', String(isChosen));
  memoryDom.lightboxStarButton.title = t(isChosen ? 'memory.unstar' : 'memory.star');
  memoryDom.lightboxStarIcon.setAttribute('href', `icons.svg#${isChosen ? 'star-filled' : 'star'}`);
  memoryDom.lightboxCoverLabel.textContent = t(isCover ? 'memory.cover' : 'memory.useAsCover');
  // `disabled` would take the focus off the button just pressed.
  memoryDom.lightboxCoverButton.setAttribute('aria-disabled', String(isCover));
}

const nextIndex = (offset) =>
  wrapIndex({ index: currentIndex, step: offset, length: photos.length });

function step(offset) {
  if (photos.length === 0) return;
  currentIndex = nextIndex(offset);
  renderLightbox();
}

export const showPreviousPhoto = () => step(-1);
export const showNextPhoto = () => step(1);

/**
 * @typedef {{
 *   isChosen: (photo: object) => boolean,
 *   isCover: (photo: object) => boolean,
 *   toggleStar: (photo: object) => void,
 *   useAsCover: (photo: object) => Promise<void>,
 *   dismiss: (photo: object) => void,
 *   refresh: (photos: object[], shown: object) => Promise<object[]>,
 * }} Memory what a collection does with its photos; `refresh` answers them all, `shown` with a new link
 */

function open() {
  lightboxModal.classList.toggle('slide-show', renewSlides !== undefined);
  renderLightbox();
  openModal(lightboxModal, closeLightbox);
  // Not on the bin, which deletes at once.
  closeLightboxButton.focus();
}

/** @param {object[]} images @param {number} index @param {Memory} [fromCollection] */
export function openLightbox(images, index, fromCollection) {
  memory = fromCollection;
  photos = images;
  currentIndex = index;
  open();
}

/** @param {{ photos: object[], index: number, renew: Memory['refresh'] }} slides */
export function openSlides(slides) {
  ({ photos, index: currentIndex, renew: renewSlides } = slides);
  open();
}

export function closeLightbox() {
  closeModal(lightboxModal);
  // Only now: until then the tiles are what gets the focus back.
  if (hasDeleted) announce(GALLERY_CHANGED);
  hasDeleted = false;
  lightboxImage.src = '';
  photos = [];
  memory = undefined;
  renewSlides = undefined;
}

async function refreshPhotos() {
  if (memory) return memory.refresh(photos, currentPhoto());
  if (renewSlides) return renewSlides(photos, currentPhoto());
  const tour = await refreshSelectedTourImages();
  if (!tour) return [];
  announce(GALLERY_CHANGED);
  return imagesOfTour(tour);
}

export async function retryLightboxImage() {
  const refreshed = await refreshPhotos();
  // Closed meanwhile, or without an answer.
  if (refreshed.length === 0 || photos.length === 0) return;
  photos = refreshed;
  currentIndex = clampIndex(currentIndex, photos.length);
  renderLightbox();
}

/** Undone while the others are still on screen, it is shown again. */
function deleteCurrentPhoto() {
  const [photo, index, shown] = [currentPhoto(), currentIndex, photos];
  if (!photo) return;
  scheduleImageRemoval(photo, photo.tourId, () => {
    if (photos !== shown) return;
    photos.splice(index, 0, photo);
    currentIndex = index;
    renderLightbox();
  });
  hasDeleted = true;
  leaveOutCurrentPhoto();
}

function leaveOutCurrentPhoto() {
  photos.splice(currentIndex, 1);
  if (photos.length === 0) {
    closeLightbox();
    return;
  }
  currentIndex = clampIndex(currentIndex, photos.length);
  renderLightbox();
}

// The guard keeps a swipe's trailing synthetic click from closing the lightbox.
function bindSwipe() {
  const guardAgainstGhostClick = createClickGuard({ scope: lightboxStage });
  let start;
  let swiping = false;

  lightboxStage.addEventListener('pointerdown', (event) => {
    if (event.pointerType !== 'touch') return;
    start = { x: event.clientX, y: event.clientY };
    swiping = false;
  });

  lightboxStage.addEventListener('pointermove', (event) => {
    if (!start) return;
    const dx = event.clientX - start.x;
    const dy = event.clientY - start.y;
    if (!swiping && isVerticalIntent({ dx, dy })) {
      start = undefined; // a vertical drag belongs to the browser
      return;
    }
    swiping = true;
  });

  lightboxStage.addEventListener('pointerup', (event) => {
    const dx = swiping ? event.clientX - start.x : 0;
    start = undefined;
    swiping = false;
    if (Math.abs(dx) < SWIPE_THRESHOLD_PX) return;
    guardAgainstGhostClick();
    step(dx > 0 ? -1 : 1);
  });
}

// A SAS URL can expire while the lightbox is open (see sasCache.js).
lightboxImage.addEventListener('error', () => {
  hideElement(lightboxImage);
  showElement(lightboxError);
});

bindSwipe();

// Overlay clicks close the dialog elsewhere, but the photo covers the overlay here.
lightboxImage.addEventListener('click', () => {
  if (!renewSlides) closeLightbox();
});
lightboxStage.addEventListener('click', ({ target }) => {
  if (renewSlides && !lightboxError.contains(target)) step(1);
});
lightboxDeleteButton.addEventListener('click', deleteCurrentPhoto);

memoryDom.lightboxStarButton.addEventListener('click', () => {
  memory.toggleStar(currentPhoto());
  renderLightbox();
});
memoryDom.lightboxCoverButton.addEventListener('click', async () => {
  if (memory.isCover(currentPhoto())) return;
  const shownFor = memory;
  await memory.useAsCover(currentPhoto());
  if (memory === shownFor) renderLightbox();
});
memoryDom.lightboxDismissButton.addEventListener('click', () => {
  memory.dismiss(currentPhoto());
  leaveOutCurrentPhoto();
});
