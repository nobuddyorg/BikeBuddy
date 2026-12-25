// @ts-check

import { DEFAULT_SORT } from './tours.js';

const ADMIN_HASH = '#/admin';
const TOUR_HASH_PATTERN = /^#\/tour\/([^/?#]+)$/;

// A malformed escape in a hand-edited or truncated link opens no tour instead of failing startup.
function decodedTourId(encoded) {
  try {
    return decodeURIComponent(encoded);
  } catch {
    return '';
  }
}

export function parseAppUrl(search, hash) {
  const params = new URLSearchParams(search);
  const match = TOUR_HASH_PATTERN.exec(hash);
  return {
    tourId: match ? decodedTourId(match[1]) : '',
    sort: params.get('sort') || '',
    search: params.get('q') || '',
    inView: params.get('inView') === '1',
    adminPage: hash === ADMIN_HASH,
  };
}

function hashOf({ tourId, adminPage }) {
  if (adminPage) return ADMIN_HASH;
  return tourId ? `#/tour/${encodeURIComponent(tourId)}` : '';
}

export function buildAppUrl({ tourId, sort, search, inView, adminPage }, path) {
  const params = new URLSearchParams();
  if (sort && sort !== DEFAULT_SORT) params.set('sort', sort);
  if (search) params.set('q', search);
  if (inView) params.set('inView', '1');
  const query = params.toString();
  const queryString = query ? `?${query}` : '';
  return `${path}${queryString}${hashOf({ tourId, adminPage })}`;
}
