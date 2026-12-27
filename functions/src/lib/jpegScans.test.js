'use strict';

const sharp = require('sharp');
const { countScans } = require('./jpegScans');
const { jpegOfScans, jpegWithExifPayload, plainJpeg } = require('../../test/fixtures/jpegs');

const END_OF_IMAGE = Buffer.from([0xff, 0xd9]);

describe('countScans', () => {
  it('is 1 for an ordinary photo, and more for a progressive one', async () => {
    const photo = await plainJpeg();
    const progressive = await sharp(photo).jpeg({ progressive: true }).toBuffer();

    expect(countScans(photo)).toBe(1);
    expect(countScans(progressive)).toBeGreaterThan(5);
    expect(countScans(progressive)).toBeLessThan(15);
  });

  it('counts every scan, whatever stands in its pixel data', () => {
    // A written 0xff, both ends of the restart markers, TEM, and a filler before the next marker.
    const pixels = [0x12, 0xff, 0x00, 0xda, 0xff, 0xd0, 0xda, 0xff, 0xd7, 0xda, 0xff, 0x01, 0xda];

    expect(countScans(jpegOfScans(3, { pixels: [...pixels, 0xff] }))).toBe(3);
  });

  it('counts no scan of a preview inside a segment, whichever it is', async () => {
    const preview = [...jpegOfScans(4)];
    // A Huffman table: the lowest of the codes that a photo uses.
    const table = [0xff, 0xc4, 0x00, preview.length + 2, ...preview];
    const photo = jpegOfScans(2);

    expect(countScans(await jpegWithExifPayload(jpegOfScans(4)))).toBe(1);
    expect(
      countScans(Buffer.concat([photo.subarray(0, 2), Buffer.from(table), photo.subarray(2)])),
    ).toBe(2);
  });

  it('counts nothing behind the end of the picture', () => {
    const emptySegment = Buffer.from([0x00, 0x02]);
    const moreScans = jpegOfScans(4).subarray(2);

    expect(countScans(Buffer.concat([jpegOfScans(2), emptySegment, moreScans]))).toBe(2);
  });

  it('counts what there is in a file that breaks off', () => {
    const whole = jpegOfScans(2);
    const withoutEnd = whole.subarray(0, -END_OF_IMAGE.length);

    expect(countScans(withoutEnd)).toBe(2);
    for (let length = 0; length < whole.length; length++) {
      expect(countScans(whole.subarray(0, length))).toBeLessThanOrEqual(2);
    }
  });
});
