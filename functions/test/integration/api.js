'use strict';

const { randomUUID } = require('node:crypto');
const { PLANNABLE_STOPS } = require('./routingStub');

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ISO_TIMESTAMP_PATTERN = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/;

const SAMPLE_GPX = `<?xml version="1.0"?>
<gpx version="1.1" xmlns="http://www.topografix.com/GPX/1/1">
  <metadata><name>Integration Tour</name><time>2026-06-01T10:00:00Z</time></metadata>
  <trk><trkseg>
    <trkpt lat="48.1351" lon="11.5820"/>
    <trkpt lat="48.1361" lon="11.5830"/>
    <trkpt lat="48.1371" lon="11.5840"/>
  </trkseg></trk>
</gpx>`;

// A plan as the planner sends it, with the route it calculated.
const SAMPLE_PLAN = Object.freeze({
  name: 'Integration Plan',
  stops: [
    { lat: 48.1351, lon: 11.582, name: 'Marienplatz' },
    { lat: 47.7, lon: 11.75 },
  ],
  motorwayKm: 10,
  curvy: false,
  roundTrip: false,
  avoidTolls: true,
  avoidFerries: false,
  route: {
    points: [
      [48.1351, 11.582],
      [47.9, 11.7],
      [47.7, 11.75],
    ],
    distanceKm: 58.3,
    durationSeconds: 3600,
    motorwayKm: 4.2,
    withinMotorwayLimit: true,
  },
});

// A collection as the app sends it, before the rider has added anything.
const SAMPLE_COLLECTION = Object.freeze({
  kind: 'collection',
  name: 'Integration Collection',
  description: '',
  order: 'date',
  tourIds: [],
  planIds: [],
  highlights: [],
  dismissedImages: [],
  texts: [],
});

// Two days a routing stub knows the way of (routingStub.js): out to a hotel, and home again.
const SAMPLE_TRIP = Object.freeze({
  kind: 'trip',
  name: 'Integration Trip',
  description: '',
  startDate: '2027-06-03',
  start: { name: 'Home', ...PLANNABLE_STOPS[0] },
  defaults: {
    departMinute: 540,
    breakMinutes: 20,
    motorwayKm: 9,
    curvy: false,
    longDayHours: 7,
  },
  days: [
    {
      id: '00000001-0000-4000-8000-000000000001',
      title: '',
      note: '',
      stops: [],
      end: { kind: 'stay', stayId: '00000002-0000-4000-8000-000000000001' },
    },
    {
      id: '00000001-0000-4000-8000-000000000002',
      title: '',
      note: '',
      stops: [],
      end: { kind: 'start' },
    },
  ],
  stays: [
    {
      id: '00000002-0000-4000-8000-000000000001',
      name: 'Integration Hotel',
      address: '',
      ...PLANNABLE_STOPS[1],
      note: '',
      status: 'idea',
    },
  ],
  ideas: [],
  calendarSequence: 0,
});

function fileForm({ content, type, filename, fields = {} }) {
  const form = new FormData();
  for (const [name, value] of Object.entries(fields)) form.append(name, value);
  form.append('file', new Blob([content], { type }), filename);
  return form;
}

/**
 * The API as one caller: every request carries `headers` (its Authorization, or none).
 *
 * @param {{ baseUrl: string, headers: Record<string, string> }} caller
 */
