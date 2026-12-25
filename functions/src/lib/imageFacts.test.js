'use strict';

const sharp = require('sharp');
const { sharpnessOf, lookOf, imageFacts } = require('./imageFacts');
const { UnreadableImageError } = require('./decodeImage');
const { detailedJpeg } = require('../../test/fixtures/jpegs');

const grey = (...rows) => ({
  data: Uint8Array.from(rows.flat()),
  info: { width: rows[0].length, height: rows.length },
});

describe('sharpnessOf', () => {
  it('is 0 for an even surface and for an even slope', () => {
    expect(sharpnessOf(grey([7, 7, 7, 7], [7, 7, 7, 7], [7, 7, 7, 7]))).toBe(0);
    expect(sharpnessOf(grey([0, 9, 18, 27], [1, 10, 19, 28], [2, 11, 20, 29]))).toBe(0);
  });

  it('is the variance of how far each inner pixel stands out from its four neighbours', () => {
    // Inner pixels: 2 + 3 + 0 + 5 - 4 = 6 and 4 + 1 + 6 + 7 - 0 = 18, so 6 either side of 12.
    expect(sharpnessOf(grey([90, 2, 4, 91], [3, 1, 0, 6], [92, 5, 7, 93]))).toBe(36);
  });

  it('takes in every inner row and no pixel at the border', () => {
    const picture = grey([50, 1, 60], [2, 0, 3], [4, 0, 5], [70, 6, 80]);
    // 1 + 2 + 3 + 0 = 6 and 0 + 4 + 5 + 6 = 15: 4.5 either side of 10.5.
    expect(sharpnessOf(picture)).toBe(20.3);
  });

  it('is 0 for a picture too narrow or too flat to have an inner pixel', () => {
    expect(sharpnessOf(grey([1, 200]))).toBe(0);
    expect(sharpnessOf(grey([1], [200], [3]))).toBe(0);
  });
});

describe('lookOf', () => {
  const rowsOf = (row) => Uint8Array.from(Array.from({ length: 8 }, () => row).flat());

  it('sets a bit where a row gets brighter, and none where it stays or gets darker', () => {
    expect(lookOf(rowsOf([1, 2, 3, 4, 5, 6, 7, 8, 9]))).toBe('ffffffffffffffff');
    expect(lookOf(rowsOf([9, 8, 7, 6, 5, 4, 3, 2, 1]))).toBe('0000000000000000');
    expect(lookOf(rowsOf([5, 5, 5, 5, 5, 5, 5, 5, 5]))).toBe('0000000000000000');
    expect(lookOf(rowsOf([5, 6, 5, 6, 5, 5, 5, 5, 6]))).toBe('a1a1a1a1a1a1a1a1');
  });

  it('never compares the end of a row with the start of the next, and keeps leading zeros', () => {
    const rows = [
      [0, 0, 0, 0, 0, 0, 0, 0, 0],
      [9, 9, 9, 9, 9, 9, 9, 9, 9],
      ...Array.from({ length: 5 }, () => [0, 0, 0, 0, 0, 0, 0, 0, 0]),
      [0, 0, 0, 0, 0, 0, 0, 0, 1],
    ];
    expect(lookOf(Uint8Array.from(rows.flat()))).toBe('0000000000000001');
  });
});

describe('imageFacts', () => {
  const differingBits = (one, other) =>
    (BigInt(`0x${one}`) ^ BigInt(`0x${other}`)).toString(2).replaceAll('0', '').length;

  it('tells the size, the sharpness and the look of a picture', async () => {
    expect(await imageFacts(await detailedJpeg({ width: 600, height: 400 }))).toStrictEqual({
      width: 600,
      height: 400,
      sharpness: expect.any(Number),
      look: expect.stringMatching(/^[0-9a-f]{16}$/),
    });
  });

  it('gives a look within 4 bits for one picture at two sizes, and another for another', async () => {
    const large = await imageFacts(await detailedJpeg({ width: 2000, height: 1500 }));
    const small = await imageFacts(await detailedJpeg({ width: 320, height: 240 }));
    const other = await imageFacts(await detailedJpeg({ width: 2000, height: 1500, seed: 2 }));

    expect(differingBits(large.look, small.look)).toBeLessThanOrEqual(4);
    expect(differingBits(large.look, other.look)).toBeGreaterThanOrEqual(10);
  });

  it('puts a blurred copy below the sharp picture', async () => {
    const stripes = Uint8Array.from({ length: 256 * 256 }, (_, at) => ((at >> 3) % 2) * 255);
    const picture = sharp(stripes, { raw: { width: 256, height: 256, channels: 1 } }).jpeg();
    const [sharpCopy, blurred] = await Promise.all([
      picture.clone().toBuffer(),
      picture.clone().blur(4).toBuffer(),
    ]);

    const inFocus = (await imageFacts(sharpCopy)).sharpness;
    expect((await imageFacts(blurred)).sharpness).toBeLessThan(inFocus / 10);
  });

  // Fitted into 256 × 256: a wide or tall picture is neither cropped nor stretched.
  it.each([
    ['larger', { width: 1024, height: 512 }, { width: 256, height: 128 }],
    ['tall', { width: 512, height: 1024 }, { width: 128, height: 256 }],
    ['smaller, which stays as it is', { width: 100, height: 60 }, { width: 100, height: 60 }],
  ])('measures the sharpness on a copy of one size: %s', async (_label, size, copySize) => {
    const picture = await detailedJpeg(size);
    const copy = await sharp(picture)
      .greyscale()
      .resize(copySize)
      .raw()
      .toBuffer({ resolveWithObject: true });

    expect((await imageFacts(picture)).sharpness).toBe(sharpnessOf(copy));
    expect(sharpnessOf(copy)).toBeGreaterThan(0);
  });

  it('measures a picture of one pixel', async () => {
    const pixel = await sharp({ create: { width: 1, height: 1, channels: 3, background: '#fff' } })
      .jpeg()
      .toBuffer();

    expect(await imageFacts(pixel)).toStrictEqual({
      width: 1,
      height: 1,
      sharpness: 0,
      look: '0000000000000000',
    });
  });

  it('calls bytes that are not a picture unreadable', async () => {
    await expect(imageFacts(Buffer.from('not an image'))).rejects.toBeInstanceOf(
      UnreadableImageError,
    );
  });
});
