'use strict';

const {
  toSavedCollectionResponse,
  toCollectionSummary,
  toCollectionDetailResponse,
  toTripDetailResponse,
} = require('./collectionResponse');
const {
  COLLECTION_BODY,
  COLLECTION_ID,
  TOUR_ID,
  OTHER_TOUR_ID,
  IMAGE_ID,
  OTHER_IMAGE_ID,
  PLAN_ID,
  collectionDocument,
} = require('../../test/fixtures/collections');
const { planDocument, PLAN_POINTS } = require('../../test/fixtures/plans');
const {
  DAY_IDS,
  DAY_ROUTE,
  TRIP_BODY,
  TRIP_HELPERS,
  tripDocument,
} = require('../../test/fixtures/trips');
const { dayRoutesOf } = require('./routeFingerprint');

const SIGNING = { userId: 'u1', signUrl: async (blobName) => `signed:${blobName}` };
const signed = (tourId, imageId) => ({
  tourId,
  imageId,
  url: `signed:u1/${tourId}/${imageId}.jpg`,
  thumbUrl: `signed:u1/${tourId}/${imageId}_thumb.jpg`,
});
const TOUR = {
  id: TOUR_ID,
  name: 'Stelvio',
  createdAt: '2026-06-01T08:00:00.000Z',
  distance: 212.4,
  elevationGain: 2100,
  maxElevation: 2757,
  durationSeconds: 20100,
  movingSeconds: 16500,
  images: [
    {
      id: IMAGE_ID,
      blobName: 'other/name.jpg',
      bytes: 5,
      lat: 46.5,
      lon: 10.4,
      takenAt: '2026-06-01T10:20:11',
      width: 2000,
      height: 1500,
      sharpness: 12,
      look: '00000000000000ff',
    },
  ],
};
const TOUR_FROM_BEFORE = {
  id: OTHER_TOUR_ID,
  name: 7,
  createdAt: '2025-06-01T08:00:00.000Z',
  distance: 10,
  images: [{ id: OTHER_IMAGE_ID, blobName: 'other/name.jpg' }],
};
const detailOf = (document, tours, plans = [planDocument({ id: PLAN_ID })]) =>
  toCollectionDetailResponse({ document, tours, plans }, SIGNING);

describe('toSavedCollectionResponse', () => {
  it('answers the version the next save names, and nothing else', () => {
    expect(toSavedCollectionResponse(collectionDocument())).toStrictEqual({
      id: COLLECTION_ID,
      revision: 3,
      updatedAt: '2026-01-02T10:00:00.000Z',
    });
  });
});

describe('toTripDetailResponse', () => {
  const [{ routeId }] = dayRoutesOf(TRIP_BODY);
  const STORED = { fingerprint: routeId, userId: 'u1', ...DAY_ROUTE, _etag: '"1"' };

  it('answers the trip without what stays on the server, and its routes by day', () => {
    const { collection, dayRoutes, routes } = toTripDetailResponse(
      { ...tripDocument(TRIP_HELPERS), _etag: '"1"' },
      { routes: [STORED], ownTourIds: [] },
    );

    const { userId, schemaVersion, recentSaveIds, ...shown } = tripDocument(TRIP_HELPERS);
    expect([userId, schemaVersion, recentSaveIds]).toEqual(['u1', 8, []]);
    expect(collection).toStrictEqual(shown);
    expect(dayRoutes).toEqual(dayRoutesOf(TRIP_BODY));
    expect(routes).toMatchObject([{ routeId, distanceKm: DAY_ROUTE.distanceKm }]);
    expect(JSON.stringify(routes)).not.toMatch(/"userId"|"points"|_etag/);
  });

  it('names no date and no helper where the trip has none', () => {
    const { collection } = toTripDetailResponse(tripDocument({ startDate: undefined }), {
      routes: [],
      ownTourIds: [],
    });

    for (const field of ['startDate', 'list', 'costs', 'papers'])
      expect(collection).not.toHaveProperty(field);
  });
});

