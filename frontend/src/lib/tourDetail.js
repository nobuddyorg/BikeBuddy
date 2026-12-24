// @ts-check

import { isStale, markFetched } from './sasCache.js';

const STAT_FIELDS = [
  'elevationGain',
  'elevationLoss',
  'minElevation',
  'maxElevation',
  'durationSeconds',
  'movingSeconds',
  'avgSpeed',
];

// What the list shows of a tour, and an edit can change.
const EDITABLE_FIELDS = ['name', 'description', 'createdAt'];

const isEditedSince = (tour, before) =>
  EDITABLE_FIELDS.some((field) => tour[field] !== before[field]);

async function fetchDetail({ apiFetch, tourId }) {
  const response = await apiFetch(`/api/v1/tours/${tourId}`);
  if (!response.ok) throw new Error(`GET /api/v1/tours/${tourId} answered ${response.status}`);
  return response.json();
}

function applyDetail({ tour, detail, now }) {
  tour.heatmapData = detail.heatmapData || [];
  tour.segmentStarts = detail.segmentStarts || [];
  tour.images = detail.images || [];
  tour.gpxFileUrl = detail.gpxFileUrl;
  // null, not 0: a GPX without elevation or timestamps has no such metric.
  for (const field of STAT_FIELDS) tour[field] = detail[field] ?? null;
  tour.detailLoaded = true;
  markFetched(tour, now);
}

// Another device may have changed them since the list loaded. An edit saved here while the detail
// was on its way is newer than it.
function applyEditableFields({ tour, before, detail }) {
  if (isEditedSince(tour, before)) return false;
  for (const field of EDITABLE_FIELDS) tour[field] = detail[field];
  return isEditedSince(tour, before);
}

/**
 * detailLoaded marks a full load: ensureMapData also fills heatmapData/images, from /api/v1/map.
 * Resolves to whether the detail brought another name, description or date than the list had.
 */
export async function ensureDetail({ apiFetch, tour, now }) {
  if (tour.detailLoaded && !isStale(tour, now)) return false;
  const before = { ...tour };
  try {
    const detail = await fetchDetail({ apiFetch, tourId: tour.id });
    applyDetail({ tour, detail, now });
    return applyEditableFields({ tour, before, detail });
  } finally {
    tour.heatmapData = tour.heatmapData || [];
    tour.images = tour.images || [];
  }
}
