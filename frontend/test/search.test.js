import { describe, expect, it } from 'vitest';
import { createSearch, withSearch } from '../src/lib/search.js';

const TODAY = '2026-07-10';
const FEW = { done: 10, planned: 10, collections: 10 };

const on = (date) => `${date}T10:00:00Z`;
const account = {
  tours: [
    {
      id: 'jura',
      name: 'Round the Jura',
      createdAt: on('2025-05-01'),
      distance: 240,
      photoCount: 2,
    },
    { id: 'alps', name: 'Alps', createdAt: on('2026-05-01'), distance: 200, elevationGain: 3001 },
    { id: 'flat', name: 'Home', createdAt: on('2026-06-14'), distance: 40, elevationGain: 600 },
    { id: 'bare', name: 'Bare', distance: null, elevationGain: null, photoCount: 0 },
  ],
  plans: [
    { id: 'far', name: 'Alps and back', distanceKm: 201, places: ['Füssen', 'Kronberg im Taunus'] },
    { id: 'open', name: 'Somewhere' },
  ],
  collections: [
    { id: 'c', name: 'My Alps', updatedAt: on('2026-01-01') },
    {
      ...{ id: 't', name: 'Jura trip', updatedAt: on('2026-02-01') },
      ...{ startDate: '2026-05-30', dayCount: 5, places: ['Hotel Krone, Colmar'], km: 900 },
    },
  ],
  sort: 'date-desc',
  locale: 'en-GB',
};

const ask = ({ word = '', filters = [], most = FEW, ...lists }) =>
  createSearch({ ...account, ...lists })({ word, filters, today: TODAY, most });
const idsOf = ({ done, planned, collections }) => [done.ids, planned.ids, collections.ids];
const find = (word, filters) => idsOf(ask({ word, filters }));
/** The ids of rides with these names or descriptions, in the order they are found. */
const ranked = (word, tours) => ask({ word, tours }).done.ids;
const onlyTour = (tour, word) =>
  ask({ word, tours: [{ id: 'x', name: 'Isar', ...tour }] }).done.hits[0];
const marks = ({ text, indices }) =>
  [...indices]
    .sort((one, other) => one - other)
    .map((index) => text[index])
    .join('');