describe('the rides of a trip', () => {
  const [first, second, ...others] = TRIP_BODY.days;
  const documentWith = (rides) =>
    tripDocument({ days: [{ ...first, ...rides }, second, ...others] });
  const daysOf = (document, ownTourIds) =>
    toTripDetailResponse(document, { routes: [], ownTourIds }).collection.days;

  it('are those the caller has, in the order of the day', () => {
    const [day, next] = daysOf(documentWith({ tourIds: [OTHER_TOUR_ID, 'gone', TOUR_ID] }), [
      TOUR_ID,
      OTHER_TOUR_ID,
    ]);

    expect(day.tourIds).toEqual([OTHER_TOUR_ID, TOUR_ID]);
    expect(next).toStrictEqual(second);
  });

  it('leave a day without any as one that was never ridden', () => {
    const [day] = daysOf(documentWith({ tourIds: ['gone'] }), [TOUR_ID]);

    expect(day).toStrictEqual(first);
  });

  it('stand beside the ticks, which are answered as they are', () => {
    const marks = { done: [first.stops[0].id], skippedStops: [] };

    expect(daysOf(documentWith(marks), [])[0]).toStrictEqual({ ...first, ...marks });
  });
});

describe('toCollectionSummary', () => {
  const row = {
    id: COLLECTION_ID,
    kind: 'collection',
    name: 'Alps 2026',
    tourIds: [TOUR_ID, OTHER_TOUR_ID],
    updatedAt: '2026-01-02T10:00:00.000Z',
  };
  const summary = { ...row, tourCount: 2, planIds: [] };
  const coverless = { ...row, highlights: [], dismissedImages: [] };
  const known = { ...SIGNING, toursById: new Map() };
  const images = [...TOUR.images, { id: OTHER_IMAGE_ID }];
  const withPhotos = { ...SIGNING, toursById: new Map([[TOUR_ID, { ...TOUR, images }]]) };
  const thumbnailOf = (imageId) => `signed:u1/${TOUR_ID}/${imageId}_thumb.jpg`;

  it('links the thumbnail of the chosen cover, named from the ids and the caller', async () => {
    const cover = { tourId: TOUR_ID, imageId: OTHER_IMAGE_ID, userId: 'u2' };

    expect(await toCollectionSummary({ ...coverless, cover }, withPhotos)).toStrictEqual({
      ...summary,
      coverUrl: thumbnailOf(OTHER_IMAGE_ID),
    });
  });

  it('links another photo once the chosen cover is deleted, and none once all are', async () => {
    const row = { ...coverless, cover: { tourId: TOUR_ID, imageId: 'gone' } };

    expect((await toCollectionSummary(row, withPhotos)).coverUrl).toBe(thumbnailOf(IMAGE_ID));
    expect(await toCollectionSummary(row, known)).toStrictEqual(summary);
  });

  it('links the best favourite where no cover was chosen, else the best one suggested', async () => {
    const highlights = [{ tourId: TOUR_ID, imageId: OTHER_IMAGE_ID }];

    expect(await toCollectionSummary({ ...coverless, highlights }, withPhotos)).toStrictEqual({
      ...summary,
      coverUrl: thumbnailOf(OTHER_IMAGE_ID),
    });
    const { coverUrl } = await toCollectionSummary(coverless, withPhotos);
    expect(coverUrl).toBe(thumbnailOf(IMAGE_ID));
  });

  it('has no link without a photo that is wanted', async () => {
    const dismissedImages = [IMAGE_ID, OTHER_IMAGE_ID];

    expect(await toCollectionSummary(coverless, known)).toStrictEqual(summary);
    expect(await toCollectionSummary({ ...coverless, dismissedImages }, withPhotos)).toStrictEqual(
      summary,
    );
  });

  it('names the planned routes beside the rides', async () => {
    const { planIds } = await toCollectionSummary({ ...coverless, planIds: [PLAN_ID] }, known);

    expect(planIds).toEqual([PLAN_ID]);
  });

  it('names the rule that fills it, and none where there is none', async () => {
    const rule = { year: 2026, leftOut: [OTHER_TOUR_ID] };

    expect((await toCollectionSummary({ ...coverless, rule }, known)).rule).toEqual(rule);
    expect(await toCollectionSummary(coverless, known)).not.toHaveProperty('rule');
  });

  it('names the rides of each day of a trip but the rest days', async () => {
    const { d3, d4 } = DAY_IDS;
    const days = TRIP_BODY.days.map((day) =>
      [d3, d4].includes(day.id) ? { ...day, tourIds: [day.id] } : day,
    );
    const trip = await toCollectionSummary(tripDocument({ days }), known);

    expect(trip.ridesByDay).toEqual([[], [], [d4], [], []]);
    expect(trip.tourIds).toEqual([d3, d4]);
    expect(trip.dayCount).toBe(6);
  });

  describe('of a trip', () => {
    const [first, ...others] = TRIP_BODY.days;
    const ridden = { days: [{ ...first, tourIds: [TOUR_ID] }, ...others] };

    it('links a photo of its rides, the one that was chosen before any other', async () => {
      const cover = { tourId: TOUR_ID, imageId: OTHER_IMAGE_ID };

      const found = await toCollectionSummary(tripDocument(ridden), withPhotos);
      const chosen = await toCollectionSummary(tripDocument({ ...ridden, cover }), withPhotos);

      expect(found.coverUrl).toBe(thumbnailOf(IMAGE_ID));
      expect(chosen.coverUrl).toBe(thumbnailOf(OTHER_IMAGE_ID));
    });

    it('links none of a ride that is in it no more', async () => {
      const cover = { tourId: TOUR_ID, imageId: IMAGE_ID };

      expect(await toCollectionSummary(tripDocument({ cover }), withPhotos)).not.toHaveProperty(
        'coverUrl',
      );
    });
  });

  it.each([
    ['a collection', () => coverless],
    ['a trip', () => tripDocument()],
  ])('says of %s only that it is archived', async (_kind, document) => {
    const archivedAs = async (archived) => toCollectionSummary({ ...document(), archived }, known);

    expect((await archivedAs(true)).archived).toBe(true);
    expect(await archivedAs(false)).not.toHaveProperty('archived');
  });

  it('names what a rider may look for in a trip, each once and none empty', async () => {
    const [first, ...others] = TRIP_BODY.days;
    const end = { kind: 'place', name: 'Wissembourg', lat: 49, lon: 8 };
    const days = [{ ...first, title: 'Over the wine road', end }, ...others];

    const { places } = await toCollectionSummary(tripDocument({ days }), SIGNING);

    expect(places).toEqual([
      'Frankfurt am Main',
      'Over the wine road',
      'Bad Dürkheim',
      'Wissembourg',
      'Château du Haut-Barr',
      'Mont Sainte-Odile',
      'Grand Ballon',
      'Triberg',
      'Hotel at the Gate',
      'Rue 1, Wissembourg',
      'Hotel on the Canal',
      'Quai 2, Colmar',
      'Hotel by the Lake',
    ]);
  });

  it('says how long a trip is once every route is there, to a tenth of a kilometre', async () => {
    const known = await toCollectionSummary(tripDocument(), {
      ...SIGNING,
      distanceKm: 812.3000001,
    });
    const unknown = await toCollectionSummary(tripDocument(), SIGNING);

    expect(known.distanceKm).toBe(812.3);
    expect(unknown).not.toHaveProperty('distanceKm');
  });
});

