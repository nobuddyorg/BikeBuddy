'use strict';

const { UnreadableImageError } = require('./decodeImage');
const { readPicture, decodedOrRefused, deleteVariants, storeVariants } = require('./pictureUpload');
const { fakeImagesContainer } = require('../../test/fakes/blobContainer');

const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);
const TEXT = Buffer.from('hello world');
const VARIANTS = { full: Buffer.from('full'), thumbnail: Buffer.from('thumb') };
const refusal = (key) => ({ response: { status: 400, jsonBody: { error: key } } });

describe('readPicture', () => {
  it('hands on the bytes of a JPEG', async () => {
    const request = {};
    const parseFile = vi.fn(async () => ({ mimeType: 'image/jpeg', buffer: JPEG }));

    expect(await readPicture(request, parseFile)).toEqual({ buffer: JPEG });
    expect(parseFile).toHaveBeenCalledWith(request);
  });

  it.each([
    ['is declared as something else', { mimeType: 'text/plain', buffer: JPEG }],
    ['is no picture whatever it is declared as', { mimeType: 'image/jpeg', buffer: TEXT }],
  ])('refuses a file that %s', async (_label, file) => {
    expect(await readPicture({}, async () => file)).toEqual(refusal('errors.imageType'));
  });

  it("answers what the client got wrong, and rethrows what is not the client's fault", async () => {
    const failWith = (failure) => async () => {
      throw failure;
    };
    const wrong = Object.assign(new Error('errors.fileSize'), { status: 400 });

    expect(await readPicture({}, failWith(wrong))).toEqual(refusal('errors.fileSize'));
    await expect(readPicture({}, failWith(new Error('broken')))).rejects.toThrow('broken');
  });
});

describe('decodedOrRefused', () => {
  it('hands on what was decoded', async () => {
    expect(await decodedOrRefused(async () => VARIANTS)).toEqual({ decoded: VARIANTS });
  });

  it('refuses a picture that cannot be read, and logs why', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});

    const decoded = decodedOrRefused(async () => {
      throw new UnreadableImageError('too many scans');
    });

    expect(await decoded).toEqual(refusal('errors.imageUnreadable'));
    expect(warn).toHaveBeenCalledWith('upload: unreadable photo (too many scans)');
  });

  it('rethrows any other failure', async () => {
    const decoded = decodedOrRefused(async () => {
      throw new Error('out of memory');
    });

    await expect(decoded).rejects.toThrow('out of memory');
  });
});

describe('storeVariants', () => {
  it('stores both sizes for good, and rolls nothing back', async () => {
    const container = fakeImagesContainer();
    const rollback = vi.fn();

    await storeVariants(container, { blobName: 'u1/a.jpg', variants: VARIANTS, rollback });

    const stored = { contentType: 'image/jpeg', cacheControl: 'private, max-age=3600, immutable' };
    expect(container.blob('u1/a.jpg')).toEqual({ data: VARIANTS.full, ...stored });
    expect(container.blob('u1/a_thumb.jpg')).toEqual({ data: VARIANTS.thumbnail, ...stored });
    expect(rollback).not.toHaveBeenCalled();
  });

  it('rolls back once both have settled, where one fails', async () => {
    const container = fakeImagesContainer();
    container.failOn('upload', { error: new Error('storage down'), blobName: 'u1/a.jpg' });
    const rollback = vi.fn(async () => expect(container.names()).toEqual(['u1/a_thumb.jpg']));

    const storing = storeVariants(container, {
      blobName: 'u1/a.jpg',
      variants: VARIANTS,
      rollback,
    });

    await expect(storing).rejects.toThrow('Uploading the blobs of u1/a.jpg failed');
    expect(rollback).toHaveBeenCalledOnce();
  });
});

describe('deleteVariants', () => {
  it('deletes both sizes and nothing else', async () => {
    const container = fakeImagesContainer(['u1/a.jpg', 'u1/a_thumb.jpg', 'u1/b.jpg']);

    await deleteVariants(container, 'u1/a.jpg');

    expect(container.names()).toEqual(['u1/b.jpg']);
  });

  it('deletes the other one where one fails, and says so', async () => {
    const container = fakeImagesContainer(['u1/a.jpg', 'u1/a_thumb.jpg']);
    container.failOn('delete', { error: new Error('storage down'), blobName: 'u1/a.jpg' });

    await expect(deleteVariants(container, 'u1/a.jpg')).rejects.toThrow(
      'Deleting the blobs of u1/a.jpg failed',
    );
    expect(container.names()).toEqual(['u1/a.jpg']);
  });
});