function apiClient({ baseUrl, headers }) {
  const requestAt =
    (root) =>
    (path, init = {}) =>
      fetch(`${root}${path}`, { ...init, headers: { ...headers, ...init.headers } });
  const request = requestAt(baseUrl);
  // The paths pages loaded before /api/v1/ still call (#579).
  const requestUnversioned = requestAt(baseUrl.replace(/\/v1$/, ''));

  const sendJson = (path, { method, body }) =>
    request(path, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });

  const gpxForm = ({ gpx, fields }) =>
    fileForm({ content: gpx, type: 'application/gpx+xml', filename: 'ride.gpx', fields });

  const uploadTour = ({ name, gpx = SAMPLE_GPX }) =>
    request('/tours', { method: 'POST', body: gpxForm({ gpx, fields: { name } }) });

  // As pages from before /api/v1/ upload: the old path, the name in the query string.
  const uploadTourUnversioned = ({ name, gpx = SAMPLE_GPX }) =>
    requestUnversioned(`/tours/upload?name=${encodeURIComponent(name)}`, {
      method: 'POST',
      body: gpxForm({ gpx, fields: {} }),
    });

  /** `query` as the photos of a trip add it: `?imageId=` and the page's own id. */
  const uploadImage = ({ tourId, jpeg, query = '' }) =>
    request(`/tours/${tourId}/images${query}`, {
      method: 'POST',
      body: fileForm({ content: jpeg, type: 'image/jpeg', filename: 'photo.jpg' }),
    });

  const uploadCover = ({ collectionId, jpeg }) =>
    request(`/collections/${collectionId}/cover`, {
      method: 'POST',
      body: fileForm({ content: jpeg, type: 'image/jpeg', filename: 'cover.jpg' }),
    });

  // For calls a test depends on: any other status is a failed precondition, not a result.
  async function expectJson(response, { status, call }) {
    if (response.status !== status) throw new Error(`${call} answered ${response.status}`);
    return response.json();
  }

  const readJson = async (path) =>
    expectJson(await request(path), { status: 200, call: `GET ${path}` });

  /** Seeds a tour through the API; its id. */
  async function createTour({ name, gpx = SAMPLE_GPX }) {
    const created = await expectJson(await uploadTour({ name, gpx }), {
      status: 201,
      call: 'POST /tours',
    });
    return created.id;
  }

  /** Seeds a photo through the API; the signed image the upload answers with. */
  const addPhoto = async ({ tourId, jpeg }) =>
    expectJson(await uploadImage({ tourId, jpeg }), {
      status: 201,
      call: `POST /tours/${tourId}/images`,
    });

  /** Seeds a plan through the API; its summary, whose `updatedAt` is the version to change it by. */
  const createPlan = async (plan = SAMPLE_PLAN) =>
    expectJson(await sendJson('/plans', { method: 'POST', body: { id: randomUUID(), ...plan } }), {
      status: 201,
      call: 'POST /plans',
    });

  const createOfAnyKind = async (collection) =>
    expectJson(
      await sendJson('/collections', {
        method: 'POST',
        body: { id: randomUUID(), ...collection },
      }),
      { status: 201, call: 'POST /collections' },
    );

  /** Seeds a collection through the API; `changes` differ from the sample. Its first revision. */
  const createCollection = async (changes = {}) =>
    createOfAnyKind({ ...SAMPLE_COLLECTION, ...changes });

  /** Seeds a trip through the API; `changes` differ from the sample. Its first revision. */
  const createTrip = async (changes = {}) => createOfAnyKind({ ...SAMPLE_TRIP, ...changes });

  const askForRoute = (tripId, body) =>
    sendJson(`/collections/${tripId}/routes`, { method: 'POST', body });

  /** The route of a day, or of a line, that a trip has afterwards. */
  const createRoute = async (tripId, body) =>
    expectJson(await askForRoute(tripId, body), {
      status: 200,
      call: `POST /collections/${tripId}/routes`,
    });

  // Cleanup that fails loudly: the account and everything under it, documents and blobs.
  async function deleteAccount() {
    const response = await request('/account', { method: 'DELETE' });
    if (response.status !== 204) throw new Error(`Account cleanup answered ${response.status}`);
  }

  return {
    request,
    requestUnversioned,
    sendJson,
    uploadTour,
    uploadTourUnversioned,
    uploadImage,
    uploadCover,
    readJson,
    createTour,
    addPhoto,
    createPlan,
    createCollection,
    createTrip,
    askForRoute,
    createRoute,
    deleteAccount,
  };
}

module.exports = {
  UUID_PATTERN,
  ISO_TIMESTAMP_PATTERN,
  SAMPLE_GPX,
  SAMPLE_PLAN,
  SAMPLE_COLLECTION,
  SAMPLE_TRIP,
  apiClient,
};
