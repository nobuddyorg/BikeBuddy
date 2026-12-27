'use strict';

const sharp = require('sharp');
const { UnreadableImageError, decodeImage } = require('./decodeImage');
const { plainJpeg } = require('../../test/fixtures/jpegs');

const readMetadata = (image) => image.metadata();

describe('decodeImage', () => {
  it('answers with what is read from the image', async () => {
    expect(await decodeImage(await plainJpeg(), { read: readMetadata })).toMatchObject({
      format: 'jpeg',
      width: 8,
    });
  });

  it('reads bare pixels when told their shape', async () => {
    const raw = { width: 2, height: 3, channels: 1 };

    expect(await decodeImage(Buffer.alloc(6), { read: readMetadata, raw })).toMatchObject({
      width: 2,
      height: 3,
    });
  });

  it('calls bytes sharp cannot read an unreadable image, and keeps the reason', async () => {
    const decoding = decodeImage(Buffer.from('not an image'), { read: readMetadata });

    await expect(decoding).rejects.toBeInstanceOf(UnreadableImageError);
    await expect(decoding).rejects.toMatchObject({
      name: 'UnreadableImageError',
      message: expect.stringContaining('unsupported image format'),
      cause: expect.any(Error),
    });
  });

  it('calls an image of more pixels than allowed unreadable', async () => {
    const buffer = await plainJpeg();

    await expect(
      decodeImage(buffer, { read: readMetadata, maxInputPixels: 63 }),
    ).rejects.toBeInstanceOf(UnreadableImageError);
    expect(await decodeImage(buffer, { read: readMetadata, maxInputPixels: 64 })).toBeDefined();
  });

  it('keeps nothing of a photo in memory once it is read', async () => {
    await decodeImage(await plainJpeg(), { read: (image) => image.png().toBuffer() });

    expect(sharp.cache()).toMatchObject({ memory: { current: 0, max: 0 }, items: { max: 0 } });
  });

  it.each([
    'VipsJpeg: Insufficient Memory (case 4)',
    'glib: Error creating thread: Resource temporarily unavailable',
  ])('passes on that the server ran short, which is no fault of the image: %s', async (message) => {
    const shortage = new Error(message);
    const read = async () => {
      throw shortage;
    };

    await expect(decodeImage(await plainJpeg(), { read })).rejects.toBe(shortage);
  });
});
