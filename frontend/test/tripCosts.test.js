import { describe, expect, it } from 'vitest';
import { decimalOf, perPerson, tripCosts } from '../src/lib/tripCosts.js';
import { idAt, IDS, smallTrip } from './smallTrip.js';

const euros = (amount) => ({ amount, currency: 'EUR' });
const francs = (amount) => ({ amount, currency: 'CHF' });

describe('the costs of a trip', () => {
  const costsOf = ({ costs, plannedKm = 0, ...changes } = {}) =>
    tripCosts(smallTrip({ ...changes, ...(costs && { costs }) }), { plannedKm });
  const withStay = (changes) =>
    smallTrip().stays.map((stay) => (stay.id === IDS.HOTEL ? { ...stay, ...changes } : stay));

  it('begin with the hotels one sleeps at, each once', () => {
    expect(costsOf()).toEqual({
      rows: [{ key: IDS.HOTEL, name: 'Hotel Sonne', stayId: IDS.HOTEL, planned: euros(120) }],
      sums: [{ currency: 'EUR', planned: 120, paid: 0 }],
      hotelsWithoutPrice: 0,
    });
  });

  it('have no sum of what is free, but its price is known', () => {
    const { rows, ...others } = costsOf({ stays: withStay({ price: francs(0) }) });
    expect(rows).toMatchObject([{ planned: francs(0) }]);
    expect(others).toEqual({ sums: [], hotelsWithoutPrice: 0 });
  });

  it('are none where one sleeps nowhere yet', () => {
    const days = smallTrip().days.map((day) => ({ ...day, end: { kind: 'open' } }));
    expect(costsOf({ days })).toEqual({ rows: [], sums: [], hotelsWithoutPrice: 0 });
  });

  it('keep two hotels apart, with what was paid for each', () => {
    const [first, second, ...others] = smallTrip().days;
    const end = { kind: 'stay', stayId: IDS.OTHER_HOTEL };
    const lines = [
      { id: idAt(30), name: 'Hotel Sonne', stayId: IDS.HOTEL, paid: euros(100) },
      { id: idAt(31), name: 'Hotel Mond', stayId: IDS.OTHER_HOTEL, paid: euros(50) },
    ];
    const { rows } = costsOf({ days: [first, { ...second, end }, ...others], costs: { lines } });
    expect(rows.map(({ key, name, paid }) => [key, name, paid])).toEqual([
      [IDS.HOTEL, 'Hotel Sonne', euros(100)],
      [IDS.OTHER_HOTEL, '', euros(50)],
    ]);
  });

  it('call a hotel without a name by its address', () => {
    expect(costsOf({ stays: withStay({ name: '' }) }).rows[0].name).toBe('Beispielweg 1, Colmar');
  });

  it('count the hotels nobody knows a price for, unless they are paid', () => {
    const stays = withStay({ price: undefined });
    const line = { id: idAt(30), name: 'Hotel', stayId: IDS.HOTEL, paid: euros(99) };
    expect(costsOf({ stays })).toMatchObject({ sums: [], hotelsWithoutPrice: 1 });
    expect(costsOf({ stays, costs: { lines: [line] } }).hotelsWithoutPrice).toBe(0);
  });

  it('show what was paid for a hotel beside its price', () => {
    const line = { id: idAt(30), name: 'As it was called', stayId: IDS.HOTEL, paid: francs(110) };
    const { rows, sums } = costsOf({ costs: { lines: [line] } });
    expect(rows).toEqual([
      {
        key: IDS.HOTEL,
        name: 'Hotel Sonne',
        stayId: IDS.HOTEL,
        costId: idAt(30),
        planned: euros(120),
        paid: francs(110),
      },
    ]);
    expect(sums).toEqual([
      { currency: 'EUR', planned: 120, paid: 0 },
      { currency: 'CHF', planned: 0, paid: 110 },
    ]);
  });

  it('keep what was paid for a hotel where nobody sleeps any more', () => {
    const line = { id: idAt(30), name: 'Hotel Mond', stayId: IDS.OTHER_HOTEL, paid: euros(50) };
    const { rows } = costsOf({ costs: { lines: [line] } });
    expect(rows[1]).toEqual({
      key: idAt(30),
      costId: idAt(30),
      name: 'Hotel Mond',
      stayId: IDS.OTHER_HOTEL,
      paid: euros(50),
    });
  });

  describe('for fuel', () => {
    const KNOWN = { litresPer100Km: 5.5, pricePerLitre: euros(1.859), lines: [] };
    const fuel = (costs, plannedKm) =>
      costsOf({ costs, plannedKm }).rows.find(({ isFuel }) => isFuel);

    it('are worked out from the way, the use and the price', () => {
      expect(fuel(KNOWN, 640)).toEqual({
        key: 'fuel',
        name: '',
        isFuel: true,
        planned: euros(65.44),
      });
    });

    it('are not there unless all three are known', () => {
      const { litresPer100Km, pricePerLitre } = KNOWN;
      expect(fuel(KNOWN, 0)).toBeUndefined();
      expect(fuel({ litresPer100Km, lines: [] }, 640)).toBeUndefined();
      expect(fuel({ pricePerLitre, lines: [] }, 640)).toBeUndefined();
    });

    it('are there once something was paid', () => {
      const line = { id: idAt(31), name: '', isFuel: true, paid: euros(70) };
      const { rows } = costsOf({ costs: { lines: [line] } });
      expect(rows.slice(1)).toEqual([
        { key: 'fuel', name: '', isFuel: true, costId: idAt(31), paid: euros(70) },
      ]);
    });
  });

  it('add up each currency on its own, without rounding errors', () => {
    const lines = [
      { id: idAt(32), name: 'Coffee', planned: francs(0.1) },
      { id: idAt(33), name: 'Cake', planned: francs(0.2), paid: francs(4.35) },
      { id: idAt(34), name: 'Not known yet' },
    ];
    const { rows, sums } = costsOf({ costs: { lines } });
    expect(rows.slice(1).map(({ key, name }) => [key, name])).toEqual([
      [idAt(32), 'Coffee'],
      [idAt(33), 'Cake'],
      [idAt(34), 'Not known yet'],
    ]);
    expect(sums).toEqual([
      { currency: 'EUR', planned: 120, paid: 0 },
      { currency: 'CHF', planned: 0.3, paid: 4.35 },
    ]);
  });
});

