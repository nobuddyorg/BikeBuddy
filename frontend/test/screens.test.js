import { describe, it, expect, vi } from 'vitest';
import { lazily } from '../src/ui/screens.js';

vi.mock('../src/ui/modal.js', () => ({}));
vi.mock('../src/ui/router.js', () => ({}));

describe('lazily', () => {
  it('loads and sets up a screen once, for calls at once and later', async () => {
    const screen = { setup: vi.fn() };
    const importScreen = vi.fn().mockResolvedValue(screen);
    const load = lazily(importScreen);

    expect(await Promise.all([load(), load()])).toEqual([screen, screen]);
    expect(await load()).toBe(screen);

    expect(importScreen).toHaveBeenCalledTimes(1);
    expect(screen.setup).toHaveBeenCalledTimes(1);
  });

  it('tells every caller of a failure and tries again at the next call', async () => {
    const screen = { setup: vi.fn() };
    const offline = new Error('offline');
    const load = lazily(vi.fn().mockRejectedValueOnce(offline).mockResolvedValue(screen));

    const outcomes = await Promise.allSettled([load(), load()]);

    expect(outcomes.map(({ reason }) => reason)).toEqual([offline, offline]);
    expect(await load()).toBe(screen);
    expect(screen.setup).toHaveBeenCalledTimes(1);
  });
});
