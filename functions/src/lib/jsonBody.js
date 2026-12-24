// @ts-check
'use strict';

/**
 * @param {{ json: () => Promise<unknown> }} request
 * @returns {Promise<unknown>} undefined for a body that is not JSON, which no JSON text parses to
 */
async function readJsonBody(request) {
  try {
    return await request.json();
  } catch (parseError) {
    if (!(parseError instanceof SyntaxError)) throw parseError;
    return undefined;
  }
}

module.exports = { readJsonBody };
