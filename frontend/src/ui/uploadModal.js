import * as i18n from './i18n.js';
import { defaultTourName, validateGpxUpload } from '../lib/files.js';
import { uploadFields } from '../lib/upload.js';
import { planGpxBatch, hasSendable, batchSummary, skippedCount } from '../lib/batchUpload.js';
import { sendGpx, uploadGpx } from './rideUpload.js';
import { renderBatch, renderOneFile, sendBatch, setSending } from './uploadBatch.js';
import { state } from './state.js';
import { toast } from './toast.js';
import { loadTours } from './sidebar.js';
import { listNewRides, openNewRide, openRideOfPlan } from './newRide.js';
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
  uploadProgress,
  uploadProgressBar,
  uploadError,
  uploadHostingLink,
  submitUploadButton,
  closeUploadButton,
  gpxFileInput,
} from './dom.js';

const t = i18n.t;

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

/** What is chosen takes the place of the field to choose it with, and is not on its way yet. */
function showFiles() {
  setSending(false);
  hideElement(uploadProgress);
  const isBatch = batchEntries.length > 0;
  const hasFiles = isBatch || selectedFiles.length > 0;
  setVisible(uploadSingleFields, !isBatch);
  setVisible(uploadBatchList, hasFiles);
  setVisible(gpxDropzone, !hasFiles);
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
  showFiles();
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

/** For files that came from elsewhere than this dialog, as if they were dropped on it. @param {File[]} files */
export function openUploadWith(files) {
  if (currentOpenModal() !== uploadModal) openUpload();
  selectFiles(files);
}

/** `onUploaded` hears the ids of the stored tours, for a batch once all of it is stored. */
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
  showFiles();
  if (!file) return;
  const [problem] = validateGpxUpload(file);
  if (problem) {
    showUploadError(t(problem.key, problem.params));
    return;
  }
  selectedFiles = [file];
  renderOneFile({ file, onRemove: dropFiles });
  showFiles();
  submitUploadButton.disabled = false;
  if (!uploadNameInput.value) uploadNameInput.value = defaultTourName(file.name);
}

function dropFiles() {
  hideUploadError();
  // The next file brings its own name, unless the rider or the plan has given one.
  const [file] = selectedFiles;
  if (file && uploadNameInput.value === defaultTourName(file.name)) uploadNameInput.value = '';
  selectedFiles = [];
  batchEntries = [];
  showFiles();
  submitUploadButton.disabled = true;
  gpxDropzone.focus();
}

function dropEntry(dropped) {
  const rest = batchEntries.filter((entry) => entry !== dropped);
  if (rest.length === 0) {
    dropFiles();
    return;
  }
  if (rest.length === 1 && rest[0].status === 'pending') {
    selectFile(rest[0].file);
    uploadNameInput.focus();
    return;
  }
  batchEntries = rest;
  submitUploadButton.disabled = !hasSendable(rest);
}

// One file keeps the name and description fields; several list the files instead.
function selectFiles(files) {
  if (files.length <= 1) {
    selectFile(files[0]);
    return;
  }
  hideUploadError();
  selectedFiles = [];
  batchEntries = planGpxBatch(files);
  renderBatch({ entries: batchEntries, onRemove: dropEntry });
  showFiles();
  submitUploadButton.disabled = !hasSendable(batchEntries);
}

function showUploadFailure(message) {
  showUploadError(message);
  setSending(false);
  hideElement(uploadProgress);
  submitUploadButton.disabled = false;
}

// While an upload runs the dialog can be opened for something else, so both kinds keep what they
// were started with and leave a form alone that is no longer theirs.

/**
 * Most uploads belong to no trip and no collection, and then nothing is loaded for it. The question comes
 * before the offer of a day, which is gone after a while.
 *
 * @param {string[]} tourIds @param {{ isPlanKnown: boolean }} ride whether it was uploaded as a plan
 */
async function offerElsewhere(tourIds, { isPlanKnown }) {
  if (tourIds.length === 0) return;
  try {
    if (!isPlanKnown && state.collections.some(({ planIds }) => planIds.length > 0)) {
      const { askAboutUploaded } = await import('./riddenPlans.js');
      await askAboutUploaded(tourIds);
    }
    if (state.trips.length > 0) {
      const { offerUploaded } = await import('./uploadedRides.js');
      await offerUploaded(tourIds);
    }
  } catch (error) {
    // The rides are stored, and their trip or collection takes them as well once it is open.
    console.warn(error);
  }
}

// An open tour keeps the map; closing it draws the new routes.
async function showBatchTours() {
  if (state.selectedTourId) await listNewRides();
  else await loadTours();
}

// One list reload and one toast for the whole batch, and no detail panel.
async function submitBatch() {
  const createdIds = [];
  const entries = batchEntries;
  const { planId, onUploaded } = ridePlan;
  submitUploadButton.disabled = true;
  setSending(true);
  hideUploadError();
  // Named from its file, as one file is by default; the backend would use the GPX's own name.
  const { stoppedBy } = await sendBatch({
    entries,
    async uploadFile({ file, onProgress }) {
      const fields = { name: defaultTourName(file.name) };
      const created = await sendGpx({ file, fields, onProgress });
      createdIds.push(created.id);
    },
  });
  const summary = batchSummary(entries);
  if (entries === batchEntries) showBatchOutcome({ summary, stoppedBy });
  toast(t(summary.key, summary.params), { type: summary.type });
  const isComplete = summary.type === 'success';
  if (isComplete) await onUploaded(createdIds);
  await showBatchTours();
  await offerElsewhere(createdIds, { isPlanKnown: isComplete && planId !== '' });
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
  setSending(false);
  // Pressing Upload again sends only what failed or was skipped.
  submitUploadButton.disabled = !hasSendable(batchEntries);
}

const openStored = ({ planId, tourId }) =>
  planId === '' ? openNewRide(tourId) : openRideOfPlan(tourId);

async function submitUpload(event) {
  event.preventDefault();
  if (batchEntries.length > 0) {
    await submitBatch();
    return;
  }
  const files = selectedFiles;
  const { planId, onUploaded } = ridePlan;
  const [file] = files;
  if (!file) return;

  const fields = uploadFields({
    name: uploadNameInput.value,
    description: uploadDescriptionInput.value,
  });
  const ownsForm = () => files === selectedFiles;
  submitUploadButton.disabled = true;
  setSending(true);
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
  const isAwaited = ownsForm() && currentOpenModal() === uploadModal;
  // The tour exists now: nothing below may offer the upload again.
  if (ownsForm()) {
    resetUploadForm();
    closeUpload();
  }
  toast(t('toast.tourUploaded'), { type: 'success' });
  await onUploaded([created.id]);
  if (isAwaited) await openStored({ planId, tourId: created.id });
  else await listNewRides();
  await offerElsewhere([created.id], { isPlanKnown: planId !== '' });
}

// No backdrop here: a stray click must not throw typed text away (#778).
closeUploadButton.addEventListener('click', closeUpload);
uploadForm.addEventListener('submit', submitUpload);
wireDropzone({ zone: gpxDropzone, input: gpxFileInput, onFiles: selectFiles });
