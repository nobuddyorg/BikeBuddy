'use strict';

const { createOverpassClient, nearbySwitchedOff } = require('./overpass');
const { PlacesUnavailableError } = require('./nominatim');
const FUEL = require('../../test/fixtures/services/overpass-fuel-alps.json');
const OUT_OF_TIME = require('../../test/fixtures/services/overpass-out-of-time.json');

const URL_OF_SERVER = 'http://127.0.0.1:8004/api/interpreter';
const USER_AGENT = 'BikeBuddy (+https://bikebuddy.example.org/)';
const T0 = Date.parse('2026-12-26T10:00:00Z');
const KEPT_MS = 3 * 24 * 60 * 60 * 1000;
const LOOKUP = { kind: 'fuel', at: { lat: 46.61234, lon: 8.56789 } };
const lookupAt = (lat) => ({ ...LOOKUP, at: { lat, lon: 8 } });
const refusing = (status, headers) => async () => new Response('<html>', { status, headers });

function setUp({ respond = async () => Response.json(FUEL) } = {}) {
  let time = T0;
  const fetchPlaces = vi.fn(respond);
  const client = createOverpassClient({
    ...{ url: URL_OF_SERVER, userAgent: USER_AGENT },
    fetchPlaces,
    now: () => time,
  });
  return { ...client, fetchPlaces, advance: (milliseconds) => (time += milliseconds) };
}

async function failureOf(asked) {
  const failure = await asked.catch((error) => error);
  expect(failure).toBeInstanceOf(PlacesUnavailableError);
  // It could quote the position, and logs must not hold it.
  expect(failure).not.toHaveProperty('cause');
  return failure.message;
}

describe('the request to Overpass', () => {
  it('names the app, says where only to a kilometre, and follows no redirect', async () => {
    const { findNearby, fetchPlaces } = setUp();

    await findNearby(LOOKUP);

    const [url, { method, headers, body, redirect }] = fetchPlaces.mock.lastCall;
    expect([url, method, redirect]).toEqual([URL_OF_SERVER, 'POST', 'error']);
    expect(headers).toStrictEqual({ 'User-Agent': USER_AGENT });
    expect([...body.keys()]).toEqual(['data']);
    expect(body.get('data')).toContain('"amenity"="fuel"](around:10000,46.61,8.57)');
  });

  it('is answered with the places', async () => {
    const { places, isCut } = await setUp().findNearby(LOOKUP);

    expect([places[0].name, isCut]).toEqual(['Hubrol', false]);
  });

  it('gives up after twelve seconds', async () => {
    const timeout = vi.spyOn(AbortSignal, 'timeout');
    const { findNearby, fetchPlaces } = setUp();

    await findNearby(LOOKUP);

    expect(timeout).toHaveBeenCalledWith(12_000);
    expect(fetchPlaces.mock.lastCall[1].signal).toBe(timeout.mock.results[0].value);
    timeout.mockRestore();
  });
});

describe('a failure of Overpass', () => {
  it.each([400, 429, 504])('says only that it answered %i', async (status) => {
    const { findNearby } = setUp({ respond: refusing(status) });

    expect(await failureOf(findNearby(LOOKUP))).toBe(`the Overpass server answered ${status}`);
  });

  it('says so without a word of explanation as well', async () => {
    const { findNearby } = setUp({ respond: async () => new Response(null, { status: 502 }) });

    expect(await failureOf(findNearby(LOOKUP))).toBe('the Overpass server answered 502');
  });

  it.each([
    ['a query that ran out of time', OUT_OF_TIME],
    ['places with a remark', { ...FUEL, remark: 'runtime error' }],
    ['no list of places', {}],
  ])('is %s, which is not "nothing here"', async (_title, answer) => {
    const { findNearby } = setUp({ respond: async () => Response.json(answer) });

    expect(await failureOf(findNearby(LOOKUP))).toBe('the Overpass server ran out of time');
  });

  it.each([
    ['nothing listens there', () => Promise.reject(new TypeError('fetch failed'))],
    ['the answer is no JSON', async () => new Response('<html>')],
    ['the answer is too large', async () => new Response(`"${'x'.repeat(500_000)}"`)],
  ])('says only that it did not answer where %s', async (_title, respond) => {
    expect(await failureOf(setUp({ respond }).findNearby(LOOKUP))).toBe(
      'the Overpass server did not answer',
    );
  });

  it('is not kept: the next tap asks again', async () => {
    const { findNearby, fetchPlaces } = setUp();
    fetchPlaces.mockImplementationOnce(refusing(504));

    await failureOf(findNearby(LOOKUP));

    expect((await findNearby(LOOKUP)).places).toHaveLength(FUEL.elements.length);
  });

  it.each([
    ['a minute, where it does not say for how long', undefined, 60_000],
    ['as long as it says', { 'Retry-After': '600' }, 600_000],
    ['a minute where it says less', { 'Retry-After': '5' }, 60_000],
    ['an hour at most', { 'Retry-After': '17280' }, 3_600_000],
    ['a minute where it names a date', { 'Retry-After': 'Sat, 26 Dec 2026 11:00:00 GMT' }, 60_000],
  ])('leaves it alone after one request too many for %s', async (_title, headers, restMs) => {
    const { findNearby, fetchPlaces, advance } = setUp();
    fetchPlaces.mockImplementationOnce(refusing(429, headers));
    await failureOf(findNearby(LOOKUP));

    advance(restMs - 1);
    expect(await failureOf(findNearby(LOOKUP))).toContain('left alone');
    expect(fetchPlaces).toHaveBeenCalledTimes(1);

    advance(1);
    await findNearby(LOOKUP);
    expect(fetchPlaces).toHaveBeenCalledTimes(2);
  });
});

