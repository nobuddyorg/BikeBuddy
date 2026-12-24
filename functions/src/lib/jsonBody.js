// @ts-check
'use strict';

/** @typedef {import('stream/web').ReadableStream<Uint8Array>} BodyStream */

// Twice the longest body a client sends: a plan whose route has the most points it can have.
const MAX_JSON_BYTES = 512 * 1024;

/** @param {BodyStream} body */
async function readText(body) {
  const kept = Buffer.alloc(MAX_JSON_BYTES);
  let bytes = 0;
  // To its end even past the limit: a body left half read stalls the host's connection to the worker.
  for await (const chunk of body) {
    Buffer.from(chunk).copy(kept, bytes);
    bytes += chunk.length;
  }
  // A longer body counts as an empty one, which is not JSON either.
  return new TextDecoder().decode(kept.subarray(0, bytes <= MAX_JSON_BYTES ? bytes : 0));
}

/**
 * Not request.json(), which keeps a body of any size.
 *
 * @param {{ body: BodyStream | null }} request
 * @returns {Promise<unknown>} undefined for a body that is not JSON, or longer than any client
 *   sends, which no JSON text parses to
 */
async function readJsonBody(request) {
  if (!request.body) return undefined;
  try {
    return JSON.parse(await readText(request.body));
  } catch (readError) {
    if (!(readError instanceof SyntaxError)) throw readError;
    return undefined;
  }
}

module.exports = { MAX_JSON_BYTES, readJsonBody };
