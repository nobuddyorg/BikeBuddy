// @ts-check
'use strict';

const UTF8_BYTE_ORDER_MARK = Buffer.from([0xef, 0xbb, 0xbf]);
const JPEG_SIGNATURE = Buffer.from([0xff, 0xd8, 0xff]);
const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47]);
const XML_DECLARATION = Buffer.from('<?xml');
const GPX_ROOT = Buffer.from('<gpx');
// XML whitespace and comments, which some exporters write before the root element.
const LEADING_WHITESPACE_AND_COMMENTS = /^(?:[ \t\r\n]|<!--[\s\S]*?-->)*/;
const MINIMUM_IMAGE_BYTES = 4;

/** @param {Buffer} buffer @param {Buffer} signature */
const startsWith = (buffer, signature) => buffer.subarray(0, signature.length).equals(signature);

/** @param {Buffer} buffer */
const isJpeg = (buffer) => startsWith(buffer, JPEG_SIGNATURE);

/** @param {Buffer} buffer */
function isJpegOrPng(buffer) {
  if (buffer.length < MINIMUM_IMAGE_BYTES) return false;
  return isJpeg(buffer) || startsWith(buffer, PNG_SIGNATURE);
}

/** "<?xml" or "<gpx", optionally behind a UTF-8 byte order mark, whitespace and comments. @param {Buffer} buffer */
function looksLikeXml(buffer) {
  const withoutMark = startsWith(buffer, UTF8_BYTE_ORDER_MARK)
    ? buffer.subarray(UTF8_BYTE_ORDER_MARK.length)
    : buffer;
  // latin1 maps each byte to one character, so string offsets are byte offsets.
  const text = withoutMark.toString('latin1');
  const [leading] = /** @type {RegExpExecArray} */ (LEADING_WHITESPACE_AND_COMMENTS.exec(text));
  const content = withoutMark.subarray(leading.length);
  return startsWith(content, XML_DECLARATION) || startsWith(content, GPX_ROOT);
}

module.exports = { isJpeg, isJpegOrPng, looksLikeXml };
