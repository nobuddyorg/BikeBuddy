import { describe, expect, it } from 'vitest';
import { plannedLines } from '../src/lib/tripCostLines.js';

const EUR = (amount) => ({ amount, currency: 'EUR' });

describe('plannedLines', () => {
  it('keeps what the rider planned, and nothing that was paid', () => {
    const ferry = { id: 'a', name: 'Ferry', planned: EUR(80) };
    const toll = { id: 'b', name: 'Toll' };

    expect(plannedLines([{ ...ferry, paid: EUR(85) }, toll])).toStrictEqual([ferry, toll]);
  });

  it('leaves out hotels and the fuel', () => {
    const lines = [
      { id: 'a', name: 'Inn', stayId: 'w', paid: EUR(90) },
      { id: 'b', name: '', isFuel: true, paid: EUR(30) },
    ];

    expect(plannedLines(lines)).toEqual([]);
  });
});
