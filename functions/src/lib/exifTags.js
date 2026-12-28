// @ts-check
'use strict';

// A general EXIF reader also builds every list a block claims to hold: 64 KB can claim gigabytes.
// This one looks up five fields, so the work is bounded by the size of the block.

const EXIF_TABLE = 0x8769;
const GPS_TABLE = 0x8825;
const DATE_TIME_ORIGINAL = 0x9003;
const LATITUDE_REF = 1;
const LATITUDE = 2;
const LONGITUDE_REF = 3;
const LONGITUDE = 4;

const PREFIX = 'Exif\0\0';
const DATE_TIME_LENGTH = 'YYYY:MM:DD HH:mm:ss'.length;
// Unsigned and signed.
const RATIONAL_TYPES = new Set([5, 10]);
const RATIONAL_BYTES = 8;
const ENTRY_BYTES = 12;
const DEGREES_MINUTES_SECONDS = 3;

/** @typedef {{ type: number, count: number, valueAt: number }} Entry */

/** @param {Buffer} exif as sharp hands it over, with or without its `Exif` prefix */
function openBlock(exif) {
  const block = exif.toString('latin1', 0, PREFIX.length) === PREFIX ? exif.subarray(6) : exif;
  const header = block.toString('latin1', 0, 4);
  if (header !== 'II*\0' && header !== 'MM\0*') throw new Error('no TIFF header');
  const readNumber = header === 'MM\0*' ? block.readUIntBE : block.readUIntLE;
  return {
    length: block.length,
    /** Past the end everything is 0, so a cut block holds less and is no error. */
    number: (/** @type {number} */ at, /** @type {number} */ bytes) =>
      at + bytes > block.length ? 0 : readNumber.call(block, at, bytes),
    text: (/** @type {number} */ at, /** @type {number} */ length) =>
      block.toString('latin1', at, at + length),
  };
}

/** @typedef {ReturnType<typeof openBlock>} Block */

/** @param {Block} block @param {number} start @returns {Map<number, Entry>} */
function readTable({ number, length }, start) {
  const entries = new Map();
  const first = start + 2;
  const end = Math.min(first + number(start, 2) * ENTRY_BYTES, length);
  for (let at = first; at < end; at += ENTRY_BYTES) {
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
 * The position and the time of a photo as its EXIF block writes them; a field it lacks is undefined.
 *
 * @param {Buffer} exif
 */
function readExifTags(exif) {
  const block = openBlock(exif);
  const image = readTable(block, block.number(4, 4));
  const photo = tableBehind(block, image.get(EXIF_TABLE));
  const gps = tableBehind(block, image.get(GPS_TABLE));
  const taken = photo.get(DATE_TIME_ORIGINAL);
  return {
    GPSInfo: {
      GPSLatitudeRef: letter(block, gps.get(LATITUDE_REF)),
      GPSLatitude: rationals(block, gps.get(LATITUDE)),
      GPSLongitudeRef: letter(block, gps.get(LONGITUDE_REF)),
      GPSLongitude: rationals(block, gps.get(LONGITUDE)),
    },
    DateTimeOriginal: taken && block.text(block.number(taken.valueAt, 4), DATE_TIME_LENGTH),
  };
}

module.exports = { readExifTags };
