'use strict';

/**
 * A request whose body is what `readBody` resolves to, as JSON; undefined is a body that is not
 * JSON. `readBody` runs only once the handler reads the body, so a spy tells whether it did.
 */
const jsonRequest = (readBody, { params } = {}) => ({
  params,
  get body() {
    return ReadableStream.from(
      (async function* () {
        yield Buffer.from(JSON.stringify(await readBody()) ?? 'not JSON');
      })(),
    );
  },
});

module.exports = { jsonRequest };
