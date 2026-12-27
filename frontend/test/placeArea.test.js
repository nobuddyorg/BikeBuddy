import { describe, expect, it } from 'vitest';
import { AREA_FIELDS, areaOf, placeFrom } from '../src/lib/placeArea.js';

describe('areaOf', () => {
  it('takes over the codes of a place, and nothing else', () => {
    const area = { countryCode: 'FR', regionCodes: ['FR-68'] };

    expect(areaOf({ name: 'Colmar', lat: 48, lon: 7, ...area })).toStrictEqual(area);
    expect(Object.keys(area)).toEqual([...AREA_FIELDS]);
  });

  it('has no field for what is not known', () => {
    expect(areaOf({ countryCode: 'FR' })).toStrictEqual({ countryCode: 'FR' });
    expect(areaOf({ name: 'At sea' })).toStrictEqual({});
  });
});

describe('placeFrom', () => {
  it('stores where it is and what it is called, as long as a name can be', () => {
    const found = { name: 'x'.repeat(201), detail: 'Alsace', kind: 'hotel', lat: 48, lon: 7 };
    const { name, ...place } = placeFrom({ ...found, countryCode: 'FR' });

    expect(name).toHaveLength(200);
    expect(place).toStrictEqual({ lat: 48, lon: 7, countryCode: 'FR' });
  });
});