describe('toCollectionDetailResponse', () => {
  it('answers the collection without what stays on the server', async () => {
    const { collection } = await detailOf(
      collectionDocument({ recentSaveIds: ['s1'], _etag: '"1"', _ts: 1 }),
      [{ ...TOUR, images: [{ id: 'not chosen' }, ...TOUR.images] }, TOUR_FROM_BEFORE],
    );

    expect(collection).toStrictEqual({
      ...COLLECTION_BODY,
      id: COLLECTION_ID,
      revision: 3,
      createdAt: '2026-01-01T10:00:00.000Z',
      updatedAt: '2026-01-02T10:00:00.000Z',
    });
  });

  it('answers each tour with its figures and what is known of its photos, unsigned', async () => {
    const { tours } = await detailOf(collectionDocument(), [TOUR, TOUR_FROM_BEFORE]);

    expect(tours).toStrictEqual([
      {
        ...TOUR,
        images: [
          {
            id: IMAGE_ID,
            lat: 46.5,
            lon: 10.4,
            takenAt: '2026-06-01T10:20:11',
            width: 2000,
            height: 1500,
          },
        ],
      },
      {
        id: OTHER_TOUR_ID,
        name: '7',
        createdAt: '2025-06-01T08:00:00.000Z',
        distance: 10,
        elevationGain: null,
        maxElevation: null,
        durationSeconds: null,
        movingSeconds: null,
        images: [{ id: OTHER_IMAGE_ID }],
      },
    ]);
  });

  it('signs the chosen and suggested pictures and the cover, under the caller alone', async () => {
    const { highlights } = await detailOf(collectionDocument(), [TOUR, TOUR_FROM_BEFORE]);

    expect(highlights).toStrictEqual({
      chosen: [signed(TOUR_ID, IMAGE_ID)],
      suggested: [signed(OTHER_TOUR_ID, OTHER_IMAGE_ID)],
      cover: signed(OTHER_TOUR_ID, OTHER_IMAGE_ID),
    });
  });

  it('finds a cover among the suggestions where none is chosen, without storing it', async () => {
    const { cover, ...withoutCover } = collectionDocument({ highlights: [] });

    const { collection, highlights } = await detailOf(withoutCover, [TOUR_FROM_BEFORE, TOUR]);

    expect(cover).toBeDefined();
    expect(collection).not.toHaveProperty('cover');
    expect(highlights.cover).toEqual(signed(TOUR_ID, IMAGE_ID));
  });

  it('suggests no dismissed picture', async () => {
    const document = collectionDocument({ dismissedImages: [OTHER_IMAGE_ID] });

    const { highlights } = await detailOf(document, [TOUR, TOUR_FROM_BEFORE]);

    expect(highlights.suggested).toEqual([]);
  });

  it('forgets a deleted tour with its highlights, its text and the cover from it', async () => {
    const { collection, tours, highlights } = await detailOf(
      collectionDocument({
        cover: { tourId: TOUR_ID, imageId: IMAGE_ID },
        texts: [
          { tourId: TOUR_ID, title: 'Gone', text: '', quote: '' },
          { tourId: OTHER_TOUR_ID, title: 'Kept', text: '', quote: '' },
        ],
      }),
      [TOUR_FROM_BEFORE],
    );

    expect(collection).not.toHaveProperty('cover');
    expect(collection).toMatchObject({
      tourIds: [OTHER_TOUR_ID],
      highlights: [],
      texts: [{ title: 'Kept' }],
    });
    expect(collection.texts).toHaveLength(1);
    expect(tours.map(({ id }) => id)).toEqual([OTHER_TOUR_ID]);
    expect(highlights.chosen).toEqual([]);
  });

  it('answers each planned route with a line to draw, and without who owns it', async () => {
    const { plans } = await detailOf(collectionDocument(), [TOUR]);

    expect(plans).toMatchObject([{ id: PLAN_ID, name: 'Odenwald', outline: PLAN_POINTS }]);
    expect(JSON.stringify(plans)).not.toMatch(/"userId"|"points"|"stops"/);
  });

  it('forgets a deleted plan and a deleted tour in the order, too', async () => {
    const { collection, plans } = await detailOf(collectionDocument(), [TOUR], []);

    expect(collection.planIds).toEqual([]);
    expect(collection.itemOrder).toEqual([TOUR_ID]);
    expect(plans).toEqual([]);
  });

  it('answers the rule as it is stored, and none where there is none', async () => {
    const rule = { minKm: 100, leftOut: [OTHER_TOUR_ID] };

    const filled = await detailOf(collectionDocument({ rule }), [TOUR]);
    const plain = await detailOf(collectionDocument(), [TOUR]);

    expect(filled.collection.rule).toEqual(rule);
    expect(plain.collection).not.toHaveProperty('rule');
  });

  it('says that it is archived, and nothing where it is not', async () => {
    const archivedAs = async (archived) =>
      (await detailOf(collectionDocument({ archived }), [TOUR])).collection;

    expect((await archivedAs(true)).archived).toBe(true);
    expect(await archivedAs(false)).not.toHaveProperty('archived');
  });

  it('names no order where none was made', async () => {
    const { collection } = await detailOf(collectionDocument({ itemOrder: undefined }), [TOUR]);

    expect(collection).not.toHaveProperty('itemOrder');
  });

  it('forgets a deleted photo of a tour that is still there', async () => {
    const { collection } = await detailOf(collectionDocument(), [
      { ...TOUR, images: [{ id: OTHER_IMAGE_ID }] },
      TOUR_FROM_BEFORE,
    ]);

    expect(collection.highlights).toEqual([]);
    expect(collection.tourIds).toEqual([TOUR_ID, OTHER_TOUR_ID]);
  });

  it('answers a collection without tours, or whose tour has no photos field', async () => {
    const empty = await detailOf(collectionDocument(), []);
    const { images, ...withoutImages } = TOUR;

    const { tours, highlights } = await detailOf(collectionDocument(), [withoutImages]);

    expect(empty.tours).toEqual([]);
    expect(empty.highlights).toStrictEqual({ chosen: [], suggested: [] });
    expect(images).toHaveLength(1);
    expect(tours[0].images).toEqual([]);
    expect(highlights).toStrictEqual({ chosen: [], suggested: [] });
  });
});
