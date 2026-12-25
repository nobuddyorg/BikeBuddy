'use strict';

const {
  currentTime,
  newId,
  uploadRateLimiter,
  uploadByteLimiter,
  collectionSaveRateLimiter,
  routePlanRateLimiter,
  placeLookupRateLimiter,
  planSlots,
  lookupSlots,
  mapLoadRateLimiter,
  exportRateLimiter,
  exportSlots,
} = require('./system');

describe('system', () => {
  it('reads the current time', () => {
    const before = Date.now();
    const time = currentTime();
    expect(time).toBeInstanceOf(Date);
    expect(time.getTime()).toBeGreaterThanOrEqual(before);
    expect(time.getTime()).toBeLessThanOrEqual(Date.now());
  });

  it('generates a fresh v4 UUID each time', () => {
    const first = newId();
    expect(first).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    expect(newId()).not.toBe(first);
  });

  it('holds one upload budget per rider for this instance', () => {
    const rider = `rider-${newId()}`;
    const outcome = uploadRateLimiter.take(rider, { nowMs: Date.now() });
    expect(outcome).toEqual({ allowed: true });
  });

  it('holds a budget of 300 saved collections per rider, apart from the uploads', () => {
    const rider = `rider-${newId()}`;
    const now = Date.now();
    uploadRateLimiter.take(rider, { nowMs: now });
    const outcomes = Array.from({ length: 301 }, () =>
      collectionSaveRateLimiter.take(rider, { nowMs: now }),
    );

    expect(outcomes.filter(({ allowed }) => allowed)).toHaveLength(300);
    expect(outcomes.at(-1).allowed).toBe(false);
  });

  it('holds an allowance of 2 GB of uploads per rider for this instance', () => {
    const rider = `rider-${newId()}`;
    const nowMs = Date.now();

    expect(uploadByteLimiter.take(rider, { nowMs, cost: 2 * 1024 ** 3 })).toEqual({
      allowed: true,
    });
    expect(uploadByteLimiter.take(rider, { nowMs }).allowed).toBe(false);
  });

  it.each([
    ['60 map loads', mapLoadRateLimiter, 60],
    ['5 exports', exportRateLimiter, 5],
  ])('holds a budget of %s per rider for this instance', (_label, limiter, budget) => {
    const rider = `rider-${newId()}`;
    const nowMs = Date.now();
    const outcomes = Array.from({ length: budget + 1 }, () => limiter.take(rider, { nowMs }));

    expect(outcomes.filter(({ allowed }) => allowed)).toHaveLength(budget);
    expect(outcomes.at(-1).allowed).toBe(false);
  });

  it('holds a budget of 60 planned routes per rider for this instance', () => {
    const rider = `rider-${newId()}`;
    const now = Date.now();
    const outcomes = Array.from({ length: 61 }, () =>
      routePlanRateLimiter.take(rider, { nowMs: now }),
    );

    expect(outcomes.filter(({ allowed }) => allowed)).toHaveLength(60);
    expect(outcomes.at(-1).allowed).toBe(false);
  });

  it('holds a budget of 60 place lookups per rider, apart from the planned routes', () => {
    const rider = `rider-${newId()}`;
    const now = Date.now();
    routePlanRateLimiter.take(rider, { nowMs: now });
    const outcomes = Array.from({ length: 61 }, () =>
      placeLookupRateLimiter.take(rider, { nowMs: now }),
    );

    expect(outcomes.filter(({ allowed }) => allowed)).toHaveLength(60);
    expect(outcomes.at(-1).allowed).toBe(false);
  });

  it.each([
    ['planned route', planSlots, 1],
    ['place lookups', lookupSlots, 2],
    ['export', exportSlots, 1],
  ])('runs %s of one rider only so many at a time', async (_label, slots, limit) => {
    const rider = `rider-${newId()}`;
    const { promise, resolve } = Promise.withResolvers();
    const work = vi.fn(() => promise);
    const running = Array.from({ length: limit }, () => slots.run(rider, { work, refusal: '' }));

    expect(await slots.run(rider, { work, refusal: 'refused' })).toBe('refused');
    expect(work).toHaveBeenCalledTimes(limit);
    resolve();
    await Promise.all(running);
  });

  describe('routing', () => {
    afterEach(() => {
      vi.unstubAllEnvs();
      vi.unstubAllGlobals();
    });

    // The client is built at load, so each case loads the module afresh; fetch never leaves here.
    async function requestSentWith(environment) {
      for (const [name, value] of Object.entries(environment)) vi.stubEnv(name, value);
      const fetchRoute = vi.fn(async () => Response.json({ trip: { legs: [] } }));
      vi.stubGlobal('fetch', fetchRoute);
      delete require.cache[require.resolve('./system')];
      const { routing } = require('./system');
      await routing.findRoutes({ stops: [], motorways: false, alternatives: false });
      const [url, { headers }] = fetchRoute.mock.lastCall;
      return { url, clientId: headers['X-Client-Id'] };
    }

    it('asks the public server, unnamed, unless configured', async () => {
      expect(await requestSentWith({ ROUTING_URL: '', ROUTING_CLIENT_ID: '' })).toEqual({
        url: 'https://valhalla1.openstreetmap.de/route',
        clientId: undefined,
      });
    });

    it('asks the server in ROUTING_URL as the app in ROUTING_CLIENT_ID', async () => {
      const environment = {
        ROUTING_URL: 'http://127.0.0.1:43123',
        ROUTING_CLIENT_ID: 'bikebuddy-test',
      };
      expect(await requestSentWith(environment)).toEqual({
        url: 'http://127.0.0.1:43123/route',
        clientId: 'bikebuddy-test',
      });
    });
  });

  describe('places', () => {
    afterEach(() => {
      vi.unstubAllEnvs();
      vi.unstubAllGlobals();
    });

    // Built at load like the routing client; fetch never leaves here.
    function loadWith(environment) {
      for (const [name, value] of Object.entries(environment)) vi.stubEnv(name, value);
      const fetchPlaces = vi.fn(async () => Response.json([]));
      vi.stubGlobal('fetch', fetchPlaces);
      delete require.cache[require.resolve('./system')];
      return { places: require('./system').places, fetchPlaces };
    }
    const SEARCH = { text: 'Miltenberg', language: 'de' };

    it('asks no server unless one is configured', async () => {
      const { places, fetchPlaces } = loadWith({ GEOCODING_URL: '', GEOCODING_USER_AGENT: '' });

      await expect(places.findPlaces(SEARCH)).rejects.toThrow('place search is switched off');
      expect(fetchPlaces).not.toHaveBeenCalled();
    });

    it('asks the server in GEOCODING_URL as the app in GEOCODING_USER_AGENT', async () => {
      const { places, fetchPlaces } = loadWith({
        GEOCODING_URL: 'http://127.0.0.1:43124',
        GEOCODING_USER_AGENT: 'BikeBuddy test',
      });

      expect(await places.findPlaces(SEARCH)).toEqual([]);

      const [url, { headers }] = fetchPlaces.mock.lastCall;
      expect(url).toMatch(/^http:\/\/127\.0\.0\.1:43124\/search\?/);
      expect(headers).toEqual({ 'User-Agent': 'BikeBuddy test' });
    });
  });
});
