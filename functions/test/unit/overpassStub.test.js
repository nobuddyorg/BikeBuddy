'use strict';

// The client with nothing injected but its settings, against the harness's Overpass server over HTTP.

const { createOverpassClient } = require('../../src/lib/overpass');
const { PlacesUnavailableError } = require('../../src/lib/nominatim');
const {
  OVERPASS_USER_AGENT,
  IN_THE_ALPS,
  TOO_BUSY_AT,
  startOverpassStub,
} = require('../integration/overpassStub');

let stub;

beforeAll(async () => {
  stub = await startOverpassStub();
});

afterAll(async () => {
  await stub.close();
});

const find = (lookup, { userAgent = OVERPASS_USER_AGENT } = {}) =>
  createOverpassClient({ url: stub.url, userAgent }).findNearby(lookup);

describe('the Overpass server of the integration tests', () => {
  it('finds the petrol stations in the Alps, and nothing else there', async () => {
    const { places } = await find({ kind: 'fuel', at: IN_THE_ALPS });

    expect(places.map(({ name }) => name)).toEqual([
      'Hubrol',
      'Tankstelle Mattli',
      'Ruedi Rüssel',
      'Shell',
    ]);
    expect(await find({ kind: 'pass', at: IN_THE_ALPS })).toEqual({ places: [], isCut: false });
  });

  it('runs out of time where it is told to', async () => {
    await expect(find({ kind: 'fuel', at: TOO_BUSY_AT })).rejects.toThrow('ran out of time');
  });

  it('refuses a client that does not name the app', async () => {
    await expect(
      find({ kind: 'fuel', at: IN_THE_ALPS }, { userAgent: 'node' }),
    ).rejects.toBeInstanceOf(PlacesUnavailableError);
  });
});
