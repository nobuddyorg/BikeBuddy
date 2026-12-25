// @ts-check
'use strict';

const { decodeImage } = require('./decodeImage');
const { readExifTags } = require('./exifTags');

// EXIF gives [degrees, minutes, seconds] and a hemisphere; some decoders a signed decimal.
function toDecimal(value, hemisphere) {
  const decimal = Array.isArray(value) ? degreesMinutesSeconds(value) : value;
  if (!Number.isFinite(decimal)) return null;
  return hemisphere === 'S' || hemisphere === 'W' ? -Math.abs(decimal) : decimal;
}

function degreesMinutesSeconds(parts) {
  const [degrees = 0, minutes = 0, seconds = 0] = parts.map(Number);
  return degrees + minutes / 60 + seconds / 3600;
}

function gpsFromExifTags(tags) {
  const gps = tags?.GPSInfo || tags?.gps || tags?.GPS;
  if (!gps) return null;
  const lat = toDecimal(gps.GPSLatitude, gps.GPSLatitudeRef);
  const lon = toDecimal(gps.GPSLongitude, gps.GPSLongitudeRef);
  if (lat === null || lon === null) return null;
  if (lat < -90 || lat > 90 || lon < -180 || lon > 180) return null;
  return { lat, lon };
}

// A camera whose clock was never set writes the year 0.
const EXIF_TIME = /^([12]\d{3}):(\d{2}):(\d{2}) (\d{2}:\d{2}:\d{2})$/;

function takenAtFromExif({ DateTimeOriginal = '' }) {
  const written = EXIF_TIME.exec(DateTimeOriginal);
  if (!written) return null;
  const [, year, month, day, time] = written;
  const takenAt = `${year}-${month}-${day}T${time}`;
  // Date rolls 31 June over into 1 July, so only a time that comes back unchanged exists.
  return new Date(`${takenAt}Z`).toJSON()?.startsWith(takenAt) ? { takenAt } : null;
}

/**
 * Must read the original upload: the resize re-encodes and drops EXIF. A field the photo does not
 * tell is left out.
 *
 * @param {Buffer} buffer
 * @returns {Promise<{ lat?: number, lon?: number, takenAt?: string }>}
 */
async function extractExif(buffer) {
  const { exif } = await decodeImage(buffer, { read: (image) => image.metadata() });
  if (!exif) return {};
  let tags;
  try {
    tags = readExifTags(exif);
  } catch (error) {
    const { name, message } = /** @type {Error} */ (error);
    // A camera's malformed EXIF block only costs the photo its map pin and its time.
    console.warn(`upload: unreadable EXIF (${name}: ${message})`);
    return {};
  }
  return { ...gpsFromExifTags(tags), ...takenAtFromExif(tags) };
}

module.exports = { extractExif, gpsFromExifTags, toDecimal };
