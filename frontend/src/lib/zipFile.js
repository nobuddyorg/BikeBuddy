// @ts-check

// The parts of APPNOTE.TXT, the format's description, that files without compression need.

/**
 * @typedef {{ name: string, content: Blob, checksum: number, changedAt: Date }} ZipEntry `name` with its
 *   folder, as "Photos/1.jpg"; `checksum` as `checksumOf` answers it
 */
/** @typedef {[bytes: number, value: number]} Field a whole number, its lowest byte first */

const LOCAL_FILE = 0x04034b50;
const DIRECTORY_ENTRY = 0x02014b50;
const DIRECTORY_END = 0x06054b50;
// The least a reader has to know for a folder in a name.
const VERSION = 20;
const MADE_ON_UNIX = 3 << 8;
const NAMES_IN_UTF8 = 0x0800;
const STORED = 0;
/** -rw-r--r-- of a plain file, in the upper half. */
const PLAIN_FILE = 0o100644 * 2 ** 16;

const FIRST_YEAR = 1980;
const LAST_YEAR = FIRST_YEAR + 127;

const BYTE_VALUES = 256;
const BITS = Array.from({ length: 8 });
const CRC_32 = 0xedb88320;
const CRC_TABLE = Uint32Array.from({ length: BYTE_VALUES }, (_, byte) =>
  BITS.reduce(
    (/** @type {number} */ rest) => (rest % 2 === 0 ? rest >>> 1 : (rest >>> 1) ^ CRC_32),
    byte,
  ),
);

/** The CRC-32 a ZIP file has of each file. @param {Uint8Array} bytes */
export function checksumOf(bytes) {
  let rest = -1;
  for (const byte of bytes) rest = (rest >>> 8) ^ CRC_TABLE[(rest ^ byte) & 0xff];
  return ~rest >>> 0;
}

/** @param {Field[]} fields */
const written = (fields) =>
  new Uint8Array(
    fields.flatMap(([bytes, value]) =>
      Array.from({ length: bytes }, (_, index) => Math.floor(value / BYTE_VALUES ** index)),
    ),
  );

/** The clock of MS-DOS: from 1980 on, in steps of two seconds, and without a time zone. @param {Date} moment @returns {Field[]} */
function clockFields(moment) {
  const year = Math.min(LAST_YEAR, Math.max(FIRST_YEAR, moment.getFullYear()));
  const time = (moment.getHours() << 11) | (moment.getMinutes() << 5) | (moment.getSeconds() >> 1);
  const date = ((year - FIRST_YEAR) << 9) | ((moment.getMonth() + 1) << 5) | moment.getDate();
  return [
    [2, time],
    [2, date],
  ];
}

/** What stands before a file and in the directory at the end alike. @param {ZipEntry} entry @param {Uint8Array} name @returns {Field[]} */
const sharedFields = ({ content, checksum, changedAt }, name) => [
  [2, VERSION],
  [2, NAMES_IN_UTF8],
  [2, STORED],
  ...clockFields(changedAt),
  [4, checksum],
  [4, content.size],
  [4, content.size],
  [2, name.length],
  // No extra field.
  [2, 0],
];

/**
 * A ZIP file of these files as they are, their names in UTF-8: its pieces one behind the other, for a
 * Blob. No file is copied for it. It has neither 65,536 files nor four gigabytes, where the format changes.
 *
 * @param {ZipEntry[]} entries
 * @returns {(Uint8Array<ArrayBuffer> | Blob)[]}
 */
export function zipFile(entries) {
  /** @type {(Uint8Array<ArrayBuffer> | Blob)[]} */
  const files = [];
  /** @type {Uint8Array<ArrayBuffer>[]} */
  const directory = [];
  let offset = 0;
  for (const entry of entries) {
    const name = new TextEncoder().encode(entry.name);
    const fields = sharedFields(entry, name);
    const head = written([[4, LOCAL_FILE], ...fields]);
    files.push(head, name, entry.content);
    directory.push(
      written([
        [4, DIRECTORY_ENTRY],
        [2, MADE_ON_UNIX | VERSION],
        ...fields,
        // No comment, on the first disk, nothing said of its kind.
        [6, 0],
        [4, PLAIN_FILE],
        [4, offset],
      ]),
      name,
    );
    offset += head.length + name.length + entry.content.size;
  }
  const end = written([
    [4, DIRECTORY_END],
    // One disk.
    [4, 0],
    [2, entries.length],
    [2, entries.length],
    [4, directory.reduce((sum, { length }) => sum + length, 0)],
    [4, offset],
    // No comment.
    [2, 0],
  ]);
  return [...files, ...directory, end];
}
