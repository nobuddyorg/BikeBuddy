import * as i18n from './i18n.js';
import { defaultTourName, validateGpxUpload } from '../lib/files.js';
import { uploadFields } from '../lib/upload.js';
import { planGpxBatch, hasSendable, batchSummary, skippedCount } from '../lib/batchUpload.js';
import { xhrUpload } from './uploadRequest.js';
import { renderBatch, sendBatch } from './uploadBatch.js';
import { state } from './state.js';
import { getAccessToken, API_BASE } from './api.js';
import { toast } from './toast.js';
import { loadTours, refreshTours } from './sidebar.js';
import { selectNewTour } from './tourPanel.js';
import { openModal, closeModal, currentOpenModal, wireDropzone } from './modal.js';
import {
  showElement,
  hideElement,
  setVisible,
  uploadModal,
  uploadForm,
  uploadPlanHint,
  uploadNameInput,
  uploadDescriptionInput,
  uploadSingleFields,
  uploadBatchList,
  gpxDropzone,
  gpxDropzoneFilename,
  uploadProgress,
  uploadProgressBar,
  uploadError,
  uploadHostingLink,
  submitUploadButton,
  closeUploadButton,
  gpxFileInput,
} from './dom.js';

const t = i18n.t;

const NO_ANSWER = 'errors.uploadNetwork';
const TOUR_MAY_BE_STORED = 'errors.tourUploadNetwork';
const SPACE_USED_UP = 'errors.storageLimit';

let selectedFiles = [];
// Several files at once: each becomes a tour named from its file (#782). Empty for one file.
let batchEntries = [];
// The saved plan whose ride is being uploaded; none for an upload of its own.
const NO_PLAN = { planId: '', hint: '', onUploaded: async () => {} };
let ridePlan = NO_PLAN;
let prefilledName = '';

function hideUploadError() {
  hideElement(uploadError);
  hideElement(uploadHostingLink);
}

function showBatchMode(isBatch) {
  setVisible(uploadSingleFields, !isBatch);
  setVisible(uploadBatchList, isBatch);
}

function showProgress(percent) {
  uploadProgressBar.style.width = `${percent}%`;
  uploadProgress.setAttribute('aria-valuenow', percent);
}

function resetUploadForm() {
  selectedFiles = [];
  batchEntries = [];
  ridePlan = NO_PLAN;
  uploadForm.reset();
  showBatchMode(false);
  hideElement(gpxDropzoneFilename);
  hideElement(uploadProgress);
  hideUploadError();
  showProgress(0);
  gpxDropzone.classList.remove('dragover');
  submitUploadButton.disabled = true;
}

// The form keeps what was typed and chosen until an upload succeeds (#778), for one plan or none.
function openUploadFor(plan, name) {
  if (ridePlan.planId !== plan.planId) resetUploadForm();
  if (ridePlan.planId !== plan.planId || uploadNameInput.value === prefilledName) {
    uploadNameInput.value = name;
    prefilledName = name;
  }
  ridePlan = plan;
  uploadPlanHint.textContent = plan.hint;
  setVisible(uploadPlanHint, plan.hint !== '');
  hideUploadError();
  openModal(uploadModal);
}

export function openUpload() {
  if (!state.user) return;
  openUploadFor(NO_PLAN, '');
}

/** `onUploaded` runs once the ride is stored, for a batch once all of it is. */
export function openUploadForPlan({ planId, name, onUploaded }) {
  openUploadFor({ planId, onUploaded, hint: t('upload.replacesPlan', { name }) }, name);
}

function closeUpload() {
  closeModal(uploadModal);
}

function showUploadError(message) {
  uploadError.textContent = message;
  showElement(uploadError);
}

// Whoever has no space left can have as much as they like in a copy of their own.
const offerOwnCopy = (errorKey) => setVisible(uploadHostingLink, errorKey === SPACE_USED_UP);

function selectFile(file) {
  hideUploadError();
  batchEntries = [];
  showBatchMode(false);
  if (!file) return;
  const [problem] = validateGpxUpload(file);
  if (problem) {
    showUploadError(t(problem.key, problem.params));
    return;
  }
  selectedFiles = [file];
  gpxDropzoneFilename.textContent = file.name;
  showElement(gpxDropzoneFilename);
  submitUploadButton.disabled = false;
  if (!uploadNameInput.value) uploadNameInput.value = defaultTourName(file.name);
}

