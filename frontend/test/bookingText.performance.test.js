import { describe, it, expect } from 'vitest';
import fc from 'fast-check';

import { readBooking } from '../src/lib/bookingText.js';
import { takesLessThan } from './duration.js';

describe('reading a booking text', () => {
  it('stays fast whatever is repeated', () => {
    const piece = fc.oneof(
      fc.string({ minLength: 1, maxLength: 12 }),
      fc.constantFrom(
        '1 ',
        '12:00 to ',
        'check-in 1 ',
        '4 june - ',
        'phone +',
        'https://',
        'a\n',
        'hotel ',
        '1.1.',
        '(',
        'address:',
        'nights 1 ',
      ),
    );
    fc.assert(
      fc.property(piece, (repeated) => {
        const text = repeated.repeat(100_000);
        expect(takesLessThan(500, () => readBooking(text, { today: '2026-12-25' }))).toBe(true);
      }),
      { numRuns: 60 },
    );
  });
});
