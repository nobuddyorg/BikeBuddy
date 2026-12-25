'use strict';

// EXIF blocks built entry by entry, for shapes no camera and no library writes.

const TYPES = { text: 2, long: 4, rational: 5, signedRational: 10 };
const TABLES_AT = { image: 8, gps: 200 };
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
function exifBlock({ bigEndian = false, gps = [] }) {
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

  const gpsEntries = gps.map(entryOf);
  writeTable(TABLES_AT.image, [...(gps.length > 0 ? [pointerTo(0x8825, TABLES_AT.gps)] : [])]);
  writeTable(TABLES_AT.gps, gpsEntries);
  return block;
}

module.exports = { TABLES_AT, TYPES, exifBlock };
