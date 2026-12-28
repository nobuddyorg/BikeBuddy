'use strict';

const sharp = require('sharp');
const { uploadCover } = require('./index');
const { UnreadableImageError } = require('../lib/decodeImage');
const { createRateLimiter } = require('../lib/rateLimit');
const { MAX_STORED_BYTES_PER_USER } = require('../lib/userQuota');
const { cosmosError, fakeCollectionsContainer } = require('../../test/fakes/cosmosContainer');
const { fakeImagesContainer } = require('../../test/fakes/blobContainer');
const { riderStores } = require('../../test/fakes/riderStores');
const {
  signedInAs,
  signedOut,
  fixedClock,
  idsInOrder,
  signedUrlParts,
} = require('../../test/fakes/collaborators');
const { detailedJpeg } = require('../../test/fixtures/jpegs');
const { COLLECTION_ID, collectionDocument } = require('../../test/fixtures/collections');
const { TRIP_ID, tripDocument } = require('../../test/fixtures/trips');

const COVER_ID = 'cover-1';
const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);
const VARIANTS = { full: Buffer.from('full-bytes'), thumbnail: Buffer.from('thumbnail-bytes') };
const BLOBS = [`u1/covers/${COVER_ID}.jpg`, `u1/covers/${COVER_ID}_thumb.jpg`];
const OLD_BLOBS = ['u1/covers/cover-0.jpg', 'u1/covers/cover-0_thumb.jpg'];
const FOREIGN = collectionDocument({ id: '99999999-9999-4999-8999-999999999999', userId: 'u2' });
const ALWAYS = { take: () => ({ allowed: true }) };
const fileOf = (buffer) => async () => ({ mimeType: 'image/jpeg', buffer });

function setUp({ document = collectionDocument(), tours, blobs, ...overrides } = {}) {
  const { collaborators } = riderStores({ tours });
  const collections = fakeCollectionsContainer([document, FOREIGN]);
  const images = fakeImagesContainer(blobs);
  const run = (collectionId = document.id) =>
    uploadCover(
      { params: { collectionId } },
      {
        authenticate: signedInAs('u1'),
        usersContainer: collaborators.usersContainer,
        toursContainer: collaborators.toursContainer,
        collectionsContainer: () => collections,
        imagesContainer: async () => images,
        parseFile: fileOf(JPEG),
        resize: async () => VARIANTS,
        rateLimiter: ALWAYS,
        byteLimiters: { full: ALWAYS, small: ALWAYS },
        newId: idsInOrder(COVER_ID),
        now: fixedClock,
        ...overrides,
      },
    );
  const stored = () => collections.stored(document.id, 'u1');
  return { collections, images, run, stored };
}

const errorOf = ({ status, jsonBody }) => [status, jsonBody.error];

