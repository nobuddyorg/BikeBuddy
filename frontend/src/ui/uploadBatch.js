import * as i18n from './i18n.js';
import { runGpxBatch } from '../lib/batchUpload.js';
import { formatPercent } from '../lib/format.js';
import { uploadBatchList } from './dom.js';

const t = i18n.t;

// Each entry's status cell, so a progress tick rewrites one cell rather than the list.
const statusCells = new WeakMap();

function statusText(entry, percent) {
  switch (entry.status) {
    case 'invalid':
      return t(entry.problem.key, entry.problem.params);
    case 'uploading':
      return formatPercent(percent / 100, i18n.intlLocale());
    case 'done':
      return t('upload.batchUploaded');
    case 'failed':
      return i18n.tApi(entry.message);
    case 'skipped':
      return t('upload.batchSkipped');
    default:
      return t('upload.batchWaiting');
  }
}

function showStatus(entry, percent = 0) {
  const cell = statusCells.get(entry);
  cell.textContent = statusText(entry, percent);
  cell.parentElement.dataset.status = entry.status;
}

// textContent only: file names are the rider's own.
function createRow(entry) {
  const row = document.createElement('li');
  row.className = 'upload-batch-row';
  row.dataset.testid = 'upload-batch-row';
  const name = document.createElement('span');
  name.className = 'upload-batch-name';
  name.textContent = entry.file.name;
  const status = document.createElement('span');
  status.className = 'upload-batch-status';
  status.dataset.testid = 'upload-batch-status';
  row.append(name, status);
  statusCells.set(entry, status);
  return row;
}

export function renderBatch(entries) {
  uploadBatchList.replaceChildren(...entries.map(createRow));
  entries.forEach((entry) => showStatus(entry));
}

/** Sends what is left of the batch; `uploadFile` reports progress as a percentage. */
export function sendBatch({ entries, uploadFile }) {
  return runGpxBatch({
    entries,
    upload: (entry) =>
      uploadFile({ file: entry.file, onProgress: (percent) => showStatus(entry, percent) }),
    onChange: (entry) => showStatus(entry),
  });
}
