import { describe, expect, it } from 'vitest';
import { filesOf, inParts, pageFileName, zipFileName } from '../src/lib/takeAlongFiles.js';

const part = (number, tourIds, kind = 'ridden') => ({ number, tourIds, kind });
const ride = (id, more = {}) => ({
  ...{ id, name: `Ride ${id}`, createdAt: '2025-06-06T07:00:00Z', images: [] },
  ...more,
});
const namesOf = (parts, rides) =>
  filesOf({ parts }, { rides, photoFolder: 'Fotos' }).map(({ name }) => name);

describe('the files of a look back', () => {
  it('are the GPX file of each ride and its photos, with dates', () => {
    const images = [{ id: 'x', takenAt: '2025-06-06T12:31:00' }, { id: 'y' }];
    const rides = [ride('a', { name: 'Über die Höhen', images })];
    expect(filesOf({ parts: [part(3, ['a'])] }, { rides, photoFolder: 'Fotos' })).toEqual([
      { name: '03_Über_die_Höhen.gpx', changedAt: '2025-06-06T07:00:00Z', tourId: 'a' },
      {
        ...{ name: 'Fotos/03_Über_die_Höhen_01.jpg', changedAt: '2025-06-06T12:31:00' },
        ...{ tourId: 'a', imageId: 'x' },
      },
      {
        ...{ name: 'Fotos/03_Über_die_Höhen_02.jpg', changedAt: '2025-06-06T07:00:00Z' },
        ...{ tourId: 'a', imageId: 'y' },
      },
    ]);
  });

  it('are of nothing that is only planned or could not be read', () => {
    const parts = [part(1, ['a']), part(2, [], 'planned'), part(3, ['gone']), part(4, ['b'])];
    expect(namesOf(parts, [ride('a'), ride('b')])).toEqual(['01_Ride_a.gpx', '04_Ride_b.gpx']);
  });

  it('tell several rides of a day apart', () => {
    const rides = ['a', 'b', 'c'].map((id) => ride(id, { name: 'Tour' }));
    expect(namesOf([part(1, ['a']), part(2, ['b', 'c'])], rides)).toEqual([
      '01_Tour.gpx',
      '02a_Tour.gpx',
      '02b_Tour.gpx',
    ]);
  });

  it('sort by number however many there are', () => {
    expect(namesOf([part(7, ['a']), part(120, ['b'])], [ride('a'), ride('b')])).toEqual([
      '007_Ride_a.gpx',
      '120_Ride_b.gpx',
    ]);
  });

  it('have a name on every system', () => {
    const named = (name) => namesOf([part(1, ['a'])], [ride('a', { name })])[0];
    expect(named('../../C:\\etc|*?')).toBe('01__C_etc_.gpx');
    expect(named('🏍')).toBe('01_bikebuddy.gpx');
    // As a Mac writes it, in two characters.
    expect(named('U\u0308ber')).toBe('01_\u00dcber.gpx');
    expect(named('ä'.repeat(300))).toBe(`01_${'ä'.repeat(60)}.gpx`);
  });
});

describe('the parts of what is too big for one file', () => {
  const sized = (...sizes) => sizes.map((size) => ({ size }));

  it('are as few as hold the files in their order', () => {
    expect(inParts(sized(4, 6, 1, 5, 5), 10)).toEqual([sized(4, 6), sized(1, 5), sized(5)]);
    expect(inParts(sized(4, 6), 10)).toEqual([sized(4, 6)]);
    expect(inParts(sized(0, 1), 10)).toEqual([sized(0, 1)]);
    expect(inParts([], 10)).toEqual([]);
  });

  it('leave out no file above the limit', () => {
    expect(inParts(sized(1, 11, 1), 10)).toEqual([sized(1), sized(11), sized(1)]);
  });
});

describe('the names of what is saved', () => {
  it('come from the name of the look back', () => {
    expect(zipFileName('Vosges in June', { number: 1, count: 1 })).toBe('Vosges_in_June.zip');
    expect(zipFileName('Vosges in June', { number: 2, count: 3 })).toBe('Vosges_in_June_2.zip');
    expect(pageFileName('Vosges in June')).toBe('Vosges_in_June.html');
  });
});