describe('createSearch', () => {
  it('finds rides, planned routes and collections by their name', () => {
    expect(find('alps')).toEqual([['alps'], ['far'], ['c']]);
    expect(find('jura')).toEqual([['jura'], [], ['t']]);
  });

  it('finds nothing before anything is asked', () => {
    for (const word of ['', '  ', ' - ']) {
      expect(find(word)).toEqual([[], [], []]);
      expect(ask({ word }).isAsked).toBe(false);
    }
    expect(ask({ word: 'nowhere' }).isAsked).toBe(true);
    expect(ask({ filters: ['long'] }).isAsked).toBe(true);
  });

  it('finds the places of a planned route and of a trip', () => {
    expect(find('fuessen')).toEqual([[], ['far'], []]);
    expect(find('colmar')).toEqual([[], [], ['t']]);
    expect(find('taunus fussen')).toEqual([[], ['far'], []]);
  });

  it('finds the day, month or year of a ride and of a trip', () => {
    expect(find('june')).toEqual([['flat'], [], ['t']]);
    expect(find('may 2026')).toEqual([['alps'], [], ['t']]);
    expect(find('14 june')).toEqual([['flat'], [], []]);
    expect(find('2025')).toEqual([['jura'], [], []]);
  });

  it('holds all that is said of a date against one day', () => {
    expect(find('30 may')).toEqual([[], [], ['t']]);
    expect(find('30 june')).toEqual([[], [], []]);
  });

  it('finds each word where it is, in any order', () => {
    expect(find('2026 alps')).toEqual([['alps'], [], []]);
    expect(find('kronberg alps')).toEqual([[], ['far'], []]);
    expect(find('jura colmar june')).toEqual([[], [], ['t']]);
    expect(find('alps 2024')).toEqual([[], [], []]);
  });

  it('looks for all of it in a description too', () => {
    const tours = [
      {
        id: 'both',
        name: 'Rheingau',
        description: 'Pause at the lake',
        createdAt: on('2026-05-01'),
      },
      { id: 'one', name: 'Rheingau', description: 'Home by night' },
      { id: 'unnamed', description: 'Rheingau and a lake' },
    ];
    expect(ranked('lake rheingau', tours)).toEqual(['both', 'unnamed']);
    expect(ranked('lake may', tours)).toEqual(['both']);
    expect(ranked('lake june', tours)).toEqual([]);
  });

  it('puts the best fit first: the name, then the date, then the description', () => {
    const tours = [
      { id: 'description', name: 'Isar', description: 'Like in May' },
      { id: 'date', name: 'Neckar', createdAt: on('2026-05-20') },
      { id: 'inside', name: 'Dismay' },
      { id: 'word', name: 'Round of May' },
      { id: 'start', name: 'May round' },
      { id: 'exact', name: 'May' },
    ];
    expect(ranked('may', tours)).toEqual([
      ...['exact', 'start', 'word', 'inside', 'date', 'description'],
    ]);
    const { planned } = ask({
      word: 'alps',
      plans: [
        { id: 'place', name: 'Isar', places: ['Alps'] },
        { id: 'name', name: 'Alps' },
      ],
    });
    expect(planned.ids).toEqual(['name', 'place']);
  });

  it('puts words that stand together before the same ones apart', () => {
    const tours = [
      { id: 'apart', name: 'See um Rhön' },
      { id: 'together', name: 'Rhön See' },
      { id: 'inside', name: 'Hochrhön Seen' },
    ];
    expect(ranked('rhoen see', tours)).toEqual(['together', 'inside', 'apart']);
  });

  it('puts places before dates', () => {
    const trips = [
      { id: 'date', name: 'A', startDate: '2026-05-01', dayCount: 1 },
      { id: 'place', name: 'B', places: ['Mayrhofen'] },
    ];
    expect(ask({ word: 'may', collections: trips }).collections.ids).toEqual(['place', 'date']);
  });

  it('keeps the order of the lists between equals, and without a word', () => {
    expect(find('', ['thisYear'])[0]).toEqual(['flat', 'alps']);
    expect(ask({ filters: ['thisYear'], sort: 'length-desc' }).done.ids).toEqual(['alps', 'flat']);
    const [alps, jura] = account.collections;
    const both = { word: 'trip', collections: [{ ...alps, name: 'Alps trip' }, jura] };
    expect(ask({ ...both, sort: 'date-asc' }).collections.ids).toEqual(['c', 't']);
    expect(ask({ ...both, sort: 'date-desc' }).collections.ids).toEqual(['t', 'c']);
    expect(ask({ ...both, sort: 'name-desc' }).collections.ids).toEqual(['t', 'c']);
    expect(ask({ ...both, sort: 'length-desc' }).collections.ids).toEqual(['t', 'c']);
    const plans = ['Trip A', 'Trip B'].map((name) => ({ id: name, name }));
    expect(ask({ word: 'trip', sort: 'name-desc', plans }).planned.ids).toEqual([
      ...['Trip B', 'Trip A'],
    ]);
    const tours = [
      { id: 'unnamed', createdAt: on('2026-05-01') },
      { id: 'named', name: 'Isar', createdAt: on('2026-05-02') },
    ];
    expect(ask({ filters: ['thisYear'], tours }).done.ids).toEqual(['named', 'unnamed']);
  });

  it('has filters that work alone; what is not known of a route leaves it out', () => {
    expect(find('', ['thisYear'])).toEqual([['flat', 'alps'], [], []]);
    expect(find('', ['long'])).toEqual([['jura'], ['far'], []]);
    expect(find('', ['photos'])).toEqual([['jura'], [], []]);
    expect(find('', ['steep'])).toEqual([['alps'], [], []]);
  });

  it('combines them with each other and with a word', () => {
    expect(find('home', ['thisYear'])).toEqual([['flat'], [], []]);
    expect(find('', ['thisYear', 'steep'])).toEqual([['alps'], [], []]);
    expect(find('', ['long', 'photos'])).toEqual([['jura'], [], []]);
    expect(find('alps', ['photos'])).toEqual([[], [], []]);
    expect(find('alps', ['long'])).toEqual([[], ['far'], []]);
  });

  it('takes letters apart for a slip of the pen, but only if nothing fits as it is', () => {
    expect(find('smwhere')).toEqual([[], ['open'], []]);
    expect(find('hme')).toEqual([['flat'], [], []]);
    expect(find('hme', ['photos'])).toEqual([[], [], []]);
    // "sm" is in "Somewhere" too, though not together.
    expect(find('sm')).toEqual([[], [], []]);
    expect(find('bar')).toEqual([['bare'], [], []]);
    const tours = [{ id: 'd', name: 'Isar', description: 'River to the brewery' }];
    expect(ranked('rivbrew', tours)).toEqual([]);
  });
});

