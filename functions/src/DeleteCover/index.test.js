'use strict';

const { deleteCover } = require('./index');
const { cosmosError, fakeCollectionsContainer } = require('../../test/fakes/cosmosContainer');
const { fakeImagesContainer } = require('../../test/fakes/blobContainer');
const { signedInAs, signedOut } = require('../../test/fakes/collaborators');
const { collectionDocument } = require('../../test/fixtures/collections');

const COVER_ID = 'cover-1';
const BLOBS = [`u1/covers/${COVER_ID}.jpg`, `u1/covers/${COVER_ID}_thumb.jpg`];
const PICTURED = collectionDocument({ ownCoverId: COVER_ID });
const FOREIGN = collectionDocument({
  id: '99999999-9999-4999-8999-999999999999',
  userId: 'u2',
  ownCoverId: COVER_ID,
});

function setUp({ document = PICTURED, authenticate = signedInAs('u1') } = {}) {
  const collections = fakeCollectionsContainer([document, FOREIGN]);
  const images = fakeImagesContainer([...BLOBS, 'u1/covers/other.jpg']);
  const run = (collectionId = document.id) =>
    deleteCover(
      { params: { collectionId } },
      {
        authenticate,
        collectionsContainer: () => collections,
        imagesContainer: async () => images,
      },
    );
  return { collections, images, run, stored: () => collections.stored(document.id, 'u1') };
}

describe('DELETE /api/v1/collections/{collectionId}/cover', () => {
  it('forgets the picture first and then deletes it, and no other', async () => {
    const { collections, images, run, stored } = setUp();
    collections.beforeNext('patch', () => expect(images.names()).toHaveLength(3));

    expect(await run()).toEqual({ status: 204 });

    expect(stored()).toMatchObject({ name: PICTURED.name, ownCoverId: '', cover: PICTURED.cover });
    expect(images.names()).toEqual(['u1/covers/other.jpg']);
  });

  it('answers 204 where there is none', async () => {
    const { images, run } = setUp({ document: collectionDocument() });

    expect(await run()).toEqual({ status: 204 });
    expect(images.calls).toEqual([]);
  });

  it('keeps the picture where the document could not be written', async () => {
    const { collections, images, run } = setUp();
    collections.failOn('patch', { error: cosmosError(503, 'cosmos down') });

    await expect(run()).rejects.toThrow('cosmos down');
    expect(images.calls).toEqual([]);
  });

  it('answers 404 where the collection is deleted meanwhile', async () => {
    const { collections, run } = setUp();
    collections.beforeNext('patch', () => collections.item(PICTURED.id, 'u1').delete());

    expect(await run()).toEqual({
      status: 404,
      jsonBody: { error: 'errors.collectionNotFound' },
    });
  });

  it("answers 404 for another rider's collection and 401 without a caller, deleting nothing", async () => {
    const other = setUp();
    const nobody = setUp({ authenticate: signedOut });

    expect((await other.run(FOREIGN.id)).status).toBe(404);
    expect((await nobody.run()).status).toBe(401);
    expect([...other.images.calls, ...nobody.images.calls]).toEqual([]);
  });
});
