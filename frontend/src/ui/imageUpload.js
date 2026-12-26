import * as i18n from './i18n.js';
import { planImageUploads, validateImageBatch } from '../lib/files.js';
import { runWithConcurrency } from '../lib/concurrency.js';
import { xhrUpload } from './uploadRequest.js';
import { state } from './state.js';
import { showElement, hideElement, imageGrid, imageError, photosHostingLink } from './dom.js';
import { getAccessToken, API_BASE } from './api.js';
import { renderPins } from './pins.js';
import {
  createImageTile,
  labelThumbnails,
  renderErrorTile,
  renderRetryableErrorTile,
} from './gallery.js';

const t = i18n.t;

const UPLOAD_CONCURRENCY = 3;
// The first was stored, so a retry would upload it twice; the second fails the same way every time.
const FINAL_FAILURES = ['errors.uploadUnreadable', 'errors.imageUnreadable'];
const SPACE_USED_UP = 'errors.storageLimit';

function createPendingImageTile({ file, onRetry }) {
  const tile = document.createElement('figure');
  const ring = document.createElement('div');
  ring.className = 'image-progress-ring';
  const fileName = document.createElement('p');
  fileName.className = 'image-tile-filename';
  fileName.textContent = file.name;

  const showPending = () => {
    tile.className = 'image-tile image-tile-pending';
    tile.dataset.testid = 'image-tile-pending';
    ring.style.setProperty('--progress', '0');
    tile.replaceChildren(ring, fileName);
  };
  showPending();

  return {
    element: tile,
    showPending,
    setProgress: (percent) => ring.style.setProperty('--progress', String(percent)),
    setError: (message) => renderErrorTile({ tile, message }),
    setRetryableError: (message) =>
      renderRetryableErrorTile({ tile, message, retryLabel: t('detail.retryPhotoAria'), onRetry }),
    setDone: (image) => {
      tile.replaceWith(createImageTile(image));
      labelThumbnails();
    },
  };
}

function showImageError(message) {
  imageError.textContent = message;
  showElement(imageError);
}

// Once for all of them, and readable: a tile has room for little.
function showSpaceUsedUp() {
  showImageError(t(SPACE_USED_UP));
  showElement(photosHostingLink);
}

function hideImageError() {
  hideElement(imageError);
  hideElement(photosHostingLink);
}

async function sendPhoto({ path, file, onProgress }) {
  // Per attempt: a retry minutes later must not reuse an expired token.
  const token = await getAccessToken();
  return xhrUpload({ url: API_BASE + path, file, token, onProgress });
}

function showNewPhoto({ tour, image }) {
  if (tour.images?.some(({ id }) => id === image.id)) return;
  tour.images = [...(tour.images || []), image];
  renderPins();
  if (state.selectedTourId !== tour.id) return;
  imageGrid.appendChild(createImageTile(image));
  labelThumbnails();
}

/**
 * Adds a photo that waited on this device to a ride. Sent again with the same `imageId`, it is there once.
 * Rejects with the key of what the API says, or of what went wrong on the way.
 *
 * @param {{ file: File, tourId: string, imageId: string }} photo
 */
export async function addPhotoToRide({ file, tourId, imageId }) {
  const path = `/api/v1/tours/${tourId}/images?imageId=${imageId}`;
  const image = await sendPhoto({ path, file, onProgress: () => {} });
  // The gallery renders once the detail loads; a tile added before then would be wiped.
  await state.detailLoading;
  const tour = state.tours.find(({ id }) => id === tourId);
  if (tour) showNewPhoto({ tour, image });
}

async function uploadOne({ job, tour }) {
  job.tile.showPending();
  try {
    const image = await sendPhoto({
      path: `/api/v1/tours/${tour.id}/images`,
      file: job.file,
      onProgress: job.tile.setProgress,
    });
    tour.images = [...(tour.images || []), image];
    job.tile.setDone(image);
    renderPins(); // a geotagged photo adds a marker
  } catch (error) {
    if (FINAL_FAILURES.includes(error.message)) job.tile.setError(t(error.message));
    else job.tile.setRetryableError(i18n.tApi(error.message));
    if (error.message === SPACE_USED_UP && state.selectedTourId === tour.id) showSpaceUsedUp();
  }
}

function queueUploads({ files, tour }) {
  const jobs = [];
  // A retry may follow the deletion that made room: what is said about space is asked anew.
  const retry = (job) => {
    hideImageError();
    return uploadOne({ job, tour });
  };
  for (const { file, problems } of planImageUploads({
    files,
    existingCount: tour.images?.length || 0,
  })) {
    const job = { file };
    job.tile = createPendingImageTile({ file, onRetry: () => retry(job) });
    imageGrid.appendChild(job.tile.element);
    const [problem] = problems;
    if (problem) job.tile.setError(t(problem.key, problem.params));
    else jobs.push(job);
  }
  return jobs;
}

export async function uploadImages(files) {
  hideImageError();
  const tourId = state.selectedTourId;
  if (!tourId || files.length === 0) return;
  // The gallery renders once the detail loads; tiles added before then would be wiped.
  await state.detailLoading;
  const tour = state.tours.find((candidate) => candidate.id === tourId);
  if (state.selectedTourId !== tourId || !tour) return;

  const [batchProblem] = validateImageBatch(files);
  if (batchProblem) {
    showImageError(t(batchProblem.key, batchProblem.params));
    return;
  }

  const jobs = queueUploads({ files, tour });
  await runWithConcurrency({
    items: jobs,
    limit: UPLOAD_CONCURRENCY,
    worker: (job) => uploadOne({ job, tour }),
  });
}
