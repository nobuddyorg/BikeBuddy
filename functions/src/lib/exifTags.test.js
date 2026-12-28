'use strict';

const fc = require('fast-check');
const { readExifTags } = require('./exifTags');
const { TABLES_AT, TYPES, exifBlock, overclaimingExif } = require('../../test/fixtures/exifBlocks');

const taken = { tag: 0x9003, type: TYPES.text, value: '2027:06:04 14:20:11\0' };
const latitude = {
  tag: 2,
  type: TYPES.rational,
  value: [
    [48, 1],
    [8, 1],
    [3075, 100],
  ],
};
const position = [
  { tag: 1, type: TYPES.text, value: 'S\0' },
  latitude,
  { tag: 3, type: TYPES.text, value: 'W\0' },
  {
    tag: 4,
    type: TYPES.rational,
    value: [
      [11, 1],
      [34, 1],
      [1, 2],
    ],
  },
];
const latitudeIn = (block) => readExifTags(block).GPSInfo.GPSLatitude;

describe('readExifTags', () => {
  it.each([
    ['little-endian', false],
    ['big-endian', true],
  ])('reads the position and the time of a %s block', (_label, bigEndian) => {
    const block = exifBlock({ bigEndian, photo: [taken], gps: position });
    const tags = {
      GPSInfo: {
        GPSLatitudeRef: 'S',
        GPSLatitude: [48, 8, 30.75],
        GPSLongitudeRef: 'W',
        GPSLongitude: [11, 34, 0.5],
      },
      DateTimeOriginal: '2027:06:04 14:20:11',
    };

    expect(readExifTags(block)).toEqual(tags);
    expect(readExifTags(Buffer.concat([Buffer.from('Exif\0\0'), block]))).toEqual(tags);
  });

  it('leaves undefined what the block does not hold', () => {
    const nowhere = {
      GPSLatitudeRef: undefined,
      GPSLatitude: undefined,
      GPSLongitudeRef: undefined,
      GPSLongitude: undefined,
    };

    expect(readExifTags(exifBlock({}))).toStrictEqual({
      GPSInfo: nowhere,
      DateTimeOriginal: undefined,
    });
    expect(readExifTags(exifBlock({ photo: [taken] })).GPSInfo).toStrictEqual(nowhere);
  });

  it('reads no entry past the number its table gives', () => {
    const block = exifBlock({ photo: [taken] });
    block.writeUInt16LE(0, TABLES_AT.photo);

    expect(readExifTags(block).DateTimeOriginal).toBeUndefined();
  });

  it('takes only as many parts as a coordinate counts, and three at most', () => {
    const counting = (count) => latitudeIn(exifBlock({ gps: [{ ...latitude, count }] }));

    expect(counting(1)).toEqual([48]);
    expect(counting(2)).toEqual([48, 8]);
    expect(counting(4_000_000_000)).toEqual([48, 8, 30.75]);
    expect(counting(0)).toBeUndefined();
  });

  it('takes a coordinate in signed rationals, and none in another type', () => {
    const typed = (type) => latitudeIn(exifBlock({ gps: [{ ...latitude, type }] }));

    expect(typed(TYPES.signedRational)).toEqual([48, 8, 30.75]);
    expect(typed(TYPES.text)).toBeUndefined();
  });

  it('reads no number from a value that the end of the block cuts off', () => {
    const block = exifBlock({ gps: [latitude] });

    expect(latitudeIn(block.subarray(0, -1))).toEqual([48, 8, Infinity]);
    expect(latitudeIn(block.subarray(0, -16))).toEqual([48, NaN, NaN]);
  });

  it.each(['II+\0 and more', 'MM*\0 and more', 'XX*\0 and more', 'II', ''])(
    'refuses a block that is no TIFF: %j',
    (text) => {
      expect(() => readExifTags(Buffer.from(text, 'latin1'))).toThrow('no TIFF header');
    },
  );

  it('stays quick on a block that claims gigabytes of values', () => {
    const start = performance.now();
    readExifTags(overclaimingExif());
    // Building what it claims takes seconds and 3 GB; reading past it takes milliseconds.
    expect(performance.now() - start).toBeLessThan(1000);
  });

  it('looks for the entries of a table no further than the block goes', () => {
    const block = exifBlock({});
    block.writeUInt16LE(65_535, 8);
    const kept = vi.spyOn(Map.prototype, 'set');

    readExifTags(block);

    const { length } = kept.mock.calls;
    kept.mockRestore();
    expect(length).toBeLessThan(block.length);
  });

  it('never fails on a block with a header, whatever follows', () => {
    fc.assert(
      fc.property(
        fc.constantFrom('II*\0', 'MM\0*'),
        fc.uint8Array({ maxLength: 400 }),
        (header, bytes) => {
          const block = Buffer.concat([Buffer.from(header, 'latin1'), bytes]);
          expect(readExifTags(block)).toHaveProperty('GPSInfo');
        },
      ),
    );
  });
});
