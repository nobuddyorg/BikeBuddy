import { isDeleted } from '../lib/tours.js';
import { parseErrorMessage } from '../lib/upload.js';
import * as i18n from './i18n.js';
import { apiRequest } from './api.js';

const t = i18n.t;

// Browsers refuse a keepalive request of more than 64 KB, and a character can take three bytes.
const KEEPALIVE_CHARACTERS = 20_000;

/** @returns {Promise<import('../lib/saveQueue.js').Outcome>} `problem` is ready to show */
async function ask(path, options) {
  const { response, networkError } = await apiRequest(path, options);
  if (networkError) return { problem: t('errors.network') };
  try {
    if (response.ok) return { answer: await response.json() };
    const message = parseErrorMessage(await response.text(), t('errors.unexpected'));
    return { status: response.status, problem: i18n.tApi(message) };
  } catch (error) {
    console.error(error); // broken off, or no JSON
    return { problem: t('errors.network') };
  }
}

const send = (path, { method, body }) => {
  const text = JSON.stringify(body);
  return ask(path, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: text,
    // The page may be closing with the last change.
    keepalive: document.visibilityState === 'hidden' && text.length < KEEPALIVE_CHARACTERS,
  });
};

export const fetchCollections = () => ask('/api/v1/collections');

export const fetchCollection = (collectionId) => ask(`/api/v1/collections/${collectionId}`);

/** Sent again with the same id, it is stored once. */
export const createCollection = (collection) =>
  send('/api/v1/collections', { method: 'POST', body: collection });

/** @param {string} collectionId @param {{ saveId: string, revision: number, collection: object }} save */
export const saveCollection = (collectionId, save) =>
  send(`/api/v1/collections/${collectionId}`, { method: 'PUT', body: save });

export async function deleteCollection(collectionId) {
  const { response, networkError } = await apiRequest(`/api/v1/collections/${collectionId}`, {
    method: 'DELETE',
    keepalive: true,
  });
  if (networkError) return { problem: t('errors.network') };
  if (isDeleted(response)) return {};
  return { problem: i18n.tApi(parseErrorMessage(await response.text(), t('errors.unexpected'))) };
}
