import { describe, it, expect, vi } from 'vitest';

// The thinning of the pale layer takes more points than a test may ride through the simplifier in
// the sandbox of a mutant: it stands in here, and its own tests ride the real one.
const { riddenLines } = vi.hoisted(() => ({ riddenLines: vi.fn() }));
vi.mock('../src/lib/riddenRoads.js', () => ({ riddenLines }));

import { linesBehind } from '../src/lib/shareLines.js';

const ride = (id, ...parts) => ({ id, colour: '#1d4ed8', parts });
const eastwards = (from, to) =>
  Array.from({ length: Math.round((to - from) * 100) + 1 }, (_, index) => [48, from + index / 100]);

describe('linesBehind', () => {
  it('thins the roads off the picture together, over the budget of the pale layer', () => {
    riddenLines.mockReturnValueOnce([[9, 10]]);
    const shown = ride('shown', eastwards(8, 9));
    const single = [[47, 8]];
    const behind = linesBehind({
      lines: [shown],
      allLines: [
        shown,
        ride('other', eastwards(9, 10), eastwards(11, 12)),
        ride('single', single),
        ride('few', []),
      ],
    });
    // The parts of every road not on the picture, alone and without a part of one point, go to the
    // pale layer in one thinning, whose lines it draws as its own.
    expect(riddenLines).toHaveBeenCalledWith([eastwards(9, 10), eastwards(11, 12)], {
      mostPoints: 20_000,
    });
    expect(behind).toEqual([{ id: 'behind', parts: [[9, 10]] }]);
  });
});