describe('the answers kept', () => {
  it('serve everybody within a kilometre for three days', async () => {
    const { findNearby, fetchPlaces, advance } = setUp();
    const first = await findNearby(LOOKUP);

    advance(KEPT_MS - 1);
    expect(await findNearby({ ...LOOKUP, at: { lat: 46.609, lon: 8.571 } })).toBe(first);
    expect(fetchPlaces).toHaveBeenCalledTimes(1);

    // Read just now, and still as old as it is.
    advance(1);
    await findNearby(LOOKUP);
    expect(fetchPlaces).toHaveBeenCalledTimes(2);
  });

  it('are of one kind and one place', async () => {
    const { findNearby, fetchPlaces } = setUp();

    await findNearby(LOOKUP);
    await findNearby({ ...LOOKUP, kind: 'pass' });
    await findNearby(lookupAt(47));

    expect(fetchPlaces).toHaveBeenCalledTimes(3);
  });

  it('are 300, without the one unused for longest', async () => {
    const { findNearby, fetchPlaces } = setUp();
    const lookups = Array.from({ length: 300 }, (_, index) => lookupAt(40 + index / 100));
    for (const lookup of lookups) await findNearby(lookup);
    await findNearby(lookups[0]);

    await findNearby(lookupAt(50));
    await findNearby(lookups[0]);
    expect(fetchPlaces).toHaveBeenCalledTimes(301);

    await findNearby(lookups[1]);
    expect(fetchPlaces).toHaveBeenCalledTimes(302);
  });
});

describe('the pace', () => {
  /** Requests that are answered by hand. */
  function setUpSlow() {
    const answers = [];
    const respond = () =>
      new Promise((resolve) => answers.push(() => resolve(Response.json(FUEL))));
    return { ...setUp({ respond }), answers };
  }
  const settled = () => new Promise((resolve) => setImmediate(resolve));

  it('is one request at a time for all riders', async () => {
    const { findNearby, fetchPlaces, answers } = setUpSlow();
    const asked = [47, 48].map((lat) => findNearby(lookupAt(lat)));
    await settled();
    expect(fetchPlaces).toHaveBeenCalledTimes(1);

    answers[0]();
    await asked[0];
    await settled();
    expect(fetchPlaces).toHaveBeenCalledTimes(2);

    answers[1]();
    expect((await asked[1]).isCut).toBe(false);
  });

  it('asks once for what two riders want at the same time', async () => {
    const { findNearby, fetchPlaces, answers } = setUpSlow();
    const asked = [findNearby(LOOKUP), findNearby(LOOKUP)];
    await settled();

    answers[0]();

    expect(await asked[0]).toBe(await asked[1]);
    expect(fetchPlaces).toHaveBeenCalledTimes(1);
  });

  it('refuses the fourth at once, and takes one again when there is room', async () => {
    const { findNearby, fetchPlaces, answers } = setUpSlow();
    const asked = [47, 48, 49].map((lat) => findNearby(lookupAt(lat)));

    expect(await failureOf(findNearby(lookupAt(50)))).toContain('waiting');

    await settled();
    answers[0]();
    const first = await asked[0];
    findNearby(lookupAt(50));
    await settled();
    expect(fetchPlaces).toHaveBeenCalledTimes(2);
    // What is known needs no room.
    expect(await findNearby(lookupAt(47))).toBe(first);
  });

  it('goes on after a failure', async () => {
    const { findNearby, fetchPlaces } = setUp();
    fetchPlaces.mockImplementationOnce(refusing(504));
    const asked = [findNearby(lookupAt(47)), findNearby(lookupAt(48))];

    await failureOf(asked[0]);
    expect((await asked[1]).places).not.toEqual([]);
  });
});

describe('nearbySwitchedOff', () => {
  it('is unavailable, whatever is asked', async () => {
    expect(await failureOf(nearbySwitchedOff.findNearby(LOOKUP))).toContain('switched off');
  });
});
