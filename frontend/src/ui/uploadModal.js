import * as i18n from './i18n.js';
import { defaultTourName, validateGpxUpload } from '../lib/files.js';
import { uploadFields } from '../lib/upload.js';
import { planGpxBatch, hasSendable, batchSummary, skippedCount } from '../lib/batchUpload.js';
import { xhrUpload } from './uploadRequest.js';
import { renderBatch, sendBatch } from './uploadBatch.js';
import { state } from './state.js';
import { getAccessToken, API_BASE } from './api.js';
import { toast } from './toast.js';
import { loadTours } from './sidebar.js';
import { selectTour } from './tourPanel.js';
import { openModal, closeModal } from './modal.js';
import {
  showElement,
  hideElement,
  setVisible,
  uploadModal,
  uploadForm,
  uploadNameInput,
  uploadDescriptionInput,
  uploadSingleFields,
  uploadBatchList,
  gpxDropzone,
  gpxDropzoneFilename,
  uploadProgress,
  uploadProgressBar,
  uploadError,
  submitUploadButton,
} from './dom.js';

const t = i18n.t;

let selectedFiles = [];
// Several files at once: each becomes a tour named from its file (#782). Empty for one file.
let batchEntries = [];

function showBatchMode(isBatch) {
  setVisible(uploadSingleFields, !isBatch);
  setVisible(uploadBatchList, isBatch);
}

function resetUploadForm() {
  selectedFiles = [];
  batchEntries = [];
  uploadForm.reset();
  showBatchMode(false);
  hideElement(gpxDropzoneFilename);
  hideElement(uploadProgress);
  hideElement(uploadError);
  uploadProgressBar.style.width = '0%';
  gpxDropzone.classList.remove('dragover');
  submitUploadButton.disabled = true;
}

// The form keeps what was typed and chosen until an upload succeeds (#778).
export function openUpload() {
  if (!state.user) return;
  hideElement(uploadError);
  openModal(uploadModal);
}

export function closeUpload() {
  closeModal(uploadModal);
}

function showUploadError(message) {
  uploadError.textContent = message;
  showElement(uploadError);
}

function selectFile(file) {
  hideElement(uploadError);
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
export function selectFiles(files) {
  if (files.length <= 1) {
    selectFile(files[0]);
    return;
  }
  hideElement(uploadError);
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

async function uploadGpx({ file, fields = {}, onProgress }) {
  const token = await getAccessToken();
  return xhrUpload({ url: `${API_BASE}/api/v1/tours`, file, fields, token, onProgress });
}

// One list reload and one toast for the whole batch, and no detail panel.
async function submitBatch() {
  submitUploadButton.disabled = true;
  hideElement(uploadError);
  // Named from its file, as one file is by default; the backend would use the GPX's own name.
  const { stoppedBy } = await sendBatch({
    entries: batchEntries,
    uploadFile: ({ file, onProgress }) =>
      uploadGpx({ file, fields: { name: defaultTourName(file.name) }, onProgress }),
  });
  const summary = batchSummary(batchEntries);
  if (stoppedBy) {
    const reason = i18n.tApi(stoppedBy);
    showUploadError(t('upload.batchStopped', { reason, count: skippedCount(batchEntries) }));
  }
  if (summary.type === 'success') {
    resetUploadForm();
    closeUpload();
  } else {
    // Pressing Upload again sends only what failed or was skipped.
    submitUploadButton.disabled = !hasSendable(batchEntries);
  }
  toast(t(summary.key, summary.params), { type: summary.type });
  await loadTours();
}

export async function submitUpload(event) {
  event.preventDefault();
  if (batchEntries.length > 0) {
    await submitBatch();
    return;
  }
  const [file] = selectedFiles;
  if (!file) return;

  const fields = uploadFields({
    name: uploadNameInput.value,
    description: uploadDescriptionInput.value,
  });
  submitUploadButton.disabled = true;
  hideElement(uploadError);
  showElement(uploadProgress);
  uploadProgressBar.style.width = '0%';

  let created;
  try {
    created = await uploadGpx({
      file,
      fields,
      onProgress: (percent) => {
        uploadProgressBar.style.width = `${percent}%`;
      },
    });
  } catch (error) {
    showUploadFailure(i18n.tApi(error.message));
    return;
  }
  // The tour exists now: nothing below may offer the upload again.
  resetUploadForm();
  closeUpload();
  toast(t('toast.tourUploaded'), { type: 'success' });
  await loadTours();
  if (!state.planning) await selectTour(created.id);
}
