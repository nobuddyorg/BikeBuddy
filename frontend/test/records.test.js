import fc from 'fast-check';
import { describe, expect, it, vi } from 'vitest';
import { recordsOf } from '../src/lib/records.js';

const KM_PER_DEGREE = 111.195;
/** Points 200 m apart, each leg turned by so many degrees against the one before, to the right and back. */
function winding({ degrees, legs, first = 0, spacingKm = 0.2 }) {
  let [lat, lon] = [0, 0];
  return [
    [lat, lon],
    ...Array.from({ length: legs }, (_, index) => {
      const heading = ((first + (index % 2 === 0 ? 0 : degrees)) * Math.PI) / 180;
      lat += (Math.cos(heading) * spacingKm) / KM_PER_DEGREE;
      lon += (Math.sin(heading) * spacingKm) / KM_PER_DEGREE;
      return [lat, lon];
    }),
  ];
}

const part = (id, { figures = {}, ...changes } = {}) => ({
  ...{ id, kind: 'ridden', date: `2027-06-0${id}`, lines: [], figures },
  ...changes,
});
const recordOf = (kind, parts) => recordsOf(parts).find((record) => record.kind === kind);

describe('records', () => {
  it('has none among no parts', () => {
    expect(recordsOf([])).toEqual([]);
  });

  it('has the best of each figure, in the order it is shown', () => {
    const parts = [
      part(1, {
        figures: { km: 212, highestMetres: 610, climbMetres: 1240, averageKmh: 48 },
        lines: [winding({ degrees: 20, legs: 40 })],
      }),
      part(2, {
        figures: { km: 143, highestMetres: 1012, climbMetres: 1890, averageKmh: 51 },
        lines: [winding({ degrees: 60, legs: 40 })],
      }),
      part(3, { figures: { km: 180, highestMetres: 800, climbMetres: 900, averageKmh: 44 } }),
    ];
    expect(recordsOf(parts)).toEqual([
      { kind: 'longest', value: 212, partId: 1 },
      { kind: 'highest', value: 1012, partId: 2 },
      { kind: 'climb', value: 1890, partId: 2 },
      { kind: 'curves', value: expect.any(Number), partId: 2 },
      { kind: 'average', value: 51, partId: 2 },
    ]);
  });

  it('leaves out what is only planned, and a day of rest', () => {
    const parts = [
      part(1, { figures: { km: 100 } }),
      part(2, { figures: { km: 120 } }),
      part(3, { figures: { km: 300 }, kind: 'planned' }),
      part(4, { figures: { km: 400 }, kind: 'rest' }),
    ];
    expect(recordsOf(parts)).toEqual([{ kind: 'longest', value: 120, partId: 2 }]);
  });

  it('needs two that know the figure, and that have some of it', () => {
    const parts = [
      part(1, { figures: { km: 100, climbMetres: 0 } }),
      part(2, { figures: { highestMetres: 500, climbMetres: 300 } }),
    ];
    expect(recordsOf(parts)).toEqual([]);
  });

  it('gives a tie to the earlier day, whatever order they are in', () => {
    const tied = ['3', '1', '2'].map((id) => part(id, { figures: { km: 100 } }));
    expect(recordOf('longest', tied)).toEqual({ kind: 'longest', value: 100, partId: '1' });
  });
});

describe('how much the road turns', () => {
  const curvesOf = (lines) =>
    recordOf('curves', [
      part(1, { lines }),
      part(2, { lines: [winding({ degrees: 7, legs: 40 })] }),
    ]);

  it('adds up the bends to both sides, per km', () => {
    // 39 bends of 30° over 8 km.
    expect(curvesOf([winding({ degrees: 30, legs: 40 })]).value).toBeCloseTo((39 * 30) / 8, 0);
  });

  it('takes the shorter way round between two headings', () => {
    // A little east of south, and a little west of it.
    const southward = winding({ degrees: 30, legs: 40, first: 165 });
    expect(curvesOf([southward]).value).toBeCloseTo((39 * 30) / 8, 0);
  });

  it('sees no bend between two lines, and adds up their km', () => {
    const line = winding({ degrees: 30, legs: 20 });
    expect(curvesOf([line, line]).value).toBeCloseTo((2 * 19 * 30) / 8, 0);
  });

  it('is measured on the ground: a degree of longitude is short in the north', () => {
    const inTheNorth = winding({ degrees: 30, legs: 40 }).map(([lat, lon]) => [
      lat + 60,
      lon / Math.cos((60 * Math.PI) / 180),
    ]);
    expect(curvesOf([inTheNorth]).value).toBeCloseTo((39 * 30) / 8, 0);
  });

  it('is not misled by a receiver that trembles where the rider stands, or on a straight road', () => {
    const straight = winding({ degrees: 0, legs: 40 });
    const [lat, lon] = straight[20];
    const trembling = Array.from({ length: 50 }, (_, index) => [
      lat + (index % 3) * 0.0001,
      lon + (index % 2) * 0.0001,
    ]);
    const parts = (line) => [part(1, { lines: [line] }), part(2, { lines: [line] })];
    expect(recordsOf(parts(straight.toSpliced(20, 0, ...trembling)))).toEqual([]);
    expect(recordsOf(parts(winding({ degrees: 5, legs: 40 })))).toEqual([]);
    expect(recordsOf(parts(winding({ degrees: 6, legs: 40 })))).toHaveLength(1);
  });

  it('is worked out once for a line, however often the look back is drawn', () => {
    const line = winding({ degrees: 30, legs: 40 });
    const reads = vi.spyOn(line, Symbol.iterator);
    const parts = [part(1, { lines: [line] }), part(2, { lines: [line] })];
    expect(recordsOf(parts)).toEqual(recordsOf(parts));
    expect(reads).toHaveBeenCalledOnce();
  });

  it('says nothing of a ride around the block', () => {
    const [short, enough] = [24, 26].map((legs) => winding({ degrees: 45, legs }));
    const rides = (line) => [part(1, { lines: [line] }), part(2, { lines: [line] })];
    expect(recordsOf(rides(short))).toEqual([]);
    expect(recordsOf(rides(enough))).toEqual([
      { kind: 'curves', value: expect.any(Number), partId: 1 },
    ]);
  });
});

it('no ridden part is ever better than the record, whatever order they are in', () => {
  const parts = fc
    .array(fc.tuple(fc.integer({ min: 0, max: 900 }), fc.integer({ min: 0, max: 5000 })), {
      maxLength: 9,
    })
    .map((figures) =>
      figures.map(([km, climbMetres], index) => part(index + 1, { figures: { km, climbMetres } })),
    );
  fc.assert(
    fc.property(parts, (inOrder) => {
      const records = recordsOf(inOrder);
      expect(recordsOf(inOrder.toReversed())).toEqual(records);
      const bestKm = Math.max(0, ...inOrder.map(({ figures }) => figures.km));
      for (const { value } of records.filter(({ kind }) => kind === 'longest'))
        expect(value).toBe(bestKm);
    }),
  );
});
