'use strict';

const { lookUpPlaces } = require('./index');
const { createRateLimiter } = require('../lib/rateLimit');
const { PlacesUnavailableError } = require('../lib/nominatim');
const { signedInAs, signedOut, fixedClock } = require('../../test/fakes/collaborators');
const { jsonRequest } = require('../../test/fakes/jsonRequest');

const POSITION = { lat: 49.7039, lon: 9.2644 };
const SEARCH = { text: 'Miltenberg', near: POSITION, language: 'de' };
const PLACE = { name: 'Miltenberg', detail: 'Bayern, Deutschland', ...POSITION };

const limiterOf = (capacity) => createRateLimiter({ capacity, refillIntervalMs: 30_000 });

function setUp({
  authenticate = signedInAs('u1'),
  rateLimiter = limiterOf(10),
  answer = async () => [PLACE],
} = {}) {
  const findPlaces = vi.fn(answer);
  const warn = vi.fn();
  const run = (readBody, { as = authenticate } = {}) =>
    lookUpPlaces(jsonRequest(readBody), {
      authenticate: as,
      rateLimiter,
      places: { findPlaces },
      now: fixedClock,
      warn,
    });
  const withBody = (body) => vi.fn(async () => body);
  return { findPlaces, warn, run, withBody };
}

const failingWith = (failure) => ({
  answer: async () => {
    throw failure;
  },
});

describe('POST /api/places/lookup', () => {
  it('answers with the places found', async () => {
    const { run, withBody } = setUp();

    expect(await run(withBody(SEARCH))).toEqual({ status: 200, jsonBody: { places: [PLACE] } });
  });

  it('answers with an empty list when nothing is found', async () => {
    const { run, withBody } = setUp({ answer: async () => [] });

    expect(await run(withBody(SEARCH))).toEqual({ status: 200, jsonBody: { places: [] } });
  });

  it.each([
    ['a text', SEARCH],
    ['a position', { at: POSITION, language: 'en' }],
  ])('looks up %s without anything that names the rider', async (_label, lookup) => {
    const { findPlaces, run, withBody } = setUp();

    await run(withBody({ ...lookup, userId: 'u1' }));

    expect(findPlaces.mock.calls).toStrictEqual([[lookup]]);
  });

  it('returns 401 without reading the body when the caller is not signed in', async () => {
    const { findPlaces, run, withBody } = setUp({ authenticate: signedOut });
    const readBody = withBody(SEARCH);

    const response = await run(readBody);

    expect(response).toEqual({ status: 401, jsonBody: { error: 'errors.unauthorized' } });
    expect(readBody).not.toHaveBeenCalled();
    expect(findPlaces).not.toHaveBeenCalled();
  });

  it('returns 429 over the rate limit, before the body is read', async () => {
    const { findPlaces, run, withBody } = setUp({ rateLimiter: limiterOf(1) });
    await run(withBody(SEARCH));
    const readBody = withBody(SEARCH);

    const response = await run(readBody);

    expect(response).toEqual({
      status: 429,
      headers: { 'Retry-After': '30' },
      jsonBody: { error: 'errors.placeRateLimited' },
    });
    expect(readBody).not.toHaveBeenCalled();
    expect(findPlaces).toHaveBeenCalledTimes(1);
  });

  it('counts the rate of each rider alone', async () => {
    const { run, withBody } = setUp({ rateLimiter: limiterOf(1) });
    await run(withBody(SEARCH));

    expect((await run(withBody(SEARCH), { as: signedInAs('u2') })).status).toBe(200);
  });

  it.each([
    ['a text of one character', async () => ({ ...SEARCH, text: 'M' })],
    ['a JSON null', async () => null],
    ['a body that is not JSON', async () => undefined],
  ])('returns 400 for %s, asking no place service', async (_label, readBody) => {
    const { findPlaces, run } = setUp();

    const response = await run(readBody);

    expect(response).toEqual({ status: 400, jsonBody: { error: 'errors.placeInvalid' } });
    expect(findPlaces).not.toHaveBeenCalled();
  });

  it('returns 503 with Retry-After and logs only why when the place service is unavailable', async () => {
    const outage = new PlacesUnavailableError('the place service answered 502');
    const { warn, run, withBody } = setUp(failingWith(outage));

    const response = await run(withBody(SEARCH));

    expect(response).toEqual({
      status: 503,
      headers: { 'Retry-After': '30' },
      jsonBody: { error: 'errors.placesUnavailable' },
    });
    expect(warn.mock.calls).toEqual([['the place service answered 502']]);
  });

  it('rethrows any other failure', async () => {
    const { warn, run, withBody } = setUp(failingWith(new TypeError('a bug')));

    await expect(run(withBody(SEARCH))).rejects.toThrow('a bug');
    expect(warn).not.toHaveBeenCalled();
  });
});
