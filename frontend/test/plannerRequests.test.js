import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { apiRequest } = vi.hoisted(() => ({ apiRequest: vi.fn() }));
vi.mock('../src/ui/api.js', () => ({ apiRequest }));
vi.mock('../src/ui/i18n.js', () => ({
  t: (key) => key,
  tApi: (key) => key,
  getLocale: () => 'en',
}));

const { fetchPlans } = await import('../src/ui/plannerRequests.js');

/** An answer whose head has arrived and whose body breaks off. */
const brokenOff = (status) =>
  new Response(
    new ReadableStream({ start: (stream) => stream.error(new TypeError('network error')) }),
    { status },
  );

beforeEach(() => vi.spyOn(console, 'error').mockImplementation(() => {}));

afterEach(() => {
  vi.restoreAllMocks();
});

describe('an answer of the planner’s API', () => {
  it.each([200, 503])('that breaks off after a %i reads as a network error', async (status) => {
    apiRequest.mockResolvedValue({ response: brokenOff(status) });

    expect(await fetchPlans()).toMatchObject({ problem: 'errors.network' });
  });
});