// One file keeps the name and description fields; several list the files instead.
function selectFiles(files) {
  if (files.length <= 1) {
    selectFile(files[0]);
    return;
  }
  hideUploadError();
  hideElement(gpxDropzoneFilename);
  selectedFiles = [];
  batchEntries = planGpxBatch(files);
  renderBatch(batchEntries);
  showBatchMode(true);
  submitUploadButton.disabled = !hasSendable(batchEntries);
}

function showUploadFailure(message) {
  showUploadError(message);
  hideElement(uploadProgress);
  submitUploadButton.disabled = false;
}

async function sendGpx({ file, fields = {}, onProgress = () => {} }) {
  const token = await getAccessToken();
  try {
    return await xhrUpload({ url: `${API_BASE}/api/v1/tours`, file, fields, token, onProgress });
  } catch (error) {
    // The tour may be stored all the same, and another try would store it twice.
    if (error.message === NO_ANSWER) throw new Error(TOUR_MAY_BE_STORED, { cause: error });
    throw error;
  }
}

/** Uploads one ride; without an answer the list is read again, so that it shows a stored one. */
export async function uploadGpx(ride) {
  try {
    return await sendGpx(ride);
  } catch (error) {
    // The error thrown here already sends the rider to the list, so a failure needs no second one.
    if (error.message === TOUR_MAY_BE_STORED) {
      refreshTours().catch((reason) => console.warn(reason));
    }
    throw error;
  }
}

// While an upload runs the dialog can be opened for something else, so both kinds keep what they
// were started with and leave a form alone that is no longer theirs.

// An open tour keeps the map; closing it draws the new routes.
async function showBatchTours() {
  if (!state.selectedTourId) {
    await loadTours();
    return;
  }
  try {
    await refreshTours();
  } catch {
    toast(t('toast.toursLoadError'), { type: 'error' });
  }
}

// One list reload and one toast for the whole batch, and no detail panel.
async function submitBatch() {
  const entries = batchEntries;
  const { onUploaded } = ridePlan;
  submitUploadButton.disabled = true;
  hideUploadError();
  // Named from its file, as one file is by default; the backend would use the GPX's own name.
  const { stoppedBy } = await sendBatch({
    entries,
    uploadFile: ({ file, onProgress }) =>
      sendGpx({ file, fields: { name: defaultTourName(file.name) }, onProgress }),
  });
  const summary = batchSummary(entries);
  if (entries === batchEntries) showBatchOutcome({ summary, stoppedBy });
  toast(t(summary.key, summary.params), { type: summary.type });
  if (summary.type === 'success') await onUploaded();
  await showBatchTours();
}

function showBatchOutcome({ summary, stoppedBy }) {
  if (stoppedBy) {
    const reason = i18n.tApi(stoppedBy);
    showUploadError(t('upload.batchStopped', { reason, count: skippedCount(batchEntries) }));
    offerOwnCopy(stoppedBy);
  }
  if (summary.type === 'success') {
    resetUploadForm();
    closeUpload();
    return;
  }
  // Pressing Upload again sends only what failed or was skipped.
  submitUploadButton.disabled = !hasSendable(batchEntries);
}

async function submitUpload(event) {
  event.preventDefault();
  if (batchEntries.length > 0) {
    await submitBatch();
    return;
  }
  const files = selectedFiles;
  const { onUploaded } = ridePlan;
  const [file] = files;
  if (!file) return;

  const fields = uploadFields({
    name: uploadNameInput.value,
    description: uploadDescriptionInput.value,
  });
  const ownsForm = () => files === selectedFiles;
  submitUploadButton.disabled = true;
  hideUploadError();
  showElement(uploadProgress);
  showProgress(0);

  let created;
  try {
    created = await uploadGpx({
      file,
      fields,
      onProgress: (percent) => {
        if (ownsForm()) showProgress(percent);
      },
    });
  } catch (error) {
    const problem = i18n.tApi(error.message);
    if (ownsForm()) {
      showUploadFailure(problem);
      offerOwnCopy(error.message);
    }
    if (!ownsForm() || currentOpenModal() !== uploadModal) {
      toast(t('toast.problemWith', { name: file.name, problem }), { type: 'error' });
    }
    return;
  }
  // The tour exists now: nothing below may offer the upload again.
  if (ownsForm()) {
    resetUploadForm();
    closeUpload();
  }
  toast(t('toast.tourUploaded'), { type: 'success' });
  await onUploaded();
  await loadTours();
  await selectNewTour(created.id);
}

export function setup() {
  // No backdrop here: a stray click must not throw typed text away (#778).
  closeUploadButton.addEventListener('click', closeUpload);
  uploadForm.addEventListener('submit', submitUpload);
  wireDropzone({ zone: gpxDropzone, input: gpxFileInput, onFiles: selectFiles });
}
