// @ts-check

import { validateGpxUpload } from './files.js';

// The API's per-rider limits: past one, every later file would be refused the same way.
const BATCH_STOPPING_ERRORS = new Set([
  'errors.rateLimited',
  'errors.tourLimit',
  'errors.storageLimit',
]);

// What a press of Upload sends: everything not yet uploaded that passed the quick checks.
const SENDABLE = new Set(['pending', 'failed', 'skipped']);

/**
 * @typedef {{ file: { name: string, size: number },
 *   status: 'invalid' | 'pending' | 'uploading' | 'done' | 'failed' | 'skipped',
 *   problem?: { key: string, params: object }, message?: string }} BatchEntry
 */

/**
 * One entry per chosen file; a file that fails the quick checks is refused up front.
 * @returns {BatchEntry[]}
 */
export function planGpxBatch(files) {
  return files.map((file) => {
    const [problem] = validateGpxUpload(file);
    return problem ? { file, status: 'invalid', problem } : { file, status: 'pending' };
  });
}

export const hasSendable = (entries) => entries.some((entry) => SENDABLE.has(entry.status));

/**
 * Sends the entries still to send, one at a time so the batch paces itself, until the API names a
 * limit; the rest are then skipped. `upload` rejects with an Error whose message is the API's key.
 *
 * @param {{ entries: BatchEntry[], upload: (entry: BatchEntry) => Promise<unknown>,
 *   onChange: (entry: BatchEntry) => void }} batch
 * @returns {Promise<{ stoppedBy: string }>} stoppedBy is the limit's error key, or '' if none
 */
export async function runGpxBatch({ entries, upload, onChange }) {
  let stoppedBy = '';
  for (const entry of entries.filter((candidate) => SENDABLE.has(candidate.status))) {
    if (stoppedBy) {
      Object.assign(entry, { status: 'skipped', message: stoppedBy });
      onChange(entry);
      continue;
    }
    Object.assign(entry, { status: 'uploading', message: '' });
    onChange(entry);
    try {
      await upload(entry);
      entry.status = 'done';
    } catch (error) {
      const { message } = /** @type {Error} */ (error);
      Object.assign(entry, { status: 'failed', message });
      if (BATCH_STOPPING_ERRORS.has(message)) stoppedBy = message;
    }
    onChange(entry);
  }
  return { stoppedBy };
}

/** The toast once a batch ends: how many tours arrived, and how many files did not. */
export function batchSummary(entries) {
  const uploaded = entries.filter((entry) => entry.status === 'done').length;
  const notUploaded = entries.length - uploaded;
  if (notUploaded === 0) {
    return { key: 'upload.batchDone', params: { count: uploaded }, type: 'success' };
  }
  return {
    key: 'upload.batchPartial',
    params: { count: uploaded, failed: notUploaded },
    type: 'error',
  };
}

/** How many files a stop left unsent, for the message naming the limit. */
export const skippedCount = (entries) =>
  entries.filter((entry) => entry.status === 'skipped').length;
