import * as i18n from './i18n.js';
import { runGpxBatch } from '../lib/batchUpload.js';
import { formatPercent } from '../lib/format.js';
import { createIcon, createTextSpan, uploadBatchList } from './dom.js';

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

function createRemoveButton({ name, onRemove }) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'head-close';
  button.dataset.testid = 'upload-remove-file';
  button.title = t('upload.removeFile', { name });
  button.setAttribute('aria-label', button.title);
  button.append(createIcon('close'));
  button.addEventListener('click', onRemove);
  return button;
}

/** @param {{ file: File, onRemove: () => void }} parts */
function createRow({ file, onRemove }) {
  const row = document.createElement('li');
  row.className = 'upload-batch-row';
  row.dataset.testid = 'upload-batch-row';
  const status = createTextSpan('upload-batch-status', '');
  status.dataset.testid = 'upload-batch-status';
  row.append(
    createTextSpan('upload-batch-name', file.name),
    status,
    createRemoveButton({ name: file.name, onRemove }),
  );
  return row;
}

/** One file has no status of its own. @param {{ file: File, onRemove: () => void }} parts */
export const renderOneFile = (parts) => uploadBatchList.replaceChildren(createRow(parts));

/** @param {{ entries: object[], onRemove: (entry: object) => void }} parts */
export function renderBatch({ entries, onRemove }) {
  const rows = entries.map((entry) => {
    const row = createRow({
      file: entry.file,
      onRemove: () => {
        (row.nextElementSibling ?? row.previousElementSibling)?.querySelector('button').focus();
        row.remove();
        onRemove(entry);
      },
    });
    statusCells.set(entry, row.querySelector('.upload-batch-status'));
    return row;
  });
  uploadBatchList.replaceChildren(...rows);
  entries.forEach((entry) => showStatus(entry));
}

/** What is on its way can no longer be taken out. @param {boolean} isSending */
export const setSending = (isSending) => uploadBatchList.classList.toggle('is-sending', isSending);

/** Sends what is left of the batch; `uploadFile` reports progress as a percentage. */
export const sendBatch = ({ entries, uploadFile }) =>
  runGpxBatch({
    entries,
    upload: (entry) =>
      uploadFile({ file: entry.file, onProgress: (percent) => showStatus(entry, percent) }),
    onChange: (entry) => showStatus(entry),
  });
