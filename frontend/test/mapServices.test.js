import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { apiRequest } = vi.hoisted(() => ({ apiRequest: vi.fn() }));
vi.mock('../src/ui/api.js', () => ({ apiRequest }));
vi.mock('../src/ui/i18n.js', () => ({
  t: (key) => key,
  tApi: (key) => key,
  getLocale: () => 'fr',
}));

const ROUTE_LIMIT_MS = 60_000;
const HOTEL = { lat: 47.91, lon: 7.1 };

const answering = (body) => Promise.resolve({ response: new Response(JSON.stringify(body)) });
/** Like fetch: never answers, but ends with its signal. */
const hang = (path, { signal } = {}) =>
  new Promise((resolve) => {
    signal?.addEventListener('abort', () => resolve({ networkError: signal.reason }));
  });
const asked = () => apiRequest.mock.calls.map(([path, { body }]) => [path, JSON.parse(body)]);
const flush = () => new Promise((resolve) => setTimeout(resolve));

describe('the map services', () => {
  let services;

  beforeEach(async () => {
    vi.resetModules();
    vi.stubGlobal('document', { visibilityState: 'visible' });
    apiRequest.mockReset();
    services = await import('../src/ui/mapServices.js');
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('are asked for one kind of place around a spot, for its nearest town and for how far one gets', async () => {
    apiRequest.mockImplementation(() => answering({ places: [], isCut: false }));
    const stop = { ...HOTEL, name: 'Odern' };

    const { answer } = await services.lookUpNearby({ kind: 'fuel', at: stop });
    await services.lookUpTown(stop);
    await services.requestReach({ at: stop, minutes: 54 });

    expect(answer).toEqual({ places: [], isCut: false });
    // What a place is called concerns nobody.
    expect(asked()).toEqual([
      ['/api/v1/places/lookup', { kind: 'fuel', at: HOTEL }],
      ['/api/v1/places/lookup', { town: true, at: HOTEL, language: 'fr' }],
      ['/api/v1/routes/reach', { at: HOTEL, minutes: 54 }],
    ]);
  });

  it('find hotels near a stop with the search for places', async () => {
    apiRequest.mockImplementation(() => answering({ places: [{ name: 'Inn', ...HOTEL }] }));

    const { answer } = await services.lookUpNearby({ kind: 'hotel', at: HOTEL });

    expect(answer).toEqual({ places: [{ kind: 'hotel', name: 'Inn', ...HOTEL }], isCut: false });
    expect(asked()).toEqual([
      ['/api/v1/places/lookup', { stays: true, at: HOTEL, language: 'fr' }],
    ]);
  });

  it('say of hotels too that there was no answer', async () => {
    apiRequest.mockImplementation(async () => ({ response: new Response('{}', { status: 503 }) }));

    const outcome = await services.lookUpNearby({ kind: 'hotel', at: HOTEL });

    expect(outcome).toMatchObject({ status: 503 });
    expect(outcome).not.toHaveProperty('answer');
  });

  it('get one request each at a time, and none for what nobody waits for any more', async () => {
    let answerRoute;
    apiRequest.mockImplementation((path) =>
      path === '/api/v1/routes/plan'
        ? new Promise((resolve) => (answerRoute = resolve))
        : answering({ places: [] }),
    );
    let isOpen = true;
    const waiting = { isWanted: () => isOpen };

    const first = services.requestRoute({ stops: [] }, waiting);
    const second = services.requestRoute({ stops: [HOTEL] }, waiting);
    await services.lookUpPlaces({ at: HOTEL });
    expect(asked().map(([path]) => path)).toEqual(['/api/v1/routes/plan', '/api/v1/places/lookup']);

    isOpen = false;
    answerRoute({ response: new Response('{"distanceKm":64}') });
    expect(await first).toEqual({ answer: { distanceKm: 64 } });
    expect(await second).toEqual({ problem: '' });
    expect(apiRequest).toHaveBeenCalledTimes(2);
  });

  it('search for what was typed at once, whatever is still under way', async () => {
    apiRequest.mockImplementation(hang);
    services.lookUpPlaces({ at: HOTEL });
    services.lookUpPlaces({ at: HOTEL, stays: true });
    services.lookUpPlaces({ text: 'Col' });
    services.lookUpPlaces({ text: 'Colmar' });
    await flush();

    expect(asked().map(([, { language, ...lookup }]) => [language, lookup])).toEqual([
      ['fr', { text: 'Col' }],
      ['fr', { text: 'Colmar' }],
      ['fr', { at: HOTEL }],
    ]);
  });

  it('answer at once what is stored, beside a calculation', async () => {
    apiRequest.mockImplementation(hang);
    services.requestRoute({ stops: [] });
    services.askInTime('/api/v1/collections/t/routes', { dayId: 'd' });
    await flush();

    expect(apiRequest).toHaveBeenCalledTimes(2);
  });

  it('are given up after a minute, which starts with the turn', async () => {
    vi.useFakeTimers();
    apiRequest.mockImplementation(hang);

    const first = services.requestRoute({ stops: [] });
    const second = services.requestRoute({ stops: [HOTEL] });
    await vi.advanceTimersByTimeAsync(ROUTE_LIMIT_MS - 1);
    expect(apiRequest).toHaveBeenCalledTimes(1);

    await vi.advanceTimersByTimeAsync(1);
    expect(await first).toEqual({ problem: 'errors.network' });
    expect(apiRequest).toHaveBeenCalledTimes(2);

    await vi.advanceTimersByTimeAsync(ROUTE_LIMIT_MS);
    expect(await second).toEqual({ problem: 'errors.network' });
    expect(vi.getTimerCount()).toBe(0);
  });
});
