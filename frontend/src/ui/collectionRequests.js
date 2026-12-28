import { isDeleted } from '../lib/tours.js';
import { parseErrorMessage } from '../lib/upload.js';
import * as i18n from './i18n.js';
import { apiRequest } from './api.js';

const t = i18n.t;

// Browsers refuse a keepalive request of more than 64 KB, and a character can take three bytes.
const KEEPALIVE_CHARACTERS = 20_000;

const MS_PER_SECOND = 1000;
// Where nothing answers, a browser would wait for minutes.
const ANSWER_LIMIT_MS = 10_000;
const inTime = () => AbortSignal.timeout(ANSWER_LIMIT_MS);

/** What a refusal says about when to come back; 0 where the browser may not read it. */
const retryAfterMs = ({ headers }) => Number(headers.get('Retry-After')) * MS_PER_SECOND || 0;

/** @returns {Promise<import('../lib/saveQueue.js').Outcome>} `problem` is ready to show */
async function ask(path, options) {
  const { response, networkError } = await apiRequest(path, options);
  if (networkError) return { problem: t('errors.network') };
  try {
    if (response.ok) return { answer: await response.json() };
    const message = parseErrorMessage(await response.text(), t('errors.unexpected'));
    const { status } = response;
    return { status, problem: i18n.tApi(message), retryAfterMs: retryAfterMs(response) };
  } catch (error) {
    console.error(error); // broken off, or no JSON
    return { problem: t('errors.network') };
  }
}

/** @returns {Promise<import('../lib/saveQueue.js').Outcome>} */
export const send = (path, { method, body, signal }) => {
  const text = JSON.stringify(body);
  return ask(path, {
    method,
    signal,
    headers: { 'Content-Type': 'application/json' },
    body: text,
    // The page may be closing with the last change.
    keepalive: document.visibilityState === 'hidden' && text.length < KEEPALIVE_CHARACTERS,
  });
};

export const fetchCollections = () => ask('/api/v1/collections');

export const fetchCollection = (collectionId) =>
  ask(`/api/v1/collections/${collectionId}`, { signal: inTime() });

/** Sent again with the same id, it is stored once. */
export const createCollection = (collection) =>
  send('/api/v1/collections', { method: 'POST', body: collection });

/** @param {string} collectionId @param {{ saveId: string, revision: number, collection: object }} save */
export const saveCollection = (collectionId, save) =>
  send(`/api/v1/collections/${collectionId}`, { method: 'PUT', body: save, signal: inTime() });

async function remove(path) {
  const { response, networkError } = await apiRequest(path, { method: 'DELETE', keepalive: true });
  if (networkError) return { problem: t('errors.network') };
  if (isDeleted(response)) return {};
  return { problem: i18n.tApi(parseErrorMessage(await response.text(), t('errors.unexpected'))) };
}

export const deleteCollection = (collectionId) => remove(`/api/v1/collections/${collectionId}`);

/** The picture of the rider's own, not a photo of a ride. */
export const deleteOwnCover = (collectionId) => remove(`/api/v1/collections/${collectionId}/cover`);
