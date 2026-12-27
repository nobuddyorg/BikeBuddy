import * as i18n from './i18n.js';
import { planImageUploads, validateImageBatch } from '../lib/files.js';
import { withImageRestored } from '../lib/images.js';
import { runWithConcurrency } from '../lib/concurrency.js';
import { xhrUpload } from './uploadRequest.js';
import { state } from './state.js';
import { showElement, hideElement, imageGrid, imageError, photosHostingLink } from './dom.js';
import { getAccessToken, API_BASE } from './api.js';
import { renderPins } from './pins.js';
import { toast } from './toast.js';
import {
  addUnstoredTile,
  createImageTile,
  forgetUnstoredTile,
  labelThumbnails,
  renderErrorTile,
  renderRetryableErrorTile,
} from './gallery.js';

const t = i18n.t;

const UPLOAD_CONCURRENCY = 3;
// Fails the same way every time.
const PHOTO_UNREADABLE = 'errors.imageUnreadable';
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
    setError: (message) => renderErrorTile({ tile, message, role: 'alert' }),
    setRetryableError: ({ message, role }) =>
      renderRetryableErrorTile({
        tile,
        message,
        role,
        onRetry,
        retryLabel: t('detail.retryPhotoAria'),
      }),
    setDone: (...newTiles) => {
      forgetUnstoredTile(tile);
      tile.replaceWith(...newTiles);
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

// Sent again with the same `imageId`, a photo is there once.
async function sendPhoto({ tourId, imageId, file, onProgress }) {
  // Per attempt: a retry minutes later must not reuse an expired token.
  const token = await getAccessToken();
  const url = `${API_BASE}/api/v1/tours/${tourId}/images?imageId=${imageId}`;
  return xhrUpload({ url, file, token, onProgress });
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
 * Adds a photo that waited on this device to a ride.
 * Rejects with the key of what the API says, or of what went wrong on the way.
 *
 * @param {{ file: File, tourId: string, imageId: string }} photo
 */
export async function addPhotoToRide({ file, tourId, imageId }) {
  const image = await sendPhoto({ tourId, imageId, file, onProgress: () => {} });
  // The gallery renders once the detail loads; a tile added before then would be wiped.
  await state.detailLoading;
  const tour = state.tours.find(({ id }) => id === tourId);
  if (tour) showNewPhoto({ tour, image });
}

// On its tile, which is back with its tour; what is out of sight is said in a toast as well.
function showUploadFailure({ job, tour, problem }) {
  const message = i18n.tApi(problem);
  const isSpaceUsedUp = problem === SPACE_USED_UP;
  if (problem === PHOTO_UNREADABLE) job.tile.setError(message);
  // Of the space, showSpaceUsedUp is what a screen reader hears.
  else job.tile.setRetryableError({ message, role: isSpaceUsedUp ? undefined : 'alert' });
  if (state.selectedTourId === tour.id) {
    if (isSpaceUsedUp) showSpaceUsedUp();
  } else if (state.user) {
    toast(t('toast.problemWith', { name: job.file.name, problem: message }), { type: 'error' });
  }
}

async function uploadOne({ job, tour }) {
  job.tile.showPending();
  try {
    const { file, imageId } = job;
    const image = await sendPhoto({
      tourId: tour.id,
      imageId,
      file,
      onProgress: job.tile.setProgress,
    });
    const before = tour.images || [];
    tour.images = withImageRestored(before, image);
    // Known already: stored by a try whose answer got lost, and the tour was loaded anew since.
    job.tile.setDone(...(tour.images === before ? [] : [createImageTile(image)]));
    renderPins(); // a geotagged photo adds a marker
  } catch (error) {
    showUploadFailure({ job, tour, problem: error.message });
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
    const job = { file, imageId: crypto.randomUUID() };
    job.tile = createPendingImageTile({ file, onRetry: () => retry(job) });
    addUnstoredTile({ tile: job.tile.element, tourId: tour.id });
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
