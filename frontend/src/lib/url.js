// @ts-check

import { DEFAULT_SORT } from './tours.js';

const ADMIN_HASH = '#/admin';
const TOUR_HASH_PATTERN = /^#\/tour\/([^/?#]+)$/;
const COLLECTION_HASH_PATTERN = /^#\/collection\/([^/?#]+)$/;

// A malformed escape in a hand-edited or truncated link opens nothing instead of failing startup.
function decodedId(encoded) {
  try {
    return decodeURIComponent(encoded);
  } catch {
    return '';
  }
}

/** @param {RegExp} pattern @param {string} hash */
function idIn(pattern, hash) {
  const match = pattern.exec(hash);
  return match ? decodedId(match[1]) : '';
}

export function parseAppUrl(search, hash) {
  const params = new URLSearchParams(search);
  return {
    tourId: idIn(TOUR_HASH_PATTERN, hash),
    collectionId: idIn(COLLECTION_HASH_PATTERN, hash),
    sort: params.get('sort') || '',
    search: params.get('q') || '',
    inView: params.get('inView') === '1',
    adminPage: hash === ADMIN_HASH,
  };
}

// A tour opened from a collection lies on top of it.
function hashOf({ tourId, collectionId, adminPage }) {
  if (adminPage) return ADMIN_HASH;
  if (tourId) return `#/tour/${encodeURIComponent(tourId)}`;
  return collectionId ? `#/collection/${encodeURIComponent(collectionId)}` : '';
}

export function buildAppUrl({ tourId, collectionId, sort, search, inView, adminPage }, path) {
  const params = new URLSearchParams();
  if (sort && sort !== DEFAULT_SORT) params.set('sort', sort);
  if (search) params.set('q', search);
  if (inView) params.set('inView', '1');
  const query = params.toString();
  const queryString = query ? `?${query}` : '';
  return `${path}${queryString}${hashOf({ tourId, collectionId, adminPage })}`;
}
