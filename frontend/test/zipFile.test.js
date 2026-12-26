import { describe, expect, it } from 'vitest';
import { crc32 } from 'node:zlib';
import fc from 'fast-check';
import { checksumOf, zipFile } from '../src/lib/zipFile.js';

const bytesOf = (text) => new TextEncoder().encode(text);

function entry(name, text = `About ${name}`, changedAt = new Date(2025, 5, 7, 14, 30, 51)) {
  const bytes = bytesOf(text);
  return { name, content: new Blob([bytes]), checksum: checksumOf(bytes), changedAt };
}

const zipped = async (entries) => new DataView(await new Blob(zipFile(entries)).arrayBuffer());

const fieldsAt = (view, offset, sizes) => {
  let place = offset;
  return sizes.map((size) => {
    const value = size === 2 ? view.getUint16(place, true) : view.getUint32(place, true);
    place += size;
    return value;
  });
};
const textAt = (view, offset, length) =>
  new TextDecoder().decode(new Uint8Array(view.buffer, offset, length));

const END_SIZE = 22;
const ENTRY_SIZE = 46;
const HEAD_SIZE = 30;

/** Reads as programs do: from the end over the directory to each file. */
async function readZip(entries) {
  const view = await zipped(entries);
  const end = view.byteLength - END_SIZE;
  const [mark, disks, onDisk, count, size, start, comment] = fieldsAt(
    view,
    end,
    [4, 4, 2, 2, 4, 4, 2],
  );
  expect({ mark, disks, comment, onDisk }).toEqual({
    mark: 0x06054b50,
    disks: 0,
    comment: 0,
    onDisk: count,
  });
  expect(start + size).toBe(end);
  let place = start;
  return Array.from({ length: count }, () => {
    const [sign, madeBy, ...told] = fieldsAt(view, place, [4, 2, 2, 2, 2, 2, 2, 4, 4, 4, 2, 2]);
    const [extras, moreExtras, attributes, offset] = fieldsAt(view, place + 32, [2, 4, 4, 4]);
    expect([sign, extras, moreExtras]).toEqual([0x02014b50, 0, 0]);
    const nameLength = told[8];
    const name = textAt(view, place + ENTRY_SIZE, nameLength);
    place += ENTRY_SIZE + nameLength;

    // The same is said before the file itself.
    const [headSign, ...head] = fieldsAt(view, offset, [4, 2, 2, 2, 2, 2, 4, 4, 4, 2, 2]);
    expect([headSign, head]).toEqual([0x04034b50, told]);
    expect(textAt(view, offset + HEAD_SIZE, nameLength)).toBe(name);
    const [version, flags, method, time, date, checksum, stored, length] = told;
    const text = textAt(view, offset + HEAD_SIZE + nameLength, length);
    expect(stored).toBe(length);
    return { name, text, version, flags, method, time, date, checksum, madeBy, attributes };
  });
}

describe('the checksum of a file', () => {
  it('is the CRC-32 every ZIP program knows', () => {
    expect(checksumOf(bytesOf('123456789'))).toBe(0xcbf43926);
    expect(checksumOf(bytesOf(''))).toBe(0);
    fc.assert(
      fc.property(fc.uint8Array({ maxLength: 300 }), (bytes) => checksumOf(bytes) === crc32(bytes)),
    );
  });
});

describe('a ZIP file', () => {
  it('has each file as it is, by its name with the letters of every language', async () => {
    const read = await readZip([
      entry('01_Über_die_Höhen.gpx'),
      entry("Photo's/01_富士.jpg", 'Fuji'),
    ]);

    expect(read.map(({ name, text }) => [name, text])).toEqual([
      ['01_Über_die_Höhen.gpx', 'About 01_Über_die_Höhen.gpx'],
      ["Photo's/01_富士.jpg", 'Fuji'],
    ]);
    expect(read[1]).toMatchObject({
      version: 20,
      // Names in UTF-8, nothing compressed, a plain file that its owner may write.
      flags: 0x0800,
      method: 0,
      checksum: crc32('Fuji'),
      madeBy: (3 << 8) | 20,
      attributes: 0o100644 * 65_536,
    });
  });

  it('hands on the files themselves instead of copies', () => {
    const one = entry('1.jpg');
    expect(zipFile([one])[2]).toBe(one.content);
  });

  it('has the date and the time of each file, to two seconds', async () => {
    const [{ date, time }] = await readZip([entry('a')]);
    expect([date >> 9, (date >> 5) & 15, date & 31]).toEqual([2025 - 1980, 6, 7]);
    expect([time >> 11, (time >> 5) & 63, time & 31]).toEqual([14, 30, 25]);
  });

  it('keeps to the years its format knows', async () => {
    const yearOf = async (year) => {
      const [{ date }] = await readZip([entry('a', 'a', new Date(year, 1, 3))]);
      return [1980 + (date >> 9), (date >> 5) & 15, date & 31];
    };
    expect(await yearOf(1970)).toEqual([1980, 2, 3]);
    expect(await yearOf(2300)).toEqual([2107, 2, 3]);
  });

  it('of nothing is an empty one', async () => {
    expect(await readZip([])).toEqual([]);
  });
});
