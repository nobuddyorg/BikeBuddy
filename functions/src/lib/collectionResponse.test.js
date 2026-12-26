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
  collectionDocument,
} = require('../../test/fixtures/collections');
const { DAY_ROUTE, TRIP_BODY, tripDocument } = require('../../test/fixtures/trips');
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
const detailOf = (document, tours) => toCollectionDetailResponse({ document, tours }, SIGNING);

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
      { ...tripDocument(), _etag: '"1"' },
      { routes: [STORED], ownTourIds: [] },
    );

    const { userId, schemaVersion, recentSaveIds, ...shown } = tripDocument();
    expect([userId, schemaVersion, recentSaveIds]).toEqual(['u1', 3, []]);
    expect(collection).toStrictEqual(shown);
    expect(dayRoutes).toEqual(dayRoutesOf(TRIP_BODY));
    expect(routes).toMatchObject([{ routeId, distanceKm: DAY_ROUTE.distanceKm }]);
    expect(JSON.stringify(routes)).not.toMatch(/"userId"|"points"|_etag/);
  });

  it('names no date where the trip has none', () => {
    const { collection } = toTripDetailResponse(tripDocument({ startDate: undefined }), {
      routes: [],
      ownTourIds: [],
    });

    expect(collection).not.toHaveProperty('startDate');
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
  const summary = { ...row, tourCount: 2 };

  it('links the thumbnail of the chosen cover, named from the ids and the caller', async () => {
    const cover = { tourId: TOUR_ID, imageId: IMAGE_ID, userId: 'u2' };

    expect(await toCollectionSummary({ ...row, cover }, SIGNING)).toStrictEqual({
      ...summary,
      coverUrl: `signed:u1/${TOUR_ID}/${IMAGE_ID}_thumb.jpg`,
    });
  });

  it('has no link without a cover', async () => {
    expect(await toCollectionSummary(row, SIGNING)).toStrictEqual(summary);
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
