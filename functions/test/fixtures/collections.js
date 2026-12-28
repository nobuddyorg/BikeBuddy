'use strict';

// A collection as the app sends it, and as it is stored for `u1` unless a test says otherwise.

const COLLECTION_ID = '11111111-1111-4111-8111-111111111111';
const TOUR_ID = '22222222-2222-4222-8222-222222222222';
const OTHER_TOUR_ID = '33333333-3333-4333-8333-333333333333';
const IMAGE_ID = '44444444-4444-4444-8444-444444444444';
const OTHER_IMAGE_ID = '55555555-5555-4555-8555-555555555555';
const DISMISSED_IMAGE_ID = '66666666-6666-4666-8666-666666666666';
const PLAN_ID = '88888888-8888-4888-8888-888888888888';
const SAVE_ID = '77777777-7777-4777-8777-777777777777';

const COLLECTION_BODY = Object.freeze({
  kind: 'collection',
  name: 'Alps 2026',
  description: 'Four passes',
  order: 'own',
  tourIds: [TOUR_ID, OTHER_TOUR_ID],
  planIds: [PLAN_ID],
  itemOrder: [OTHER_TOUR_ID, PLAN_ID, TOUR_ID],
  highlights: [{ tourId: TOUR_ID, imageId: IMAGE_ID }],
  dismissedImages: [DISMISSED_IMAGE_ID],
  cover: { tourId: OTHER_TOUR_ID, imageId: OTHER_IMAGE_ID },
  texts: [{ tourId: TOUR_ID, title: 'Up', text: 'Rain at first', quote: 'Never again' }],
});

const collectionDocument = (overrides = {}) => ({
  ...COLLECTION_BODY,
  id: COLLECTION_ID,
  userId: 'u1',
  schemaVersion: 7,
  recentSaveIds: [],
  revision: 3,
  createdAt: '2026-01-01T10:00:00.000Z',
  updatedAt: '2026-01-02T10:00:00.000Z',
  ...overrides,
});

module.exports = {
  COLLECTION_ID,
  TOUR_ID,
  OTHER_TOUR_ID,
  IMAGE_ID,
  OTHER_IMAGE_ID,
  PLAN_ID,
  SAVE_ID,
  COLLECTION_BODY,
  collectionDocument,
};
