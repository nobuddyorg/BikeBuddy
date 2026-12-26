import { describe, it, expect } from 'vitest';
import fc from 'fast-check';

import { readItinerary } from '../src/lib/itineraryText.js';
import { takesLessThan } from './duration.js';

describe('reading an itinerary', () => {
  // Half a second for each of the 60 texts, which is what it checks: more than a test may take.
  it('stays fast whatever is repeated', { timeout: 30_000 }, () => {
    const piece = fc.oneof(
      fc.string({ minLength: 1, maxLength: 12 }),
      fc.constantFrom(
        'a > ',
        ' -',
        '1. ',
        'day 1: ',
        'a, ',
        '(1 km',
        ' via ',
        '{',
        '[',
        '"',
        '. ',
        'a\n',
      ),
    );
    fc.assert(
      fc.property(piece, (repeated) => {
        const texts = [
          repeated.repeat(100_000),
          `Day 1: ${repeated.repeat(19_000 / repeated.length)}`,
        ];
        expect(takesLessThan(500, () => texts.forEach(readItinerary))).toBe(true);
      }),
      { numRuns: 60 },
    );
  });
});
