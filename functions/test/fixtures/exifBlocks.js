'use strict';

// EXIF blocks built entry by entry, for shapes no camera and no library writes.

const TYPES = { byte: 1, text: 2, long: 4, rational: 5, signedRational: 10 };
const TABLES_AT = { image: 8, photo: 100, gps: 200 };
const VALUES_AT = 400;

/** Numbers are pairs for a rational; anything else is text. */
const valueBytes = (value, long) =>
  typeof value === 'string'
    ? Buffer.from(value, 'latin1')
    : Buffer.concat(value.flat().map((number) => long(number)));

/**
 * Tables of `{ tag, type, value, count? }`, where `value` is text or a list of [over, under]; a
 * `count` of its own makes an entry claim more or less than it holds.
 */
function exifBlock({ bigEndian = false, photo = [], gps = [] }) {
  const numberOf = (bytes) => (number) => {
    const written = Buffer.alloc(bytes);
    written[bigEndian ? 'writeUIntBE' : 'writeUIntLE'](number, 0, bytes);
    return written;
  };
  const short = numberOf(2);
  const long = numberOf(4);
  let block = Buffer.alloc(VALUES_AT);
  Buffer.concat([Buffer.from(bigEndian ? 'MM' : 'II'), short(42), long(8)]).copy(block);

  const writeTable = (at, entries) => {
    short(entries.length).copy(block, at);
    entries.forEach(({ tag, type, count, field }, index) =>
      Buffer.concat([short(tag), short(type), long(count), field]).copy(block, at + 2 + index * 12),
    );
  };
  const entryOf = ({ tag, type, value, count }) => {
    const bytes = valueBytes(value, long);
    const entry = {
      tag,
      type,
      count: count ?? (type === TYPES.text ? bytes.length : value.length),
    };
    if (bytes.length <= 4) return { ...entry, field: bytes };
    block = Buffer.concat([block, bytes]);
    return { ...entry, field: long(block.length - bytes.length) };
  };
  const pointerTo = (tag, at) => ({ tag, type: TYPES.long, count: 1, field: long(at) });

  const photoEntries = photo.map(entryOf);
  const gpsEntries = gps.map(entryOf);
  writeTable(TABLES_AT.image, [
    ...(photo.length > 0 ? [pointerTo(0x8769, TABLES_AT.photo)] : []),
    ...(gps.length > 0 ? [pointerTo(0x8825, TABLES_AT.gps)] : []),
  ]);
  writeTable(TABLES_AT.photo, photoEntries);
  writeTable(TABLES_AT.gps, gpsEntries);
  return block;
}

/** The largest block a JPEG can carry, its one table full of lists that each claim all of it. */
function overclaimingExif() {
  const size = 65_000;
  const entries = Math.floor((size - 14) / 12);
  const block = Buffer.alloc(size, 1);
  block.write('II*\0', 'latin1');
  block.writeUInt32LE(8, 4);
  block.writeUInt16LE(entries, 8);
  for (let index = 0; index < entries; index++) {
    const at = 10 + index * 12;
    block.writeUInt16LE(40_000 + index, at);
    block.writeUInt16LE(TYPES.byte, at + 2);
    block.writeUInt32LE(size, at + 4);
    block.writeUInt32LE(8, at + 8);
  }
  return block;
}

module.exports = { TABLES_AT, TYPES, exifBlock, overclaimingExif };
