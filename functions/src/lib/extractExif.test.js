'use strict';

const sharp = require('sharp');
const { extractExif, gpsFromExifTags, toDecimal } = require('./extractExif');
const {
  gpsExif,
  jpegTakenAt,
  jpegWithExifPayload,
  plainJpeg,
} = require('../../test/fixtures/jpegs');
const { TYPES, exifBlock } = require('../../test/fixtures/exifBlocks');

describe('toDecimal', () => {
  it('converts [deg, min, sec] to a decimal', () => {
    expect(toDecimal([48, 30, 0], 'N')).toBeCloseTo(48.5, 5);
  });

  it('negates southern/western refs', () => {
    expect(toDecimal([48, 30, 0], 'S')).toBeCloseTo(-48.5, 5);
    expect(toDecimal([11, 0, 0], 'W')).toBeCloseTo(-11, 5);
  });

  it('passes through an already-decimal number (applying the ref sign)', () => {
    expect(toDecimal(48.5, 'N')).toBe(48.5);
    expect(toDecimal(11.25, 'W')).toBe(-11.25);
  });

  it('returns null for junk', () => {
    expect(toDecimal(undefined, 'N')).toBeNull();
    expect(toDecimal('nope', 'N')).toBeNull();
  });

  it('includes the seconds term', () => {
    // 48 + 30/60 + 36/3600
    expect(toDecimal([48, 30, 36], 'N')).toBeCloseTo(48.51, 5);
  });

  it('returns null for a non-finite decimal', () => {
    expect(toDecimal(['x', 0, 0], 'N')).toBeNull();
    expect(toDecimal(NaN, 'N')).toBeNull();
  });
});

describe('gpsFromExifTags', () => {
  it('extracts lat/lon from a GPSInfo block', () => {
    const tags = {
      GPSInfo: {
        GPSLatitude: [48, 8, 0],
        GPSLatitudeRef: 'N',
        GPSLongitude: [11, 34, 0],
        GPSLongitudeRef: 'E',
      },
    };
    const gps = gpsFromExifTags(tags);
    expect(gps.lat).toBeCloseTo(48.1333, 3);
    expect(gps.lon).toBeCloseTo(11.5667, 3);
  });

  it('returns null when there is no GPS block', () => {
    expect(gpsFromExifTags({ Image: {} })).toBeNull();
    expect(gpsFromExifTags(undefined)).toBeNull();
  });

  it('rejects out-of-range coordinates', () => {
    const tags = {
      GPSInfo: {
        GPSLatitude: [200, 0, 0],
        GPSLatitudeRef: 'N',
        GPSLongitude: [11, 0, 0],
        GPSLongitudeRef: 'E',
      },
    };
    expect(gpsFromExifTags(tags)).toBeNull();
  });

  const gpsTags = ({ latitude, north = 'N', longitude, east = 'E' }) => ({
    GPSInfo: {
      GPSLatitude: latitude,
      GPSLatitudeRef: north,
      GPSLongitude: longitude,
      GPSLongitudeRef: east,
    },
  });

  it('returns null when only one coordinate is unreadable', () => {
    expect(gpsFromExifTags(gpsTags({ latitude: [48, 8, 0] }))).toBeNull();
    expect(gpsFromExifTags(gpsTags({ longitude: [11, 34, 0] }))).toBeNull();
  });

  it('rejects each coordinate just outside its range', () => {
    const inRange = { latitude: [48, 0, 0], longitude: [11, 0, 0] };
    const outside = [
      { ...inRange, latitude: [100, 0, 0], north: 'S' },
      { ...inRange, latitude: [200, 0, 0] },
      { ...inRange, longitude: [200, 0, 0], east: 'W' },
      { ...inRange, longitude: [200, 0, 0] },
    ];
    for (const coordinates of outside) {
      expect(gpsFromExifTags(gpsTags(coordinates))).toBeNull();
    }
  });

  it('accepts the exact ±90 / ±180 boundaries', () => {
    const edge = { latitude: [90, 0, 0], longitude: [180, 0, 0] };
    expect(gpsFromExifTags(gpsTags({ ...edge, north: 'S', east: 'W' }))).toEqual({
      lat: -90,
      lon: -180,
    });
    expect(gpsFromExifTags(gpsTags(edge))).toEqual({ lat: 90, lon: 180 });
  });
});

describe('extractExif', () => {
  it('extracts real lat/lon from an image with GPS EXIF', async () => {
    const exif = await extractExif(await jpegWithExifPayload(gpsExif()));
    expect(exif.lat).toBeCloseTo(48.1333, 3);
    expect(exif.lon).toBeCloseTo(11.5667, 3);
    expect(exif).not.toHaveProperty('takenAt');
  });

  it("reads when the photo was taken, as the camera's clock showed it", async () => {
    expect(await extractExif(await jpegTakenAt('2027:06:04 14:20:11'))).toStrictEqual({
      takenAt: '2027-06-04T14:20:11',
    });
  });

  it.each([
    ['a clock that was never set', '0000:00:00 00:00:00'],
    ['the year 0 with a real day', '0000:01:01 00:00:00'],
    ['blanks', '    :  :     :  :  '],
    ['a day that does not exist', '2027:06:31 14:20:11'],
    ['an hour that does not exist', '2027:06:04 25:20:11'],
    ['a month that does not exist', '2027:13:04 14:20:11'],
    ['other text', 'last summer'],
  ])('leaves the time out for %s', async (_label, dateTime) => {
    expect(await extractExif(await jpegTakenAt(dateTime))).toStrictEqual({});
  });

  it('keeps the time of a photo whose position is broken', async () => {
    const exif = exifBlock({
      photo: [{ tag: 0x9003, type: TYPES.text, value: '2027:06:04 14:20:11\0' }],
      gps: [{ tag: 2, type: TYPES.rational, value: [[48, 0]], count: 4_000_000_000 }],
    });
    expect(await extractExif(await jpegWithExifPayload(exif))).toStrictEqual({
      takenAt: '2027-06-04T14:20:11',
    });
  });

  it('has nothing for an image with no EXIF, without a warning', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      expect(await extractExif(await plainJpeg())).toStrictEqual({});
      expect(warn).not.toHaveBeenCalled();
    } finally {
      warn.mockRestore();
    }
  });

  it('has nothing and warns for an image whose EXIF block is malformed', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      const buffer = await jpegWithExifPayload(Buffer.from('not a TIFF header at all'));
      expect(await extractExif(buffer)).toStrictEqual({});
      expect(warn).toHaveBeenCalledWith(expect.stringContaining('unreadable EXIF'));
    } finally {
      warn.mockRestore();
    }
  });

  it('rejects a buffer that is not an image at all', async () => {
    await expect(extractExif(Buffer.from('not an image'))).rejects.toThrow();
  });

  it('has nothing for an image with EXIF but neither a position nor a time', async () => {
    const buffer = await sharp({
      create: { width: 8, height: 8, channels: 3, background: { r: 10, g: 20, b: 30 } },
    })
      .jpeg()
      .withExif({ IFD0: { Make: 'BikeBuddy' } })
      .toBuffer();
    expect(await extractExif(buffer)).toStrictEqual({});
  });
});
