'use strict';

const { readJsonBody } = require('./jsonBody');

describe('readJsonBody', () => {
  it.each([[{ name: 'Alps' }], [null], [0], ['']])('returns the parsed body %j', async (body) => {
    expect(await readJsonBody({ json: async () => body })).toEqual(body);
  });

  it('returns undefined for a body that is not JSON', async () => {
    expect(await readJsonBody({ json: async () => JSON.parse('{"name": ') })).toBeUndefined();
  });

  it('rethrows a read failure that is not malformed JSON', async () => {
    const aborted = async () => {
      throw new TypeError('body stream already read');
    };

    await expect(readJsonBody({ json: aborted })).rejects.toThrow('body stream already read');
  });
});
