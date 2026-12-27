'use strict';

const { lookUpPlaces } = require('./index');
const { createRateLimiter } = require('../lib/rateLimit');
const { createRiderSlots } = require('../lib/riderSlots');
const { PlacesUnavailableError } = require('../lib/nominatim');
const { riderStores, fullHouse, RIDERS_FULL } = require('../../test/fakes/riderStores');
const { signedInAs, signedOut, fixedClock } = require('../../test/fakes/collaborators');
const { jsonRequest } = require('../../test/fakes/jsonRequest');

const POSITION = { lat: 49.7039, lon: 9.2644 };
const SEARCH = { text: 'Miltenberg', near: POSITION, language: 'de' };
const PLACE = { name: 'Miltenberg', detail: 'Bayern, Deutschland', ...POSITION };
const NEARBY = { places: [{ kind: 'fuel', name: 'Avia', ...POSITION }], isCut: false };

const limiterOf = (capacity) => createRateLimiter({ capacity, refillIntervalMs: 30_000 });

function setUp({
  authenticate = signedInAs('u1'),
  users,
  queued,
  rateLimiter = limiterOf(10),
  answer = async () => [PLACE],
  nearby = async () => NEARBY,
} = {}) {
  const findPlaces = vi.fn(answer);
  const findNearby = vi.fn(nearby);
  const warn = vi.fn();
  const { collaborators } = riderStores({ users, queued });
  const lookupSlots = createRiderSlots(2);
  const run = (readBody, { as = authenticate } = {}) =>
    lookUpPlaces(jsonRequest(readBody), {
      ...collaborators,
      authenticate: as,
      rateLimiter,
      lookupSlots,
      places: { findPlaces },
      placesNearby: { findNearby },
      now: fixedClock,
      warn,
    });
  const withBody = (body) => vi.fn(async () => body);
  return { findPlaces, findNearby, warn, run, withBody };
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

  it('asks the other service for what a rider stops for, and only that', async () => {
    const { findPlaces, findNearby, run, withBody } = setUp();

    const response = await run(withBody({ kind: 'fuel', at: POSITION, language: 'de' }));

    expect(response).toEqual({ status: 200, jsonBody: NEARBY });
    expect(findNearby.mock.calls).toStrictEqual([[{ kind: 'fuel', at: POSITION }]]);
    expect(findPlaces).not.toHaveBeenCalled();
  });

  it('answers 503 where that service is down, and never that nothing is there', async () => {
    const { run, withBody, warn } = setUp({
      nearby: async () => {
        throw new PlacesUnavailableError('the Overpass server ran out of time');
      },
    });

    expect(await run(withBody({ kind: 'fuel', at: POSITION }))).toMatchObject({
      status: 503,
      jsonBody: { error: 'errors.placesUnavailable' },
    });
    expect(warn).toHaveBeenCalledWith('the Overpass server ran out of time');
  });

  it('returns 401 without reading the body when the caller is not signed in', async () => {
    const { findPlaces, run, withBody } = setUp({ authenticate: signedOut });
    const readBody = withBody(SEARCH);

    const response = await run(readBody);

    expect(response).toEqual({ status: 401, jsonBody: { error: 'errors.unauthorized' } });
    expect(readBody).not.toHaveBeenCalled();
    expect(findPlaces).not.toHaveBeenCalled();
  });

  // The place in the sign-in screen alone would leave the outside service open to anybody.
  it('answers 403 to a new rider while every place is taken, asking nobody', async () => {
    const { findPlaces, run, withBody } = setUp({ users: fullHouse() });

    expect(await run(withBody(SEARCH))).toEqual(RIDERS_FULL);
    expect(findPlaces).not.toHaveBeenCalled();
  });

  it('answers 410 while the deletion of the account is queued', async () => {
    const { findPlaces, run, withBody } = setUp({
      authenticate: signedInAs('u1', { userOid: 'oid-1' }),
      queued: [{ id: 'oid-1', userId: 'u1' }],
    });

    expect((await run(withBody(SEARCH))).status).toBe(410);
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

  describe('while two lookups of the same rider are waiting', () => {
    /** Starts two lookups the place service answers only once `finish` is called. */
    async function setUpWaitingLookups(options) {
      const answered = Promise.withResolvers();
      const lookups = setUp({ answer: () => answered.promise, ...options });
      const waiting = [SEARCH, SEARCH].map((search) => lookups.run(lookups.withBody(search)));
      await vi.waitFor(() => expect(lookups.findPlaces).toHaveBeenCalledTimes(2));
      const finish = () => {
        answered.resolve([PLACE]);
        return Promise.all(waiting);
      };
      return { ...lookups, finish };
    }

    it('refuses a third one with 429, before the body is read', async () => {
      const { findPlaces, run, withBody, finish } = await setUpWaitingLookups();
      const readBody = withBody(SEARCH);

      const response = await run(readBody);

      expect(response).toEqual({
        status: 429,
        headers: { 'Retry-After': '5' },
        jsonBody: { error: 'errors.placeRateLimited' },
      });
      expect(readBody).not.toHaveBeenCalled();
      expect(findPlaces).toHaveBeenCalledTimes(2);
      expect((await finish()).map(({ status }) => status)).toEqual([200, 200]);
    });

    it('takes nothing off the rate limit for the refused one', async () => {
      const { run, withBody, finish } = await setUpWaitingLookups({ rateLimiter: limiterOf(3) });
      await run(withBody(SEARCH));
      await finish();

      expect((await run(withBody(SEARCH))).status).toBe(200);
    });

    it('does not hold up another rider', async () => {
      const { findPlaces, run, withBody, finish } = await setUpWaitingLookups();

      const other = run(withBody(SEARCH), { as: signedInAs('u2') });

      await vi.waitFor(() => expect(findPlaces).toHaveBeenCalledTimes(3));
      await finish();
      expect((await other).status).toBe(200);
    });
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
