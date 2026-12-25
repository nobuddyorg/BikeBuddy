import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { apiRequest } = vi.hoisted(() => ({ apiRequest: vi.fn() }));
vi.mock('../src/ui/api.js', () => ({ apiRequest }));
vi.mock('../src/ui/i18n.js', () => ({
  t: (key) => key,
  tApi: (key) => key,
  getLocale: () => 'en',
}));

const { fetchPlans, requestRoute } = await import('../src/ui/plannerRequests.js');

const ROUTE_LIMIT_MS = 60_000;

/** An answer whose head has arrived and whose body breaks off. */
const brokenOff = (status) =>
  new Response(
    new ReadableStream({ start: (stream) => stream.error(new TypeError('network error')) }),
    { status },
  );

/** Like fetch: never answers, but ends with its signal. */
const hang = (path, { signal } = {}) =>
  new Promise((resolve) => {
    signal?.addEventListener('abort', () => resolve({ networkError: signal.reason }));
  });

beforeEach(() => vi.spyOn(console, 'error').mockImplementation(() => {}));

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('an answer of the planner’s API', () => {
  it.each([200, 503])('that breaks off after a %i reads as a network error', async (status) => {
    apiRequest.mockResolvedValue({ response: brokenOff(status) });

    expect(await fetchPlans()).toMatchObject({ problem: 'errors.network' });
  });
});

describe('a route request that hangs', () => {
  it('is given up after a minute', async () => {
    vi.useFakeTimers();
    apiRequest.mockImplementation(hang);
    const settled = vi.fn();
    requestRoute({ stops: [] }).then(settled);

    await vi.advanceTimersByTimeAsync(ROUTE_LIMIT_MS - 1);
    expect(settled).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(settled).toHaveBeenCalledWith({ problem: 'errors.network' });
  });
});
