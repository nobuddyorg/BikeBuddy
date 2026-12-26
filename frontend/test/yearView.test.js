import { describe, expect, it } from 'vitest';
import { lineColour } from '../src/lib/lineColours.js';
import { yearView } from '../src/lib/yearView.js';

const LINES = [0, 1].map((index) => lineColour(index));
const on = (day) => ({ id: day, name: `Ride of ${day}`, createdAt: `${day}T09:00:00` });

describe('the rides of a year', () => {
  it('are numbered from the first one, each with a line of its own', () => {
    const [january, june, before] = ['2026-01-01', '2026-06-04', '2025-12-31'].map(on);
    expect(yearView({ tours: [june, before, january], year: 2026 })).toEqual({
      collection: { id: '2026', name: '2026', description: '', texts: [] },
      items: [
        { ...{ id: january.id, name: january.name, number: 1, tour: january }, ...LINES[0] },
        { ...{ id: june.id, name: june.name, number: 2, tour: june }, ...LINES[1] },
      ],
      highlights: { chosen: [], suggested: [] },
    });
  });

  it('say of the year only what the list knows of each, whichever was opened before', () => {
    const opened = {
      ...on('2026-01-01'),
      elevationGain: 900,
      maxElevation: 780,
      movingSeconds: 60,
    };
    const { items } = yearView({ tours: [on('2026-02-01'), opened], year: 2026 });
    expect(items[0].tour).toEqual({ ...on('2026-01-01'), elevationGain: 900 });
  });

  it('leave out one without a date', () => {
    expect(yearView({ tours: [{ ...on('2026-01-01'), createdAt: '' }], year: 2026 }).items).toEqual(
      [],
    );
  });

  it('may be none', () => {
    expect(yearView({ tours: [on('2025-06-01')], year: 2026 }).items).toEqual([]);
  });
});
