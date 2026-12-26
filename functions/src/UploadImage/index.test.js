'use strict';

const sharp = require('sharp');
const { uploadImage } = require('./index');
const { UnreadableImageError } = require('../lib/decodeImage');
const { createRateLimiter } = require('../lib/rateLimit');
const { cosmosError } = require('../../test/fakes/cosmosContainer');
const { MEBIBYTE, limitsItem, riderStores } = require('../../test/fakes/riderStores');
const { fakeImagesContainer } = require('../../test/fakes/blobContainer');
const {
  signedInAs,
  signedOut,
  fixedClock,
  NOW,
  idsInOrder,
  signedUrlParts,
} = require('../../test/fakes/collaborators');
const { detailedJpeg } = require('../../test/fixtures/jpegs');

const TOUR_ID = '11111111-1111-4111-8111-111111111111';
const OTHER_TOUR_ID = '99999999-9999-4999-8999-999999999999';
const IMAGE_ID = '22222222-2222-4222-8222-222222222222';
const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const NOT_AN_IMAGE = Buffer.from('hello world');
const FULL = Buffer.from('full-bytes');
const THUMBNAIL = Buffer.from('thumbnail-bytes');
// What the entry records: the two stored variants, never the original.
const STORED_BYTES = FULL.length + THUMBNAIL.length;
const FACTS = { width: 2000, height: 1500, sharpness: 230.7, look: 'e7616170999d1c19' };
const FULL_BLOB = `u1/${TOUR_ID}/${IMAGE_ID}.jpg`;
const STORED_ENTRY = { id: IMAGE_ID, blobName: FULL_BLOB, bytes: STORED_BYTES, ...FACTS };
const THUMBNAIL_BLOB = `u1/${TOUR_ID}/${IMAGE_ID}_thumb.jpg`;
// The SAS window's end: the close of the hour after the one NOW falls in.
const SAS_EXPIRES_AT = new Date(NOW.getTime() + 2 * 60 * 60 * 1000).toISOString();

const TOUR = { id: TOUR_ID, userId: 'u1', name: 'Alps', images: [] };
const OTHER_USERS_TOUR = { id: OTHER_TOUR_ID, userId: 'u2', name: 'Not yours', images: [] };

const fileOf =
  (buffer, mimeType = 'image/jpeg') =>
  async () => ({
    filename: 'photo.jpg',
    mimeType,
    buffer,
  });
const clientError = (message) => Object.assign(new Error(message), { status: 400 });

/** The same limiter whichever allowance the rider has. */
const limitersWith = (byteLimiter) => ({ full: byteLimiter, small: byteLimiter });

function setUp({
  documents = [TOUR, OTHER_USERS_TOUR],
  users,
  authenticate = signedInAs('u1'),
  ...overrides
} = {}) {
  const { tours, collaborators } = riderStores({ users, tours: documents });
  const images = fakeImagesContainer();
  const run = (tourId = TOUR_ID, { query = {}, ...options } = {}) =>
    uploadImage(
      { params: { tourId }, query: new URLSearchParams(query) },
      {
        authenticate,
        usersContainer: collaborators.usersContainer,
        toursContainer: collaborators.toursContainer,
        imagesContainer: async () => images,
        parseFile: fileOf(JPEG),
        resize: async () => ({ full: FULL, thumbnail: THUMBNAIL }),
        readExif: async () => ({}),
        readFacts: async () => FACTS,
        rateLimiter: { take: () => ({ allowed: true }) },
        byteLimiters: limitersWith({ take: () => ({ allowed: true }) }),
        newId: idsInOrder(IMAGE_ID),
        now: fixedClock,
        ...overrides,
        ...options,
      },
    );
  const storedImages = (tourId = TOUR_ID, userId = 'u1') => tours.stored(tourId, userId).images;
  return { tours, images, run, storedImages };
}

