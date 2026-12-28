'use strict';

// Every route the host registers under /api/v1/, as the authorization matrix calls it; test/unit
// keeps it complete and holds each unversioned alias to the same handler (#579).

const { randomUUID } = require('node:crypto');
const { SAMPLE_COLLECTION, SAMPLE_PLAN, SAMPLE_TRIP } = require('./api');
const { FINDABLE_TEXT } = require('./geocodingStub');
const { PLANNABLE_STOPS } = require('./routingStub');

const PUBLIC_ENDPOINTS = [{ method: 'GET', route: 'health' }];

/**
 * `send(api, target)` makes the call as whoever `api` is, aimed at `target`'s tour, image, photo,
 * plan, collection and trip; `planVersion` and `collectionRevision` let nothing but the caller refuse the
 * change; the admin routes, at `riderId` and the limits of `limitsRevision`.
 * Each write would change the target visibly if it got through, but for the
 * `routes/` ones, `closures` and `places/lookup`, which store nothing, and `admin/limits`, which all specs share.
 */
const AUTHENTICATED_ENDPOINTS = [
  { method: 'GET', route: 'tours', send: (api) => api.request('/tours') },
  {
    method: 'POST',
    route: 'tours',
    send: (api) => api.uploadTour({ name: 'Uploaded by the wrong caller' }),
  },
  {
    method: 'GET',
    route: 'tours/{tourId}',
    send: (api, { tourId }) => api.request(`/tours/${tourId}`),
  },
  {
    method: 'PATCH',
    route: 'tours/{tourId}',
    send: (api, { tourId }) =>
      api.sendJson(`/tours/${tourId}`, {
        method: 'PATCH',
        body: { name: 'Renamed by the wrong caller', description: 'Not theirs' },
      }),
  },
  {
    method: 'DELETE',
    route: 'tours/{tourId}',
    send: (api, { tourId }) => api.request(`/tours/${tourId}`, { method: 'DELETE' }),
  },
  {
    method: 'POST',
    route: 'tours/{tourId}/images',
    send: (api, { tourId, jpeg }) => api.uploadImage({ tourId, jpeg }),
  },
  {
    method: 'DELETE',
    route: 'tours/{tourId}/images/{imageId}',
    send: (api, { tourId, imageId }) =>
      api.request(`/tours/${tourId}/images/${imageId}`, { method: 'DELETE' }),
  },
  { method: 'GET', route: 'map', send: (api) => api.request('/map') },
  { method: 'GET', route: 'me', send: (api) => api.request('/me') },
  {
    method: 'PATCH',
    route: 'me',
    send: (api) =>
      api.sendJson('/me', { method: 'PATCH', body: { name: 'Renamed by the wrong caller' } }),
  },
  {
    method: 'POST',
    route: 'routes/plan',
    send: (api) =>
      api.sendJson('/routes/plan', {
        method: 'POST',
        body: { stops: PLANNABLE_STOPS, motorwayKm: 0, curvy: false, roundTrip: false },
      }),
  },
  {
    method: 'POST',
    route: 'routes/alternatives',
    send: (api) =>
      api.sendJson('/routes/alternatives', {
        method: 'POST',
        body: { from: PLANNABLE_STOPS[0], to: PLANNABLE_STOPS[1], motorways: false },
      }),
  },
  {
    method: 'POST',
    route: 'routes/reach',
    send: (api) =>
      api.sendJson('/routes/reach', {
        method: 'POST',
        body: { at: PLANNABLE_STOPS[0], minutes: 54 },
      }),
  },
  { method: 'GET', route: 'plans', send: (api) => api.request('/plans') },
  {
    method: 'POST',
    route: 'plans',
    send: (api) =>
      api.sendJson('/plans', {
        method: 'POST',
        body: { ...SAMPLE_PLAN, id: randomUUID(), name: 'Saved by the wrong caller' },
      }),
  },
  {
    method: 'GET',
    route: 'plans/{planId}',
    send: (api, { planId }) => api.request(`/plans/${planId}`),
  },
  {
    method: 'PUT',
    route: 'plans/{planId}',
    send: (api, { planId, planVersion }) =>
      api.sendJson(`/plans/${planId}`, {
        method: 'PUT',
        body: { ...SAMPLE_PLAN, name: 'Changed by the wrong caller', updatedAt: planVersion },
      }),
  },
  {
    method: 'DELETE',
    route: 'plans/{planId}',
    send: (api, { planId }) => api.request(`/plans/${planId}`, { method: 'DELETE' }),
  },
  { method: 'GET', route: 'collections', send: (api) => api.request('/collections') },
  {
    method: 'POST',
    route: 'collections',
    send: (api) =>
      api.sendJson('/collections', {
        method: 'POST',
        body: { ...SAMPLE_COLLECTION, id: randomUUID(), name: 'Saved by the wrong caller' },
      }),
  },
  {
    method: 'GET',
    route: 'collections/{collectionId}',
    send: (api, { collectionId }) => api.request(`/collections/${collectionId}`),
  },
  {
    method: 'PUT',
    route: 'collections/{collectionId}',
    send: (api, { collectionId, collectionRevision }) =>
      api.sendJson(`/collections/${collectionId}`, {
        method: 'PUT',
        body: {
          saveId: randomUUID(),
          revision: collectionRevision,
          collection: { ...SAMPLE_COLLECTION, name: 'Changed by the wrong caller' },
        },
      }),
  },
  {
    method: 'DELETE',
    route: 'collections/{collectionId}',
    send: (api, { collectionId }) =>
      api.request(`/collections/${collectionId}`, { method: 'DELETE' }),
  },
  {
    method: 'POST',
    route: 'collections/{collectionId}/cover',
    send: (api, { collectionId, jpeg }) => api.uploadCover({ collectionId, jpeg }),
  },
  {
    method: 'DELETE',
    route: 'collections/{collectionId}/cover',
    send: (api, { collectionId }) =>
      api.request(`/collections/${collectionId}/cover`, { method: 'DELETE' }),
  },
  {
    method: 'POST',
    route: 'collections/{collectionId}/routes',
    // The way home: the specs that calculate a route calculate the way there.
    send: (api, { tripId }) =>
      api.sendJson(`/collections/${tripId}/routes`, {
        method: 'POST',
        body: { dayId: SAMPLE_TRIP.days[1].id },
      }),
  },
  {
    method: 'POST',
    route: 'collections/{collectionId}/closures',
    send: (api, { tripId }) =>
      api.sendJson(`/collections/${tripId}/closures`, {
        method: 'POST',
        body: { dayId: SAMPLE_TRIP.days[0].id },
      }),
  },
  {
    method: 'POST',
    route: 'places/lookup',
    send: (api) =>
      api.sendJson('/places/lookup', {
        method: 'POST',
        body: { text: FINDABLE_TEXT, language: 'de' },
      }),
  },
  { method: 'GET', route: 'admin/riders', send: (api) => api.request('/admin/riders') },
  {
    method: 'PATCH',
    route: 'admin/limits',
    send: (api, { limitsRevision }) =>
      api.sendJson('/admin/limits', {
        method: 'PATCH',
        body: { paused: false, revision: limitsRevision },
      }),
  },
  {
    method: 'PATCH',
    route: 'admin/riders/{riderId}',
    send: (api, { riderId }) =>
      api.sendJson(`/admin/riders/${riderId}`, { method: 'PATCH', body: { moreSpace: true } }),
  },
  { method: 'GET', route: 'me/export', send: (api) => api.request('/me/export') },
  {
    method: 'DELETE',
    route: 'account',
    send: (api) => api.request('/account', { method: 'DELETE' }),
  },
];

const TOUR_SCOPED_ENDPOINTS = AUTHENTICATED_ENDPOINTS.filter(({ route }) =>
  route.startsWith('tours/{tourId}'),
);
const PLAN_SCOPED_ENDPOINTS = AUTHENTICATED_ENDPOINTS.filter(({ route }) =>
  route.startsWith('plans/{planId}'),
);
const ADMIN_ENDPOINTS = AUTHENTICATED_ENDPOINTS.filter(({ route }) => route.startsWith('admin/'));
const COLLECTION_SCOPED_ENDPOINTS = AUTHENTICATED_ENDPOINTS.filter(({ route }) =>
  route.startsWith('collections/{collectionId}'),
);
// Rows for test.each('%s …'): its `$property` titles would quote every string.
const named = (endpoints) =>
  endpoints.map((endpoint) => [`${endpoint.method} /api/v1/${endpoint.route}`, endpoint]);

module.exports = {
  PUBLIC_ENDPOINTS,
  AUTHENTICATED_ENDPOINTS,
  TOUR_SCOPED_ENDPOINTS,
  PLAN_SCOPED_ENDPOINTS,
  ADMIN_ENDPOINTS,
  COLLECTION_SCOPED_ENDPOINTS,
  named,
};
