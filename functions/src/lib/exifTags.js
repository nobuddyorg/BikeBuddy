// @ts-check
'use strict';

// Looks up the four fields of a position and nothing else, so the work is bounded by the size of the
// block, whatever its tables claim.

const GPS_TABLE = 0x8825;
const LATITUDE_REF = 1;
const LATITUDE = 2;
const LONGITUDE_REF = 3;
const LONGITUDE = 4;

const PREFIX = 'Exif\0\0';
// Unsigned and signed.
const RATIONAL_TYPES = new Set([5, 10]);
const RATIONAL_BYTES = 8;
const DEGREES_MINUTES_SECONDS = 3;

/** @typedef {{ type: number, count: number, valueAt: number }} Entry */

/** @param {Buffer} exif as sharp hands it over, with or without its `Exif` prefix */
function openBlock(exif) {
  const block = exif.toString('latin1', 0, PREFIX.length) === PREFIX ? exif.subarray(6) : exif;
  const header = block.toString('latin1', 0, 4);
  if (header !== 'II*\0' && header !== 'MM\0*') throw new Error('no TIFF header');
  const readNumber = header === 'MM\0*' ? block.readUIntBE : block.readUIntLE;
  return {
    /** Past the end everything is 0, so a cut block holds less and is no error. */
    number: (/** @type {number} */ at, /** @type {number} */ bytes) =>
      at + bytes > block.length ? 0 : readNumber.call(block, at, bytes),
    text: (/** @type {number} */ at, /** @type {number} */ length) =>
      block.toString('latin1', at, at + length),
  };
}

/** @typedef {ReturnType<typeof openBlock>} Block */

/** @param {Block} block @param {number} start @returns {Map<number, Entry>} */
function readTable({ number }, start) {
  const entries = new Map();
  const size = number(start, 2);
  for (let index = 0; index < size; index++) {
    const at = start + 2 + index * 12;
    entries.set(number(at, 2), {
      type: number(at + 2, 2),
      count: number(at + 4, 4),
      valueAt: at + 8,
    });
  }
  return entries;
}

/** @param {Block} block @param {Entry | undefined} pointer @returns {Map<number, Entry>} */
const tableBehind = (block, pointer) =>
  pointer ? readTable(block, block.number(pointer.valueAt, 4)) : new Map();

/** @param {Block} block @param {Entry | undefined} entry */
function rationals({ number }, entry) {
  if (!entry || !RATIONAL_TYPES.has(entry.type) || entry.count === 0) return undefined;
  const start = number(entry.valueAt, 4);
  return Array.from({ length: Math.min(entry.count, DEGREES_MINUTES_SECONDS) }, (_, index) => {
    const at = start + index * RATIONAL_BYTES;
    return number(at, 4) / number(at + 4, 4);
  });
}

/** @param {Block} block @param {Entry | undefined} entry */
const letter = ({ text }, entry) => entry && text(entry.valueAt, 1);

/**
 * The position of a photo as its EXIF block writes it; a field it lacks is undefined.
 *
 * @param {Buffer} exif
 */
function readExifTags(exif) {
  const block = openBlock(exif);
  const image = readTable(block, block.number(4, 4));
  const gps = tableBehind(block, image.get(GPS_TABLE));
  return {
    GPSInfo: {
      GPSLatitudeRef: letter(block, gps.get(LATITUDE_REF)),
      GPSLatitude: rationals(block, gps.get(LATITUDE)),
      GPSLongitudeRef: letter(block, gps.get(LONGITUDE_REF)),
      GPSLongitude: rationals(block, gps.get(LONGITUDE)),
    },
  };
}

module.exports = { readExifTags };