describe('POST /api/v1/collections/{collectionId}/cover', () => {
  it.each([
    ['collection without a ride', collectionDocument({ tourIds: [], cover: undefined })],
    ['trip that is only planned', tripDocument()],
  ])('gives a %s a picture, answered with links to read it', async (_label, document) => {
    const { images, run, stored } = setUp({ document });

    const { status, jsonBody } = await run();

    expect(status).toBe(201);
    expect(images.names()).toEqual(BLOBS);
    expect(stored().ownCoverId).toBe(COVER_ID);
    expect(jsonBody.ownCover.id).toBe(COVER_ID);
    const links = [jsonBody.ownCover.url, jsonBody.ownCover.thumbUrl].map(signedUrlParts);
    expect(links.map(({ path }) => path)).toEqual(BLOBS.map((name) => `/tour-images/${name}`));
    for (const { permissions, resource } of links)
      expect([permissions, resource]).toEqual(['r', 'b']);
  });

  it('stores a smaller copy without what the camera wrote into the picture', async () => {
    const { images, run } = setUp({
      resize: undefined,
      parseFile: async () => ({
        mimeType: 'image/jpeg',
        buffer: await sharp(await detailedJpeg({ width: 2400, height: 1200 }))
          .withExif({ IFD0: { Copyright: 'the camera' } })
          .jpeg()
          .toBuffer(),
      }),
    });

    expect((await run()).status).toBe(201);

    const metadata = await sharp(images.blob(BLOBS[0]).data).metadata();
    expect(metadata).toMatchObject({ width: 2000, height: 1000 });
    expect(metadata.exif).toBeUndefined();
  });

  it('drops the picture it replaces, once the new one is named', async () => {
    const { collections, images, run } = setUp({
      document: collectionDocument({ ownCoverId: 'cover-0' }),
      blobs: OLD_BLOBS,
    });
    collections.beforeNext('patch', () =>
      expect(images.names()).toEqual([...OLD_BLOBS, ...BLOBS].sort()),
    );

    expect((await run()).status).toBe(201);

    expect(images.names()).toEqual(BLOBS);
  });

  it('rolls the picture back where it cannot be named, and keeps the one before', async () => {
    const { collections, images, run, stored } = setUp({
      document: collectionDocument({ ownCoverId: 'cover-0' }),
      blobs: OLD_BLOBS,
    });
    collections.failOn('patch', { error: cosmosError(503, 'cosmos down') });

    await expect(run()).rejects.toThrow('cosmos down');

    expect(images.names()).toEqual(OLD_BLOBS);
    expect(stored().ownCoverId).toBe('cover-0');
  });

  it('keeps the picture that was named, though the answer to that got lost', async () => {
    const { collections, images, run } = setUp();
    collections.beforeNext('patch', async () => {
      const operations = [{ op: 'set', path: '/ownCoverId', value: COVER_ID }];
      await collections.item(COLLECTION_ID, 'u1').patch(operations);
      throw cosmosError(503, 'no answer');
    });

    await expect(run()).rejects.toThrow('no answer');

    expect(images.names()).toEqual(BLOBS);
  });

  it('names no picture that could not be stored', async () => {
    const { images, run, stored } = setUp();
    images.failOn('upload', { error: new Error('storage down'), blobName: BLOBS[1] });

    await expect(run()).rejects.toThrow('Uploading the blobs');

    expect(images.names()).toEqual([]);
    expect(stored()).not.toHaveProperty('ownCoverId');
  });

  it('answers 404 and leaves no picture where the trip is deleted meanwhile', async () => {
    const { collections, images, run } = setUp({ document: tripDocument() });
    collections.beforeNext('patch', () => collections.item(TRIP_ID, 'u1').delete());

    expect(errorOf(await run())).toEqual([404, 'errors.collectionNotFound']);
    expect(images.names()).toEqual([]);
  });

  it('refuses a file that is no picture, and one that cannot be read', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const noPicture = setUp({ parseFile: fileOf(Buffer.from('hello')) });
    const unreadable = setUp({
      resize: async () => {
        throw new UnreadableImageError('broken');
      },
    });

    expect(errorOf(await noPicture.run())).toEqual([400, 'errors.imageType']);
    expect(errorOf(await unreadable.run())).toEqual([400, 'errors.imageUnreadable']);
    expect([...noPicture.images.calls, ...unreadable.images.calls]).toEqual([]);
  });

  it('counts as an upload: refused before it is read once the rider is over the rate', async () => {
    const parseFile = vi.fn(fileOf(JPEG));
    const { run } = setUp({
      parseFile,
      rateLimiter: createRateLimiter({ capacity: 1, refillIntervalMs: 60_000 }),
    });

    expect((await run()).status).toBe(201);
    expect(errorOf(await run())).toEqual([429, 'errors.rateLimited']);
    expect(parseFile).toHaveBeenCalledOnce();
  });

  it('is refused to a rider whose space is used up, storing nothing', async () => {
    const { images, run } = setUp({
      tours: [{ id: 't1', userId: 'u1', gpxBytes: MAX_STORED_BYTES_PER_USER }],
    });

    expect(errorOf(await run())).toEqual([400, 'errors.storageLimit']);
    expect(images.calls).toEqual([]);
  });

  it('counts both stored sizes against what a rider may upload', async () => {
    const take = vi.fn(() => ({ allowed: true }));
    const { run } = setUp({ byteLimiters: { full: { take }, small: { take } } });

    await run();

    expect(take).toHaveBeenCalledWith('u1', expect.objectContaining({ cost: 25 }));
  });

  it("answers 404 for another rider's collection and 401 without a caller, storing nothing", async () => {
    const other = setUp();
    const nobody = setUp({ authenticate: signedOut });

    expect((await other.run(FOREIGN.id)).status).toBe(404);
    expect((await nobody.run()).status).toBe(401);
    expect([...other.images.calls, ...nobody.images.calls]).toEqual([]);
    expect(nobody.collections.calls).toEqual([]);
  });
});
