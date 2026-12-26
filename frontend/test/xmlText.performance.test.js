import { describe, it, expect } from 'vitest';
import fc from 'fast-check';

import { readXml } from '../src/lib/xmlText.js';
import { takesLessThan } from './duration.js';

describe('reading XML', () => {
  it('stays fast whatever is repeated', () => {
    const piece = fc.oneof(
      fc.string({ minLength: 1, maxLength: 10 }),
      fc.constantFrom(
        '<',
        '<a',
        '<a ',
        '<a b="',
        "<a b='>",
        '<!--',
        '<![CDATA[',
        '&',
        '&#',
        '<a/>',
        '"',
      ),
    );
    fc.assert(
      fc.property(piece, (repeated) => {
        const text = `<gpx>${repeated.repeat(200_000 / repeated.length)}</gpx>`;
        const listener = { open: () => {}, close: () => {}, text: () => {} };
        expect(takesLessThan(500, () => readXml(text, listener))).toBe(true);
      }),
      { numRuns: 40 },
    );
  });
});
