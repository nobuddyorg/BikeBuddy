'use strict';

// The static e2e suite answers /api/* from hand-written mocks; they must say what the handlers say.

const { getMe } = require('../../src/GetMe');
const { getTours } = require('../../src/GetTours');
const { getTour } = require('../../src/GetTour');
const { getMapData } = require('../../src/GetMapData');
const { planRide } = require('../../src/PlanRoute');
const { getPlans } = require('../../src/GetPlans');
const { getRiders } = require('../../src/GetRiders');
const { updateLimits } = require('../../src/UpdateLimits');
const { updateRider } = require('../../src/UpdateRider');
const { getPlan } = require('../../src/GetPlan');
const { createPlan } = require('../../src/CreatePlan');
const { updatePlan } = require('../../src/UpdatePlan');
const { deletePlan } = require('../../src/DeletePlan');
const { getCollections } = require('../../src/GetCollections');
const { getCollection } = require('../../src/GetCollection');
const { createCollection } = require('../../src/CreateCollection');
const { updateCollection } = require('../../src/UpdateCollection');
const { deleteCollection } = require('../../src/DeleteCollection');
const { uploadCover } = require('../../src/UploadCover');
const { deleteCover } = require('../../src/DeleteCover');
const { lookUpPlaces } = require('../../src/LookUpPlaces');
const { withFailureResponse } = require('../../src/lib/failureResponse');
const { createHeatmapCache } = require('../../src/lib/heatmapCache');
const { STORED_STAT_FIELDS } = require('../../src/lib/tourStats');
const { NoRouteError } = require('../../src/lib/valhalla');
const { PlacesUnavailableError } = require('../../src/lib/nominatim');
const {
  fakeToursContainer,
  fakeTracksContainer,
  fakePlansContainer,
  fakeCollectionsContainer,
  fakeCollectionRoutesContainer,
} = require('../fakes/cosmosContainer');
const { MEBIBYTE, limitsItem, riderStores, fullHouse } = require('../fakes/riderStores');
const { fakeImagesContainer, fakeGpxContainer } = require('../fakes/blobContainer');
const { signedInAs, fixedClock } = require('../fakes/collaborators');
const { jsonRequest } = require('../fakes/jsonRequest');

const USER_ID = 'local-dev-user';
// Tour ids are UUIDs: the API refuses anything else before it looks the tour up.
const WITH_PHOTOS = '11111111-1111-4111-8111-111111111111';
const WITHOUT_TRACK = '22222222-2222-4222-8222-222222222222';
const MISSING = '99999999-9999-4999-8999-999999999999';
// A slight bend the default map budget keeps, so the map answers these points as they are.
const TRACK = [
  [48.1, 11.5],
  [48.1505, 11.55],
  [48.2, 11.6],
];

let mocks;
let createPlanApi;
let riderMocks;
let collectionMocks;
beforeAll(async () => {
  mocks = await import('../../../e2e/fixtures/api-responses.ts');
  ({ createPlanApi } = await import('../../../e2e/fixtures/plan-api.ts'));
  collectionMocks = await import('../../../e2e/fixtures/collection-api.ts');
  riderMocks = await import('../../../e2e/fixtures/rider-api.ts');
});

// The dev user, who is a rider already.
const asRider = () => ({
  ...riderStores({ users: [mocks.DEV_USER] }).collaborators,
  authenticate: signedInAs(USER_ID),
});

// What a static spec might hold: a track with a segment break, a pinned and an unpinned photo.
const account = () => [
  mocks.mockTour({
    id: WITH_PHOTOS,
    name: 'Alps',
    description: 'Two passes',
    distance: 120.5,
    heatmapData: TRACK,
    segmentStarts: [2],
    elevationGain: 850,
    elevationLoss: 840,
    minElevation: 520,
    maxElevation: 1480,
    durationSeconds: 10800,
    movingSeconds: 9000,
    avgSpeed: 16.8,
    images: [
      mocks.mockPhoto({ id: 'pinned', lat: 48.1, lon: 11.5 }),
      mocks.mockPhoto({ id: 'unpinned' }),
    ],
  }),
  mocks.mockTour({ id: WITHOUT_TRACK, name: 'Lake' }),
];

