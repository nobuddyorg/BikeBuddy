// @ts-check
'use strict';

/** An answer of another server that is larger than it can be. */
class AnswerTooLargeError extends Error {}

/**
 * Reads the JSON of an answer, and no more of it than expected: a server gone wrong must not fill the
 * memory all riders share.
 *
 * @param {Response} response @param {{ maxBytes: number }} limit
 */
async function readCappedJson(response, { maxBytes }) {
  const chunks = [];
  let length = 0;
  for await (const chunk of response.body ?? []) {
    length += chunk.byteLength;
    // Leaving the loop cancels the rest.
    if (length > maxBytes) throw new AnswerTooLargeError(`the answer has over ${maxBytes} bytes`);
    chunks.push(chunk);
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}

module.exports = { AnswerTooLargeError, readCappedJson };