describe('POST /api/v1/tours/{tourId}/images', () => {
  it('stores both sizes, appends the entry and returns 201 with signed URLs', async () => {
    const { images, run, storedImages } = setUp();

    const response = await run();

    expect(response.status).toBe(201);
    expect(response.jsonBody).toStrictEqual({
      id: IMAGE_ID,
      url: expect.any(String),
      thumbUrl: expect.any(String),
    });
    // Never rewritten under their names, so a browser may cache both while the URL works.
    const cached = { contentType: 'image/jpeg', cacheControl: 'private, max-age=3600, immutable' };
    expect(images.blob(FULL_BLOB)).toEqual({ data: FULL, ...cached });
    expect(images.blob(THUMBNAIL_BLOB)).toEqual({ data: THUMBNAIL, ...cached });
    expect(storedImages()).toEqual([STORED_ENTRY]);
  });

  it("signs read-only, short-lived URLs for the new photo under the caller's prefix", async () => {
    const { run } = setUp();

    const { url, thumbUrl } = (await run()).jsonBody;

    expect(signedUrlParts(url)).toMatchObject({
      path: `/tour-images/${FULL_BLOB}`,
      permissions: 'r',
      resource: 'b',
      expiresOn: SAS_EXPIRES_AT,
    });
    expect(signedUrlParts(thumbUrl).path).toBe(`/tour-images/${THUMBNAIL_BLOB}`);
  });

  describe('a photo that cannot be read', () => {
    /** A photo without its last bytes, as after an upload cut off on the way. */
    const cutOff = async () =>
      (
        await sharp({ create: { width: 50, height: 50, channels: 3, background: '#123' } })
          .jpeg()
          .toBuffer()
      ).subarray(0, -12);
    beforeEach(() => vi.spyOn(console, 'warn').mockImplementation(() => {}));
    afterEach(() => vi.restoreAllMocks());

    it('answers 400 with its own text, stores nothing and logs why', async () => {
      const { images, run, storedImages } = setUp();

      const response = await run(TOUR_ID, {
        parseFile: fileOf(await cutOff()),
        resize: undefined,
        readExif: undefined,
        readFacts: undefined,
      });

      expect(response).toEqual({ status: 400, jsonBody: { error: 'errors.imageUnreadable' } });
      expect(images.calls).toEqual([]);
      expect(storedImages()).toEqual([]);
      expect(console.warn).toHaveBeenCalledExactlyOnceWith(
        expect.stringMatching(/^upload: unreadable photo \(\S/),
      );
    });

    it('answers the same when only its EXIF could not be read', async () => {
      const readExif = async () => {
        throw new UnreadableImageError('bad header');
      };

      expect((await setUp({ readExif }).run()).jsonBody.error).toBe('errors.imageUnreadable');
    });

    it('passes on any other failure of the resize', async () => {
      const failure = new Error('out of memory');
      const resize = async () => {
        throw failure;
      };

      await expect(setUp({ resize }).run()).rejects.toBe(failure);
    });
  });

  it('resizes, reads EXIF and measures for real when no overrides are given', async () => {
    const photo = await sharp({
      create: { width: 50, height: 50, channels: 3, background: { r: 1, g: 2, b: 3 } },
    })
      .jpeg()
      .toBuffer();
    const { images, run, storedImages } = setUp();

    const response = await run(TOUR_ID, {
      parseFile: fileOf(photo),
      resize: undefined,
      readExif: undefined,
      readFacts: undefined,
    });

    expect(response.status).toBe(201);
    expect((await sharp(images.blob(FULL_BLOB).data).metadata()).format).toBe('jpeg');
    expect(images.blob(THUMBNAIL_BLOB).contentType).toBe('image/jpeg');
    expect(response.jsonBody).not.toHaveProperty('lat');
    expect(storedImages()).toEqual([
      expect.objectContaining({ width: 50, height: 50, sharpness: 0, look: '0000000000000000' }),
    ]);
  });

  it('records the size a photo is shown in when its camera was held upright', async () => {
    const lyingOnItsSide = await sharp(await detailedJpeg({ width: 60, height: 40 }))
      .withMetadata({ orientation: 6 })
      .toBuffer();
    const { run, storedImages } = setUp();

    await run(TOUR_ID, {
      parseFile: fileOf(lyingOnItsSide),
      resize: undefined,
      readFacts: undefined,
    });

    expect(storedImages()).toEqual([expect.objectContaining({ width: 40, height: 60 })]);
  });

  it('keeps a photo another upload appended between the read and the write', async () => {
    const { tours, run, storedImages } = setUp();
    const concurrent = { id: 'concurrent', blobName: `u1/${TOUR_ID}/concurrent.jpg` };
    tours.beforeNext('patch', () => tours.seed({ ...TOUR, images: [concurrent] }));

    await run();

    expect(storedImages().map((entry) => entry.id)).toEqual(['concurrent', IMAGE_ID]);
  });

  it('stores and returns the coordinates of a geotagged photo', async () => {
    const { run, storedImages } = setUp({
      readExif: async () => ({ lat: 48.137, lon: 11.575 }),
    });

    const response = await run();

    expect(response.jsonBody).toMatchObject({ lat: 48.137, lon: 11.575 });
    expect(storedImages()).toEqual([{ ...STORED_ENTRY, lat: 48.137, lon: 11.575 }]);
  });

  it('stores when the photo was taken and what the stored full size shows, answering neither', async () => {
    const readFacts = vi.fn(async () => FACTS);
    const { run, storedImages } = setUp({
      readExif: async () => ({ takenAt: '2027-06-04T14:20:11' }),
      readFacts,
    });

    const response = await run();

    expect(readFacts).toHaveBeenCalledExactlyOnceWith(FULL);
    expect(storedImages()).toEqual([{ ...STORED_ENTRY, takenAt: '2027-06-04T14:20:11' }]);
    expect(Object.keys(response.jsonBody)).toEqual(['id', 'url', 'thumbUrl']);
  });

  it('accepts a PNG by its magic bytes', async () => {
    const { run } = setUp({ parseFile: fileOf(PNG, 'image/png') });

    expect((await run()).status).toBe(201);
  });

  it.each([
    ['bytes that are not an image', fileOf(NOT_AN_IMAGE)],
    ['a declared type that is not an image', fileOf(JPEG, 'text/plain')],
  ])('rejects %s with 400, storing nothing', async (_label, parseFile) => {
    const { tours, images, run } = setUp({ parseFile });

    const response = await run();

    expect(response.status).toBe(400);
    expect(response.jsonBody.error).toBe('errors.imageType');
    expect(images.calls).toEqual([]);
    expect(tours.calls.map((call) => call.operation)).toEqual(['read']);
  });

  it('returns the parser message for an upload the client got wrong', async () => {
    const parseFile = async () => {
      throw clientError('errors.fileSize');
    };
    const { run } = setUp({ parseFile });

    const response = await run();

    expect(response.status).toBe(400);
    expect(response.jsonBody.error).toBe('errors.fileSize');
  });

  it('rethrows a parser failure that is not the client’s fault', async () => {
    const parseFile = async () => {
      throw new Error('boom');
    };
    const { run } = setUp({ parseFile });

    await expect(run()).rejects.toThrow('boom');
  });

  it('creates the images array for a tour written before the field existed', async () => {
    const { run, storedImages } = setUp({ documents: [{ ...TOUR, images: undefined }] });

    const response = await run();

    expect(response.status).toBe(201);
    expect(storedImages()).toEqual([STORED_ENTRY]);
  });

  it('rolls both blobs back and rethrows when the entry cannot be written', async () => {
    const { tours, images, run, storedImages } = setUp();
    tours.failOn('patch', { error: cosmosError(503, 'service unavailable') });

    await expect(run()).rejects.toThrow('service unavailable');

    expect(images.names()).toEqual([]);
    expect(storedImages()).toEqual([]);
  });

  it('surfaces both errors when the entry write and the rollback fail', async () => {
    const { tours, images, run } = setUp();
    tours.failOn('patch', { error: cosmosError(503, 'cosmos down') });
    images.failOn('delete', { error: new Error('storage down'), blobName: THUMBNAIL_BLOB });

    const error = await run().catch((failure) => failure);

    expect(error).toBeInstanceOf(AggregateError);
    expect(error.message).toBe(
      `cosmos down; the rollback failed as well: Deleting the blobs of ${FULL_BLOB} failed`,
    );
    expect(images.names()).toEqual([THUMBNAIL_BLOB]);
  });

  it('deletes the stored size and writes no entry when the other upload fails', async () => {
    const { images, run, storedImages } = setUp();
    images.failOn('upload', { error: new Error('storage down'), blobName: THUMBNAIL_BLOB });

    const error = await run().catch((failure) => failure);

    expect(error).toBeInstanceOf(AggregateError);
    expect(error.message).toBe(`Uploading the blobs of ${FULL_BLOB} failed`);
    expect(error.errors.map((failure) => failure.message)).toEqual(['storage down']);
    expect(images.names()).toEqual([]);
    expect(storedImages()).toEqual([]);
  });

  it('accepts a 20th photo and refuses a 21st before parsing the upload', async () => {
    const entries = (count) =>
      Array.from({ length: count }, (_, index) => ({ id: `image-${index}` }));
    const parseFile = vi.fn(fileOf(JPEG));
    const nineteen = setUp({ documents: [{ ...TOUR, images: entries(19) }], parseFile });
    const twenty = setUp({ documents: [{ ...TOUR, images: entries(20) }], parseFile });

    expect((await nineteen.run()).status).toBe(201);
    parseFile.mockClear();
    const refused = await twenty.run();

    expect(refused.status).toBe(400);
    expect(refused.jsonBody.error).toBe('errors.tourImageLimit');
    expect(parseFile).not.toHaveBeenCalled();
    expect(twenty.images.calls).toEqual([]);
  });

  // Two uploads can both read 19 photos; the conditional append lets only one become the 20th.
  it('refuses the photo and rolls its blobs back when a concurrent upload filled the tour', async () => {
    const entries = (count) =>
      Array.from({ length: count }, (_, index) => ({ id: `image-${index}` }));
    const { tours, images, run, storedImages } = setUp({
      documents: [{ ...TOUR, images: entries(19) }],
    });
    tours.beforeNext('patch', () => tours.seed({ ...TOUR, images: entries(20) }));

    const response = await run();

    expect(response.status).toBe(400);
    expect(response.jsonBody.error).toBe('errors.tourImageLimit');
    expect(images.names()).toEqual([]);
    expect(storedImages()).toHaveLength(20);
  });

  it('appends only if the tour still carries the ETag it counted', async () => {
    const { tours, run } = setUp();
    const { _etag } = tours.stored(TOUR_ID, 'u1');

    await run();

    const patch = tours.calls.find((call) => call.operation === 'patch');
    expect(patch.options).toEqual({ accessCondition: { type: 'IfMatch', condition: _etag } });
  });

  it('creates the array when a concurrent upload has not, and appends when it has', async () => {
    const { tours, run, storedImages } = setUp({ documents: [{ ...TOUR, images: undefined }] });
    const concurrent = { id: 'concurrent', blobName: `u1/${TOUR_ID}/concurrent.jpg` };
    tours.beforeNext('patch', () => tours.seed({ ...TOUR, images: [concurrent] }));

    expect((await run()).status).toBe(201);

    expect(storedImages().map((entry) => entry.id)).toEqual(['concurrent', IMAGE_ID]);
  });

  it('answers 404 and rolls its blobs back when the tour is deleted during the upload', async () => {
    const { tours, images, run } = setUp();
    tours.beforeNext('patch', () => tours.item(TOUR_ID, 'u1').delete());

    const response = await run();

    expect(response.status).toBe(404);
    expect(response.jsonBody.error).toBe('errors.tourNotFound');
    expect(images.names()).toEqual([]);
  });

  it('answers 404 when the tour is deleted between a conflict and the second count', async () => {
    const { tours, images, run } = setUp();
    tours.failOn('patch', { error: cosmosError(412, 'Precondition failed') });
    tours.beforeNext('read', () => {});
    tours.beforeNext('read', () => tours.item(TOUR_ID, 'u1').delete());

    const response = await run();

    expect(response.status).toBe(404);
    expect(images.names()).toEqual([]);
  });

  it('gives up after ten conflicting writes, rolling its blobs back', async () => {
    const { tours, images, run } = setUp();
    tours.failOn('patch', { error: cosmosError(412, 'Precondition failed'), times: 10 });

    await expect(run()).rejects.toThrow('Precondition failed');

    expect(tours.calls.filter((call) => call.operation === 'patch')).toHaveLength(10);
    expect(images.names()).toEqual([]);
  });

  it("returns 404 for another user's tour that exists, storing nothing", async () => {
    const { tours, images, run, storedImages } = setUp();

    const response = await run(OTHER_TOUR_ID);

    expect(response.status).toBe(404);
    expect(response.jsonBody.error).toBe('errors.tourNotFound');
    expect(storedImages(OTHER_TOUR_ID, 'u2')).toEqual([]);
    expect(tours.calls).toEqual([{ operation: 'read', id: OTHER_TOUR_ID, partitionKey: 'u1' }]);
    expect(images.calls).toEqual([]);
  });

  it('returns 400 before any read when tourId is not a UUID', async () => {
    const { tours, run } = setUp();

    const response = await run('not-a-uuid');

    expect(response.status).toBe(400);
    expect(tours.calls).toEqual([]);
  });

  it('returns 401 without reading or storing anything when the caller is not signed in', async () => {
    const parseFile = vi.fn(fileOf(JPEG));
    const { tours, images, run } = setUp({ authenticate: signedOut, parseFile });

    const response = await run();

    expect(response.status).toBe(401);
    expect([...tours.calls, ...images.calls]).toEqual([]);
    expect(parseFile).not.toHaveBeenCalled();
  });

  describe('a photo sent again, as the first answer got lost', () => {
    const SENT_ID = '33333333-3333-4333-8333-333333333333';
    const SENT_BLOBS = [`u1/${TOUR_ID}/${SENT_ID}.jpg`, `u1/${TOUR_ID}/${SENT_ID}_thumb.jpg`];
    const SENT_ENTRY = { id: SENT_ID, blobName: SENT_BLOBS[0], lat: 48.1, lon: 11.5 };
    const send = { query: { imageId: SENT_ID } };

    it('stores the photo under the id the page gave it', async () => {
      const { images, run, storedImages } = setUp();

      const response = await run(TOUR_ID, send);

      expect(response.jsonBody.id).toBe(SENT_ID);
      expect(images.names()).toEqual(SENT_BLOBS);
      expect(storedImages()).toEqual([{ ...STORED_ENTRY, id: SENT_ID, blobName: SENT_BLOBS[0] }]);
    });

    it('answers what is stored, also in a full tour, and reads no upload', async () => {
      const others = Array.from({ length: 19 }, (_, index) => ({ id: `image-${index}` }));
      const parseFile = vi.fn(fileOf(JPEG));
      const { images, run, storedImages } = setUp({
        documents: [{ ...TOUR, images: [...others, SENT_ENTRY] }],
        parseFile,
      });

      const response = await run(TOUR_ID, send);

      expect(response.status).toBe(201);
      expect(response.jsonBody).toMatchObject({ id: SENT_ID, lat: 48.1, lon: 11.5 });
      expect(signedUrlParts(response.jsonBody.url)).toMatchObject({
        path: `/tour-images/${SENT_BLOBS[0]}`,
        expiresOn: SAS_EXPIRES_AT,
      });
      expect(parseFile).not.toHaveBeenCalled();
      expect(images.calls.filter(({ operation }) => operation !== 'sign')).toEqual([]);
      expect(storedImages()).toHaveLength(20);
    });

    it('records it once and keeps its blobs when both requests run at once', async () => {
      const { tours, images, run, storedImages } = setUp();
      tours.beforeNext('patch', () => tours.seed({ ...TOUR, images: [SENT_ENTRY] }));

      const response = await run(TOUR_ID, send);

      expect(response.status).toBe(201);
      expect(response.jsonBody.id).toBe(SENT_ID);
      expect(storedImages()).toEqual([SENT_ENTRY]);
      expect(images.names()).toEqual(SENT_BLOBS);
    });

    it('leaves the blobs of the one that was recorded when the other one fails', async () => {
      const { tours, images, run } = setUp();
      tours.beforeNext('patch', () => tours.seed({ ...TOUR, images: [SENT_ENTRY] }));
      tours.failOn('patch', { error: cosmosError(503, 'service unavailable') });

      await expect(run(TOUR_ID, send)).rejects.toThrow('service unavailable');

      expect(images.names()).toEqual(SENT_BLOBS);
    });

    it('refuses an id that is none before any read', async () => {
      const { tours, images, run } = setUp();

      const response = await run(TOUR_ID, { query: { imageId: '../other' } });

      expect(response).toEqual({ status: 400, jsonBody: { error: 'errors.invalidId' } });
      expect(tours.calls).toEqual([]);
      expect(images.calls).toEqual([]);
    });
  });

  describe('limits (#549)', () => {
    const GIGABYTE = 1024 ** 3;

    it('answers 429 before reading the photo once the rider is over the rate', async () => {
      const parseFile = vi.fn(fileOf(JPEG));
      const rateLimiter = { take: vi.fn(() => ({ allowed: false, retryAfterSeconds: 5 })) };
      const { images, run, storedImages } = setUp({ parseFile, rateLimiter });

      const response = await run();

      expect(response).toEqual({
        status: 429,
        headers: { 'Retry-After': '5' },
        jsonBody: { error: 'errors.rateLimited' },
      });
      expect(rateLimiter.take).toHaveBeenCalledWith('u1', { nowMs: NOW.getTime(), cost: 1 });
      expect(parseFile).not.toHaveBeenCalled();
      expect(images.calls).toEqual([]);
      expect(storedImages()).toEqual([]);
    });

    it('checks the rate only for a tour the caller owns', async () => {
      const rateLimiter = { take: vi.fn(() => ({ allowed: true })) };
      const { run } = setUp({ rateLimiter });

      expect((await run(OTHER_TOUR_ID)).status).toBe(404);
      expect(rateLimiter.take).not.toHaveBeenCalled();
    });

    it('counts the stored variants against the storage limit, storing nothing past it', async () => {
      const room = 5 * GIGABYTE - STORED_BYTES;
      const { run: fits } = setUp({ documents: [{ ...TOUR, gpxBytes: room }] });
      const overflowing = setUp({ documents: [{ ...TOUR, gpxBytes: room + 1 }] });

      expect((await fits()).status).toBe(201);
      expect(await overflowing.run()).toEqual({
        status: 400,
        jsonBody: { error: 'errors.storageLimit' },
      });
      expect(overflowing.images.calls).toEqual([]);
      expect(overflowing.storedImages()).toEqual([]);
    });

    // Deleted photos leave the storage limit at once, but are billed until the soft delete ends.
    it('counts the bytes of stored photos per rider, storing nothing past the allowance', async () => {
      const byteLimiter = createRateLimiter({
        capacity: 2 * STORED_BYTES,
        refillIntervalMs: 1000,
      });
      const { images, run, storedImages } = setUp({
        byteLimiters: limitersWith(byteLimiter),
        newId: idsInOrder(IMAGE_ID, OTHER_TOUR_ID, TOUR_ID),
      });
      expect((await run()).status).toBe(201);
      expect((await run()).status).toBe(201);
      const callsBefore = images.calls.length;

      expect(await run()).toEqual({
        status: 429,
        headers: { 'Retry-After': String(STORED_BYTES) },
        jsonBody: { error: 'errors.rateLimited' },
      });
      expect(images.calls).toHaveLength(callsBefore);
      expect(storedImages()).toHaveLength(2);
    });

    it('takes nothing off the allowance for a photo the storage limit refuses', async () => {
      const byteLimiter = { take: vi.fn(() => ({ allowed: true })) };
      const { run } = setUp({
        documents: [{ ...TOUR, gpxBytes: 5 * GIGABYTE }],
        byteLimiters: limitersWith(byteLimiter),
      });

      expect((await run()).status).toBe(400);
      expect(byteLimiter.take).not.toHaveBeenCalled();
    });

    it('lets a photo onto a rider at the tour limit', async () => {
      const documents = [
        TOUR,
        ...Array.from({ length: 999 }, (_, index) => ({ id: `t${index}`, userId: 'u1' })),
      ];
      const { run } = setUp({ documents });

      expect((await run()).status).toBe(201);
    });

    it.each([
      ['refuses a photo past the space limit of a rider', { id: 'u1' }, 400],
      ['takes the same photo from the admin', { id: 'u1', role: 'admin' }, 201],
    ])('%s', async (_label, user, status) => {
      const { run } = setUp({
        users: [user, limitsItem({ riderIds: ['u1'] })],
        documents: [{ ...TOUR, gpxBytes: 250 * MEBIBYTE }],
      });

      expect((await run()).status).toBe(status);
    });

    // An account from before there were documents: its own tour is what makes it a rider.
    it('takes a photo from a rider without a document', async () => {
      const { run } = setUp({ users: [limitsItem({ riderIds: ['u1'] })] });

      expect((await run()).status).toBe(201);
    });
  });
});