// The same tours as stored (#615): the points in a track item, their number on the tour.
function storedAs(tours) {
  const documents = tours.map((tour) => ({
    ...Object.fromEntries(STORED_STAT_FIELDS.map((field) => [field, tour[field]])),
    id: tour.id,
    userId: USER_ID,
    name: tour.name,
    description: tour.description,
    distance: tour.distance,
    createdAt: tour.createdAt,
    pointCount: tour.heatmapData.length,
    images: tour.images.map((image) => ({ id: image.id, lat: image.lat, lon: image.lon })),
  }));
  const tracks = tours
    .filter(({ heatmapData }) => heatmapData.length > 0)
    .map(({ id, heatmapData, segmentStarts }) => ({
      id,
      userId: USER_ID,
      schemaVersion: 1,
      heatmapData,
      segmentStarts,
    }));
  return { tours: fakeToursContainer(documents), tracks: fakeTracksContainer(tracks) };
}

const collaborators = (tours) => {
  const stored = storedAs(tours);
  const images = fakeImagesContainer();
  return {
    authenticate: signedInAs(USER_ID),
    toursContainer: () => stored.tours,
    tracksContainer: () => stored.tracks,
    imagesContainer: async () => images,
    gpxContainer: async () => fakeGpxContainer(),
    now: fixedClock,
    heatmapCache: createHeatmapCache(),
  };
};

// The points lie beside the route's figures.
function storedPlan({ route, ...plan }) {
  const document = { ...plan, userId: USER_ID, schemaVersion: 2 };
  if (!route) return document;
  const { points, ...figures } = route;
  return { ...document, route: figures, points };
}

// What the browser receives: JSON drops undefined fields; a signed URL is the one value mocked apart.
const PLACEHOLDER_URL = 'signed-url';
const asSent = ({ status, jsonBody }) => ({
  status: status ?? 200,
  body: JSON.parse(
    JSON.stringify(jsonBody ?? null, (key, value) =>
      ['url', 'thumbUrl', 'coverUrl'].includes(key) ? PLACEHOLDER_URL : value,
    ),
  ),
});
const mocked = (body, status = 200) => asSent({ status, jsonBody: body });

