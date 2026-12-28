'use strict';

const { nameOwnCover, signedOwnCover } = require('./ownCover');
const { cosmosError, fakeCollectionsContainer } = require('../../test/fakes/cosmosContainer');
const { COLLECTION_ID, collectionDocument } = require('../../test/fixtures/collections');

const COVER_ID = 'cover-1';

function setUp(document = collectionDocument()) {
  const collections = fakeCollectionsContainer([document]);
  const stored = () => collections.stored(COLLECTION_ID, 'u1');
  const name = (coverId = COVER_ID) =>
    nameOwnCover(collections, { collection: stored(), userId: 'u1', coverId });
  return { collections, stored, name };
}

describe('nameOwnCover', () => {
  it('names the first one, and leaves the revision to the saves of the app', async () => {
    const before = collectionDocument({ schemaVersion: 4 });
    const { stored, name } = setUp(before);

    expect(await name()).toEqual({ isGone: false, replacedId: '' });

    expect(stored()).toMatchObject({ ...before, schemaVersion: 9, ownCoverId: COVER_ID });
  });

  it('says which one it replaced, also when there is none any more', async () => {
    const { stored, name } = setUp(collectionDocument({ ownCoverId: 'cover-0' }));

    expect(await name('')).toEqual({ isGone: false, replacedId: 'cover-0' });
    expect(stored().ownCoverId).toBe('');
  });

  it('keeps what was saved meanwhile, and replaces the cover that was named meanwhile', async () => {
    const { collections, stored, name } = setUp();
    collections.beforeNext('patch', () =>
      collections.item(COLLECTION_ID, 'u1').patch([
        { op: 'set', path: '/name', value: 'Renamed' },
        { op: 'set', path: '/ownCoverId', value: 'cover-0' },
      ]),
    );

    expect(await name()).toEqual({ isGone: false, replacedId: 'cover-0' });
    expect(stored()).toMatchObject({ name: 'Renamed', ownCoverId: COVER_ID });
  });

  it('says that the collection is gone', async () => {
    const { collections, name } = setUp();
    collections.beforeNext('patch', () => collections.item(COLLECTION_ID, 'u1').delete());

    expect(await name()).toMatchObject({ isGone: true });
  });

  it('says so too where a conflict is followed by a deletion', async () => {
    const { collections, name } = setUp();
    collections.failOn('patch', { error: cosmosError(412, 'Precondition failed') });
    collections.beforeNext('read', () => collections.item(COLLECTION_ID, 'u1').delete());

    expect(await name()).toEqual({ isGone: true, replacedId: '' });
  });

  it('gives up after ten conflicts', async () => {
    const { collections, name } = setUp();
    collections.failOn('patch', { error: cosmosError(412, 'Precondition failed'), times: 10 });

    await expect(name()).rejects.toThrow(
      `Precondition failed 10 times naming the cover of ${COLLECTION_ID}`,
    );
  });

  it('takes the tenth attempt', async () => {
    const { collections, name } = setUp();
    collections.failOn('patch', { error: cosmosError(412, 'Precondition failed'), times: 9 });

    expect(await name()).toMatchObject({ isGone: false });
  });

  it('passes on any other failure', async () => {
    const { collections, name } = setUp();
    collections.failOn('patch', { error: cosmosError(503, 'cosmos down') });

    await expect(name()).rejects.toThrow('cosmos down');
  });
});

describe('signedOwnCover', () => {
  const signUrl = async (blobName) => `https://blob/${blobName}?sig=x`;

  it("links both sizes, named from the caller's id", async () => {
    expect(await signedOwnCover({ ownCoverId: COVER_ID }, { userId: 'u1', signUrl })).toEqual({
      id: COVER_ID,
      url: 'https://blob/u1/covers/cover-1.jpg?sig=x',
      thumbUrl: 'https://blob/u1/covers/cover-1_thumb.jpg?sig=x',
    });
  });

  it.each([[{}], [{ ownCoverId: '' }]])('is undefined for %j', async (document) => {
    expect(await signedOwnCover(document, { userId: 'u1', signUrl })).toBeUndefined();
  });
});