describe('what each pays', () => {
  it('is all for one who rides alone', () => {
    expect(perPerson(euros(96.5), 1)).toEqual({ share: euros(96.5), rest: euros(0) });
  });

  it('is a whole number of cents, and the rest is said', () => {
    expect(perPerson(euros(100), 3)).toEqual({ share: euros(33.33), rest: euros(0.01) });
    expect(perPerson(francs(0.05), 6)).toEqual({ share: francs(0), rest: francs(0.05) });
    // 1.15 × 100 is a little less than 115.
    expect(perPerson(euros(1.15), 5)).toEqual({ share: euros(0.23), rest: euros(0) });
  });
});

describe('a typed amount', () => {
  it.each([
    ['12.5', 12.5],
    [' 12,50 ', 12.5],
    ['7', 7],
    ['0', 0],
    ['1000000', 1_000_000],
    ['1000000.01', undefined],
    ['1.250', undefined],
    ['1.250,00', 1250],
    ['1,250.00', 1250],
    ['12.345.67,8', undefined],
    ['123.456,78', 123_456.78],
    ['1.000.000,00', 1_000_000],
    ['1 234,56', 1234.56],
    ['1\u202f234,56', 1234.56],
    ['1 234', 1234],
    ['1 000 000', 1_000_000],
    ['999 999.5', 999_999.5],
    ['1 23', undefined],
    ['1 2345', undefined],
    ['0123 456', undefined],
    ['12,5 000', undefined],
    ['1.25,00', undefined],
    ['1.000.00,50', undefined],
    ['1.250.00', undefined],
    ['0001.250,00', undefined],
    ['1.250,5.0', undefined],
    ['.5', undefined],
    ['5.', undefined],
    ['-5', undefined],
    ['12 EUR', undefined],
    ['EUR 12', undefined],
    ['', undefined],
  ])('reads %j as %j', (text, value) => {
    expect(decimalOf(text, 2)).toBe(value);
  });

  it('has as many decimals as there can be', () => {
    expect(decimalOf('1,859', 3)).toBe(1.859);
  });
});
