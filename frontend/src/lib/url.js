// @ts-check

import { DEFAULT_SORT } from './tours.js';

const ADMIN_HASH = '#/admin';
const TOUR_HASH_PATTERN = /^#\/tour\/([^/?#]+)$/;
// A collection or a trip, and of a trip the open day.
const COLLECTION_HASH_PATTERN = /^#\/collection\/([^/?#]+)(?:\/day\/([^/?#]+))?$/;

// A malformed escape in a hand-edited or truncated link opens nothing instead of failing startup.
function decodedId(encoded) {
  try {
    return decodeURIComponent(encoded);
  } catch {
    return '';
  }
}

/** @param {RegExp} pattern @param {string} hash @returns {string[]} one for each group that is there */
const idsIn = (pattern, hash) =>
  (pattern.exec(hash) ?? []).slice(1).flatMap((encoded) => (encoded ? [decodedId(encoded)] : []));

export function parseAppUrl(search, hash) {
  const params = new URLSearchParams(search);
  const [tourId = ''] = idsIn(TOUR_HASH_PATTERN, hash);
  const [collectionId = '', dayId = ''] = idsIn(COLLECTION_HASH_PATTERN, hash);
  return {
    tourId,
    collectionId,
    dayId,
    sort: params.get('sort') || '',
    search: params.get('q') || '',
    inView: params.get('inView') === '1',
    adminPage: hash === ADMIN_HASH,
  };
}

// A tour opened from a collection lies on top of it.
/** @param {Record<string, any>} opened */
function hashOf({ tourId, collectionId, dayId, adminPage }) {
  if (adminPage) return ADMIN_HASH;
  if (tourId) return `#/tour/${encodeURIComponent(tourId)}`;
  if (!collectionId) return '';
  const day = dayId ? `/day/${encodeURIComponent(dayId)}` : '';
  return `#/collection/${encodeURIComponent(collectionId)}${day}`;
}

export function buildAppUrl({ sort, search, inView, ...opened }, path) {
  const params = new URLSearchParams();
  if (sort && sort !== DEFAULT_SORT) params.set('sort', sort);
  if (search) params.set('q', search);
  if (inView) params.set('inView', '1');
  const query = params.toString();
  const queryString = query ? `?${query}` : '';
  return `${path}${queryString}${hashOf(opened)}`;
}