describe('the static e2e mocks answer as the handlers do', () => {
  it('GET /api/v1/me', async () => {
    const response = await getMe({}, { ...asRider(), now: fixedClock });

    expect(asSent(response)).toStrictEqual(mocked(mocks.DEV_USER));
  });

  it.each([
    ['full', () => fullHouse(), 'RIDERS_FULL'],
    ['paused', () => [limitsItem({ paused: true })], 'RIDERS_PAUSED'],
  ])('GET /api/v1/me of a new rider while BikeBuddy is %s', async (_state, users, answer) => {
    const response = await getMe(
      {},
      {
        ...riderStores({ users: users() }).collaborators,
        authenticate: signedInAs(USER_ID),
        now: fixedClock,
      },
    );

    expect(asSent(response)).toStrictEqual(mocked(riderMocks[answer], 403));
  });

  it('GET /api/v1/tours', async () => {
    const tours = account();
    const response = await getTours({ query: new URLSearchParams() }, collaborators(tours));

    expect(asSent(response)).toStrictEqual(mocked(tours.map(mocks.listItem)));
  });

  it('GET /api/v1/map', async () => {
    const tours = account();
    const response = await getMapData({ query: new URLSearchParams() }, collaborators(tours));

    expect(asSent(response)).toStrictEqual(mocked(tours.map(mocks.mapEntry)));
  });

  it.each([WITH_PHOTOS, WITHOUT_TRACK])('GET /api/v1/tours/%s', async (tourId) => {
    const tours = account();
    const response = await getTour({ params: { tourId } }, collaborators(tours));

    const tour = tours.find(({ id }) => id === tourId);
    expect(asSent(response)).toStrictEqual(mocked(mocks.tourDetail(tour)));
  });

  it('GET /api/v1/tours/{id} of a tour the account does not have', async () => {
    const response = await getTour({ params: { tourId: MISSING } }, collaborators(account()));

    expect(asSent(response)).toStrictEqual(mocked(mocks.TOUR_NOT_FOUND, 404));
  });

  describe('/api/v1/admin', () => {
    const JOINED = '2026-01-01T00:00:00.000Z';
    const riders = () => [
      riderMocks.mockRider({ id: USER_ID, name: 'Local Dev', isAdmin: true }),
      riderMocks.mockRider({ id: 'rider-2', name: 'Ada', usedBytes: 3 * MEBIBYTE }),
      riderMocks.mockRider({ id: 'rider-3' }),
    ];
    // The same riders, held once by the handlers and once by the mock.
    function bothSides() {
      const stores = riderStores({
        users: [
          limitsItem({ riderIds: riders().map(({ id }) => id) }),
          { id: USER_ID, name: 'Local Dev', role: 'admin', createdAt: JOINED },
          { id: 'rider-2', name: 'Ada', createdAt: JOINED },
          { id: 'rider-3', createdAt: JOINED },
        ],
        tours: [{ id: 't1', userId: 'rider-2', gpxBytes: 3 * MEBIBYTE }],
      });
      const shared = {
        ...stores.collaborators,
        authenticate: signedInAs(USER_ID),
        now: fixedClock,
      };
      const send = (handler, body, params = {}) =>
        handler(
          jsonRequest(async () => body, { params }),
          shared,
        );
      return {
        handlers: {
          list: () => send(getRiders),
          changeLimits: (change) => send(updateLimits, change),
          changeRider: (riderId, change) => send(updateRider, change, { riderId }),
        },
        mock: riderMocks.createRiderApi({ riders: riders() }),
      };
    }
    const received = ({ status, jsonBody, body = jsonBody }) => ({ status, body });
    const shownRevision = async (api) => received(await api.list()).body.limits.revision;

    it.each([
      ['GET of the riders', 200, (api) => api.list()],
      [
        'PATCH of the limits',
        200,
        async (api) =>
          api.changeLimits({
            riderLimit: 30,
            spaceLimitBytes: 100 * MEBIBYTE,
            revision: await shownRevision(api),
          }),
      ],
      [
        'PATCH of the pause',
        200,
        async (api) => api.changeLimits({ paused: true, revision: await shownRevision(api) }),
      ],
      [
        'PATCH of limits changed since',
        409,
        (api) => api.changeLimits({ paused: true, revision: 'old' }),
      ],
      ['PATCH of a rider', 200, (api) => api.changeRider('rider-2', { moreSpace: true })],
      ['PATCH of nobody', 404, (api) => api.changeRider('nobody', { moreSpace: true })],
    ])('%s, and what is listed after it', async (_request, status, send) => {
      const { handlers, mock } = bothSides();

      const answer = received(await send(handlers));

      expect(answer.status).toBe(status);
      expect(received(await send(mock))).toStrictEqual(answer);
      expect(received(mock.list())).toStrictEqual(received(await handlers.list()));
    });

    it('asked for by somebody else', async () => {
      const response = await getRiders({}, asRider());

      expect(asSent(response)).toStrictEqual(mocked(riderMocks.NOT_ADMIN, 403));
    });
  });

  describe('POST /api/v1/routes/plan', () => {
    const wish = {
      stops: [
        { lat: 48.9, lon: 9.8 },
        { lat: 48.5, lon: 10.9 },
      ],
      motorwayKm: 20,
      curvy: true,
      roundTrip: false,
    };
    const planWith = (findRoutes) =>
      planRide(
        jsonRequest(async () => wish),
        {
          ...asRider(),
          rateLimiter: { take: () => ({ allowed: true }) },
          routing: { findRoutes },
          now: fixedClock,
        },
      );

    it('of a route the routing server finds', async () => {
      const { points, distanceKm, durationSeconds, motorwayKm } = mocks.ROUTE_ANSWER;
      const stretches = [
        { motorway: true, km: motorwayKm, seconds: 300, points: points.slice(0, 2) },
        {
          motorway: false,
          km: distanceKm - motorwayKm,
          seconds: durationSeconds - 300,
          points: points.slice(1),
        },
      ];

      const response = await planWith(async () => [[{ stretches }]]);

      expect(asSent(response)).toStrictEqual(mocked(mocks.ROUTE_ANSWER));
    });

    it('of stops no road connects', async () => {
      const response = await planWith(async () => {
        throw new NoRouteError('no path');
      });

      expect(asSent(response)).toStrictEqual(mocked(mocks.ROUTE_NOT_FOUND, 400));
    });
  });

  describe('/api/v1/plans', () => {
    const WITH_ROUTE = '33333333-3333-4333-8333-333333333333';
    const WITHOUT_ROUTE = '44444444-4444-4444-8444-444444444444';
    const NEW = '55555555-5555-4555-8555-555555555555';
    const plans = () => [
      mocks.mockPlan({ id: WITH_ROUTE, name: 'Alb', updatedAt: '2026-01-01T00:00:00.000Z' }),
      mocks.mockPlan({
        id: WITHOUT_ROUTE,
        name: 'Lake',
        route: undefined,
        updatedAt: '2026-01-02T00:00:00.000Z',
      }),
    ];

    // One account, held once by the handlers and once by the mock, with the same clock.
    function bothSides() {
      const container = fakePlansContainer(plans().map(storedPlan));
      const shared = {
        ...asRider(),
        plansContainer: () => container,
        rateLimiter: { take: () => ({ allowed: true }) },
        now: fixedClock,
      };
      const send = (handler) => (planId, body) =>
        handler(
          jsonRequest(async () => body, { params: { planId } }),
          shared,
        );
      return {
        handlers: {
          list: () => getPlans({}, shared),
          read: send(getPlan),
          create: (body) => send(createPlan)(undefined, body),
          change: send(updatePlan),
          remove: send(deletePlan),
        },
        mock: createPlanApi({ plans: plans(), now: fixedClock }),
      };
    }

    // What the browser receives of either: a 204 has no body.
    const received = ({ status, jsonBody, body = jsonBody }) =>
      JSON.parse(JSON.stringify({ status, body }));

    const withoutRoute = {
      name: 'Night ride',
      stops: [
        { lat: 48.9, lon: 9.8, name: 'Aalen' },
        { lat: 48.5, lon: 10.9 },
      ],
      motorwayKm: 5,
      curvy: false,
      roundTrip: true,
      avoidTolls: true,
      avoidFerries: false,
    };
    const withRoute = () => ({ ...withoutRoute, route: mocks.ROUTE_ANSWER });
    const opened = (index) => plans()[index].updatedAt;

    it.each([
      ['GET of the list', 200, (api) => api.list()],
      ['GET of a plan', 200, (api) => api.read(WITH_ROUTE)],
      ['GET of a plan without a route', 200, (api) => api.read(WITHOUT_ROUTE)],
      ['GET of a missing plan', 404, (api) => api.read(MISSING)],
      ['POST', 201, (api) => api.create({ ...withRoute(), id: NEW })],
      ['POST of a stored plan', 409, (api) => api.create({ ...withRoute(), id: WITH_ROUTE })],
      ['POST without a route', 201, (api) => api.create({ ...withoutRoute, id: NEW })],
      ['PUT', 200, (api) => api.change(WITH_ROUTE, { ...withRoute(), updatedAt: opened(0) })],
      [
        'PUT that drops the route',
        200,
        (api) => api.change(WITH_ROUTE, { ...withoutRoute, updatedAt: opened(0) }),
      ],
      [
        'PUT over a newer version',
        409,
        (api) => api.change(WITH_ROUTE, { ...withRoute(), updatedAt: opened(1) }),
      ],
      [
        'PUT of a missing plan',
        404,
        (api) => api.change(MISSING, { ...withRoute(), updatedAt: opened(0) }),
      ],
      ['DELETE', 204, (api) => api.remove(WITH_ROUTE)],
      ['DELETE of a missing plan', 404, (api) => api.remove(MISSING)],
    ])('%s, and what is stored after it', async (_request, status, send) => {
      const { handlers, mock } = bothSides();

      const answer = received(await send(handlers));

      expect(answer.status).toBe(status);
      expect(received(send(mock))).toStrictEqual(answer);
      expect(received(mock.list())).toStrictEqual(received(await handlers.list()));
      for (const planId of [WITH_ROUTE, WITHOUT_ROUTE, NEW])
        expect(received(mock.read(planId))).toStrictEqual(received(await handlers.read(planId)));
    });

    // The invocation id is for the log; the page reads only the key.
    it('of a request the API fails at', async () => {
      const failing = withFailureResponse(async () => {
        throw new Error('Cosmos is down');
      });

      const { status, jsonBody } = await failing({}, { error: () => {} });

      expect({ status, error: jsonBody.error }).toStrictEqual({ status: 500, ...mocks.FAILED });
    });
  });

  describe('/api/v1/collections', () => {
    const ALPS = '66666666-6666-4666-8666-666666666666';
    const EMPTY = '77777777-7777-4777-8777-777777777777';
    const NEW = '88888888-8888-4888-8888-888888888888';
    const SAVE = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
    const LAST_SAVE = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
    const [STARRED, SECOND, HIDDEN, ALONE] = [1, 2, 3, 4].map(
      (digit) => `cccccccc-cccc-4ccc-8ccc-${String(digit).repeat(12)}`,
    );

    // A tour with a chosen photo, an open and a hidden one, and a tour with none chosen.
    const tours = () => [
      mocks.mockTour({
        ...account()[0],
        images: [
          mocks.mockPhoto({ id: STARRED, lat: 48.1, lon: 11.5 }),
          mocks.mockPhoto({ id: SECOND }),
          mocks.mockPhoto({ id: HIDDEN }),
        ],
      }),
      mocks.mockTour({
        id: WITHOUT_TRACK,
        name: 'Lake',
        images: [mocks.mockPhoto({ id: ALONE })],
      }),
    ];
    const PLAN = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
    const plans = () => [mocks.mockPlan({ id: PLAN, name: 'Alb' })];
    const starred = { tourId: WITH_PHOTOS, imageId: STARRED };
    const alone = { tourId: WITHOUT_TRACK, imageId: ALONE };
    const text = (tourId) => ({ tourId, title: 'Up', text: 'Rain at first', quote: '' });
    const body = (overrides) => ({
      kind: 'collection',
      name: 'Alps 2026',
      description: 'Two passes',
      order: 'own',
      tourIds: [WITHOUT_TRACK, WITH_PHOTOS],
      planIds: [PLAN],
      itemOrder: [WITHOUT_TRACK, PLAN, WITH_PHOTOS],
      highlights: [starred],
      dismissedImages: [HIDDEN],
      cover: alone,
      texts: [text(WITH_PHOTOS)],
      ...overrides,
    });
    const collections = () => [
      collectionMocks.mockCollection({
        ...body(),
        id: ALPS,
        revision: 3,
        recentSaveIds: [LAST_SAVE],
        updatedAt: '2026-01-01T00:00:00.000Z',
      }),
      collectionMocks.mockCollection({
        id: EMPTY,
        name: 'Later',
        rule: { year: 2026 },
        updatedAt: '2026-01-02T00:00:00.000Z',
      }),
    ];

    const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);
    function bothSides() {
      const stored = fakeCollectionsContainer(
        collections().map((document) => ({ ...document, userId: USER_ID, schemaVersion: 9 })),
      );
      const shared = {
        ...asRider(),
        ...collaborators(tours()),
        collectionsContainer: () => stored,
        plansContainer: () => fakePlansContainer(plans().map(storedPlan)),
        collectionRoutesContainer: () => fakeCollectionRoutesContainer(),
        rateLimiter: { take: () => ({ allowed: true }) },
      };
      const send = (handler) => (collectionId, sent) =>
        handler(
          jsonRequest(async () => sent, { params: { collectionId } }),
          shared,
        );
      const mock = collectionMocks.createCollectionApi({
        collections: collections(),
        tours: tours(),
        plans,
        now: fixedClock,
      });
      return {
        handlers: {
          list: () => getCollections({}, shared),
          read: send(getCollection),
          create: (sent) => send(createCollection)(undefined, sent),
          save: send(updateCollection),
          remove: send(deleteCollection),
          uploadCover: (collectionId) =>
            uploadCover(
              { params: { collectionId } },
              {
                ...shared,
                parseFile: async () => ({ mimeType: 'image/jpeg', buffer: JPEG }),
                resize: async () => ({ full: JPEG, thumbnail: JPEG }),
                byteLimiters: { full: shared.rateLimiter, small: shared.rateLimiter },
                newId: () => collectionMocks.OWN_COVER_ID,
              },
            ),
          removeCover: send(deleteCover),
        },
        mock,
      };
    }

    const received = ({ status, body: mockBody, jsonBody = mockBody }) =>
      asSent({ status, jsonBody });
    const save = (overrides) => ({ saveId: SAVE, revision: 3, collection: body(), ...overrides });

    it.each([
      ['GET of the list', 200, (api) => api.list()],
      ['GET of a collection', 200, (api) => api.read(ALPS)],
      ['GET of a missing collection', 404, (api) => api.read(MISSING)],
      ['POST', 201, (api) => api.create({ ...body(), id: NEW })],
      ['POST sent again', 201, (api) => api.create({ ...body(), id: ALPS })],
      [
        'PUT without a cover, highlights and texts',
        200,
        (api) =>
          api.save(
            ALPS,
            save({ collection: body({ cover: undefined, highlights: [], texts: [] }) }),
          ),
      ],
      [
        'PUT that names a deleted tour',
        200,
        (api) =>
          api.save(
            ALPS,
            save({
              collection: body({
                tourIds: [MISSING, WITH_PHOTOS],
                planIds: [MISSING],
                highlights: [starred, { tourId: MISSING, imageId: ALONE }],
                texts: [text(MISSING), text(WITH_PHOTOS)],
              }),
            }),
          ),
      ],
      [
        'PUT of a rule',
        200,
        (api) =>
          api.save(ALPS, save({ collection: body({ rule: { minKm: 100, leftOut: [MISSING] } }) })),
      ],
      ['PUT from a page that knows no rules', 200, (api) => api.save(EMPTY, save({ revision: 1 }))],
      [
        'PUT that ends the rule',
        200,
        (api) => api.save(EMPTY, save({ revision: 1, collection: body({ rule: {} }) })),
      ],
      ['PUT sent again', 200, (api) => api.save(ALPS, save({ saveId: LAST_SAVE, revision: 2 }))],
      ['PUT over a newer version', 409, (api) => api.save(ALPS, save({ revision: 2 }))],
      ['PUT of a missing collection', 404, (api) => api.save(MISSING, save())],
      ['POST of a cover', 201, (api) => api.uploadCover(EMPTY)],
      ['POST of a cover to a missing collection', 404, (api) => api.uploadCover(MISSING)],
      ['DELETE of a cover', 204, (api) => api.removeCover(ALPS)],
      ['DELETE of a cover of a missing collection', 404, (api) => api.removeCover(MISSING)],
      ['DELETE', 204, (api) => api.remove(ALPS)],
      ['DELETE of a missing collection', 404, (api) => api.remove(MISSING)],
    ])('%s, and what is stored after it', async (_request, status, send) => {
      const { handlers, mock } = bothSides();

      const answer = received(await send(handlers));

      expect(answer.status).toBe(status);
      expect(received(send(mock))).toStrictEqual(answer);
      expect(received(mock.list())).toStrictEqual(received(await handlers.list()));
      for (const collectionId of [ALPS, EMPTY, NEW])
        expect(received(mock.read(collectionId))).toStrictEqual(
          received(await handlers.read(collectionId)),
        );
    });
  });

  describe('POST /api/v1/places/lookup', () => {
    const search = { text: 'Rüdesheim', language: 'en' };
    const lookUp = (lookup, { findPlaces, rateLimiter = { take: () => ({ allowed: true }) } }) =>
      lookUpPlaces(
        jsonRequest(async () => lookup),
        {
          ...asRider(),
          rateLimiter,
          places: { findPlaces },
          now: fixedClock,
          warn: () => {},
        },
      );

    it.each([
      ['a text with hits', search, () => mocks.FOUND_PLACES],
      ['a text without', search, () => []],
      [
        'a position',
        { at: { lat: 49.8453, lon: 7.8152 }, language: 'en' },
        () => [mocks.FOUND_PLACES[0]],
      ],
    ])('of %s', async (_lookup, lookup, places) => {
      const response = await lookUp(lookup, { findPlaces: async () => places() });

      expect(asSent(response)).toStrictEqual(mocked(mocks.placesAnswer(places())));
    });

    it('while the place service is down', async () => {
      const response = await lookUp(search, {
        findPlaces: async () => {
          throw new PlacesUnavailableError('place service answered 502');
        },
      });

      expect(asSent(response)).toStrictEqual(mocked(mocks.PLACES_UNAVAILABLE, 503));
    });

    it('after too many searches', async () => {
      const response = await lookUp(search, {
        rateLimiter: { take: () => ({ allowed: false, retryAfterSeconds: 30 }) },
      });

      expect(asSent(response)).toStrictEqual(mocked(mocks.PLACES_RATE_LIMITED, 429));
    });
  });
});
