'use strict';

// The client with nothing injected but its settings, against the harness's place service over HTTP.

const { PlacesUnavailableError, createNominatimClient } = require('../../src/lib/nominatim');
const {
  GEOCODING_USER_AGENT,
  FINDABLE_TEXT,
  FOREST_CENTRED_TEXT,
  UNKNOWN_TEXT,
  OUTAGE_TEXT,
  NAMED_POSITION,
  UNNAMED_POSITION,
  startGeocodingStub,
} = require('../integration/geocodingStub');

let stub;

beforeAll(async () => {
  stub = await startGeocodingStub();
});

afterAll(async () => {
  await stub.close();
});

// A client each, so no test waits for its turn behind another.
const find = (lookup, { userAgent = GEOCODING_USER_AGENT } = {}) =>
  createNominatimClient({ url: stub.url, userAgent }).findPlaces({ ...lookup, language: 'de' });

describe('the local place service', () => {
  test('finds a town and nothing for an unknown text', async () => {
    expect((await find({ text: FINDABLE_TEXT })).map(({ name }) => name)).toEqual([
      'Miltenberg',
      'Landkreis Miltenberg',
    ]);
    expect(await find({ text: UNKNOWN_TEXT })).toEqual([]);
  });

  test('finds the town hall of a town known only by its area', async () => {
    expect(await find({ text: FOREST_CENTRED_TEXT })).toMatchObject([
      { name: 'Rüdesheim am Rhein', lat: 49.9789452, lon: 7.9238056 },
    ]);
  });

  test('names one position and no other', async () => {
    expect(await find({ at: NAMED_POSITION })).toMatchObject([
      { name: 'Am Thorwengert, Miltenberg', ...NAMED_POSITION },
    ]);
    expect(await find({ at: UNNAMED_POSITION })).toEqual([]);
  });

  test('is down for one search', async () => {
    await expect(find({ text: OUTAGE_TEXT })).rejects.toThrow('the place service answered 502');
  });

  test('refuses a client that does not name itself as the harness does', async () => {
    const failure = await find({ text: FINDABLE_TEXT }, { userAgent: 'node' }).catch(
      (error) => error,
    );

    expect(failure).toBeInstanceOf(PlacesUnavailableError);
    expect(failure.message).toBe('the place service answered 403');
  });

  test('answers 404 for anything but a search or a position', async () => {
    const headers = { 'User-Agent': GEOCODING_USER_AGENT };

    expect((await fetch(`${stub.url}/lookup`, { headers })).status).toBe(404);
  });

  test('refuses connections once closed', async () => {
    const other = await startGeocodingStub();
    await fetch(other.url);

    await other.close();

    await expect(fetch(other.url)).rejects.toThrow('fetch failed');
  });
});
