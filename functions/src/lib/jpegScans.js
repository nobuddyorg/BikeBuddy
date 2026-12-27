// @ts-check
'use strict';

const JPEG_SIGNATURE_BYTES = 2;
const MARKER_PREFIX = 0xff;
const START_OF_SCAN = 0xda;
const END_OF_IMAGE = 0xd9;

// What may follow 0xff without starting a segment: a written 0xff, a filler, a restart in the pixels.
const startsNoSegment = (/** @type {number} */ code) =>
  code <= 0x01 || code === MARKER_PREFIX || (code >= 0xd0 && code <= 0xd7);

/** @param {Buffer} jpeg @param {number} from where the next marker stands, or -1 */
function nextMarker(jpeg, from) {
  let at = jpeg.indexOf(MARKER_PREFIX, from);
  while (at !== -1 && startsNoSegment(jpeg[at + 1])) at = jpeg.indexOf(MARKER_PREFIX, at + 1);
  return at;
}

/**
 * How many times a JPEG goes over its whole picture. Previews inside a segment and whatever follows
 * the picture, such as the film of a motion photo, do not count.
 *
 * @param {Buffer} jpeg
 */
function countScans(jpeg) {
  let scans = 0;
  let at = nextMarker(jpeg, JPEG_SIGNATURE_BYTES);
  while (at !== -1 && jpeg[at + 1] !== END_OF_IMAGE) {
    if (jpeg[at + 1] === START_OF_SCAN) scans++;
    const segmentBytes = (jpeg[at + 2] << 8) | jpeg[at + 3];
    at = nextMarker(jpeg, at + 2 + segmentBytes);
  }
  return scans;
}

module.exports = { countScans };
