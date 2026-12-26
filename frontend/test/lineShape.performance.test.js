import { describe, it, expect } from 'vitest';

import { shapeIndexes } from '../src/lib/lineShape.js';
import { takesLessThan } from './duration.js';

describe('shapeIndexes', () => {
  it('takes no longer for each point of a very long line, whatever its shape', () => {
    const spiral = (count) =>
      Array.from({ length: count }, (_, step) => [
        Math.exp(-step / 50),
        step % 2 ? Math.exp(-step / 50) : 0,
      ]);
    const line = spiral(50_000);
    expect(takesLessThan(1500, () => shapeIndexes(line, 1000))).toBe(true);
  });
});