describe('what the search says of a hit', () => {
  it('marks the words in the name, together or each of them', () => {
    const [hit] = ask({ word: 'jura' }).done.hits;
    expect(hit).toMatchObject({ id: 'jura', isDated: false });
    expect(hit.name).toEqual({ text: 'Round the Jura', indices: [10, 11, 12, 13] });
    expect(hit.place).toEqual({ text: '', indices: [] });
    expect(hit.excerpt).toEqual({ text: '', indices: [] });
    expect(marks(onlyTour({ name: 'Starnberger See Runde' }, 'runde see').name)).toBe('SeeRunde');
    expect(marks(onlyTour({ name: 'Set, See 7' }, 'see 7').name)).toBe('See 7');
  });

  it('marks a letter that a Mac has written as two', () => {
    const { name } = onlyTour({ name: 'Rho\u0308n' }, 'rhon');
    expect(name).toEqual({ text: 'Rhön', indices: [0, 1, 2, 3] });
  });

  it('names a place for each word the name has not', () => {
    const [hit] = ask({
      word: 'alps taunus füssen',
      plans: [
        {
          ...{ id: 'p', name: 'Alps' },
          places: ['Füssen', 'Alps', 'Kronberg im Taunus', 'Ulm', 'Füssen'],
        },
      ],
    }).planned.hits;
    expect(hit.place.text).toBe('Kronberg im Taunus, Füssen');
    expect(marks(hit.place)).toBe('TaunusFüssen');
    expect(marks(hit.name)).toBe('Alps');
    expect(hit.isDated).toBe(false);
  });

  it('names one place where one has all of the words', () => {
    const places = ['Hotel Krone', 'Colmar', 'Hotel am Tor', 'Krone am Tor'];
    const placeFor = (word) =>
      ask({ word, plans: [{ id: 'p', name: 'Alps', places }] }).planned.hits[0].place.text;
    expect(placeFor('hotel')).toBe('Hotel Krone');
    expect(placeFor('alps tor hotel')).toBe('Hotel am Tor');
    expect(placeFor('tor am')).toBe('Hotel am Tor');
    expect(placeFor('krone colmar')).toBe('Hotel Krone, Colmar');
    expect(placeFor('hotel krone colmar')).toBe('Hotel Krone, Colmar');
    expect(placeFor('alps')).toBe('');
  });

  it('says when it is there for its date', () => {
    expect(ask({ word: 'june' }).done.hits[0].isDated).toBe(true);
    const [both] = ask({ word: 'colmar june' }).collections.hits;
    expect(both).toMatchObject({ isDated: true, place: { text: 'Hotel Krone, Colmar' } });
    expect(ask({ word: 'colmar' }).collections.hits[0].isDated).toBe(false);
    const described = { description: 'Coffee in June', createdAt: on('2026-06-14') };
    expect(onlyTour(described, 'june')).toMatchObject({ isDated: true, excerpt: { text: '' } });
    expect(onlyTour(described, 'coffee 2026').isDated).toBe(true);
    expect(onlyTour(described, 'coffee').isDated).toBe(false);
  });

  it('shows a description around the first word, and marks what the cut leaves', () => {
    const description = `${'a'.repeat(40)} coffee ${'b'.repeat(80)} bridge`;
    const { excerpt } = onlyTour({ description }, 'bridge coffee isar');
    expect(excerpt.text).toBe(`…${'a'.repeat(29)} coffee ${'b'.repeat(53)}…`);
    expect(marks(excerpt)).toBe('coffee');
  });

  it('leaves the name of a ride without one empty', () => {
    const { name } = onlyTour({ name: undefined, description: 'Lake' }, 'lake');
    expect(name).toEqual({ text: '', indices: [] });
  });

  it('shows a short description whole, and exactly as much of a longer one', () => {
    expect(onlyTour({ description: 'Coffee by the river' }, 'coffee').excerpt).toEqual({
      text: 'Coffee by the river',
      indices: [0, 1, 2, 3, 4, 5],
    });
    const whole = `${'a'.repeat(30)}x${'b'.repeat(59)}`;
    expect(onlyTour({ description: whole }, 'x').excerpt.text).toBe(whole);
    expect(onlyTour({ description: `a${whole}` }, 'x').excerpt.text).toBe(`…${whole}`);
    expect(onlyTour({ description: `${whole}b` }, 'x').excerpt.text).toBe(`${whole}…`);
  });

  it('marks nothing at the first letter behind the cut', () => {
    const description = `x${'a'.repeat(59)}y`;
    const { excerpt } = onlyTour({ description }, 'x y');
    expect(marks(excerpt)).toBe('x');
    expect(excerpt.text).toBe(`x${'a'.repeat(59)}…`);
  });

  it('marks scattered letters, and says nothing else', () => {
    expect(ask({ word: 'hme' }).done.hits).toEqual([
      {
        id: 'flat',
        name: { text: 'Home', indices: [0, 2, 3] },
        place: { text: '', indices: [] },
        excerpt: { text: '', indices: [] },
        isDated: false,
      },
    ]);
  });

  it('explains only as many as are wanted, and counts them all', () => {
    const { done, planned, collections } = ask({
      word: 'a',
      most: { done: 1, planned: 0, collections: 1 },
      sort: 'name-asc',
    });
    expect(done.ids).toEqual(['alps', 'bare', 'jura']);
    expect(done.hits.map(({ id }) => id)).toEqual(['alps']);
    expect(planned).toEqual({ ids: ['far'], hits: [] });
    expect(collections.ids).toHaveLength(2);
    expect(collections.hits).toHaveLength(1);
  });
});

describe('the last searches', () => {
  it('are five, the latest first, each of them once', () => {
    expect(withSearch(['a', 'b'], ' c ')).toEqual(['c', 'a', 'b']);
    expect(withSearch(['a', 'b'], 'b')).toEqual(['b', 'a']);
    expect(withSearch(['1', '2', '3', '4', '5'], '6')).toEqual(['6', '1', '2', '3', '4']);
    expect(withSearch(['a'], '  ')).toEqual(['a']);
  });

  it('take a word in another case for the same', () => {
    expect(withSearch(['Rhön', 'a'], 'rhoen')).toEqual(['rhoen', 'a']);
  });
});
