'use strict';

const { suggestHighlights, coverOf } = require('./highlights');

const HOUR = 60;
// A degree of latitude is 111.32 km, so this many are one kilometre.
const KILOMETRE = 1 / 111.32;
const LOOKS = ['0000000000000000', 'ffff000000000000', '0000ffff00000000', '00000000ffff0000'];

const takenAfter = (minutes) =>
  new Date(Date.UTC(2026, 5, 1, 8, minutes)).toISOString().slice(0, 19);
const tourOf = (id, images) => ({ id, images });
const idsOf = (pictures) => pictures.map(({ imageId }) => imageId);
const suggest = (tours, { chosen = [], dismissed = [], ...options } = {}) =>
  idsOf(suggestHighlights({ tours, chosen, dismissed, ...options }));

describe('suggestHighlights', () => {
  it('has nothing to suggest without tours, or for a tour without photos', () => {
    expect(suggest([])).toEqual([]);
    expect(suggest([{ id: 't1' }, tourOf('t2', [])])).toEqual([]);
  });

  it('names a picture by its tour and its image, without its facts', () => {
    const tours = [tourOf('t1', [{ id: 'a', sharpness: 5, lat: 48, lon: 11 }])];

    expect(suggestHighlights({ tours, chosen: [], dismissed: [] })).toStrictEqual([
      { tourId: 't1', imageId: 'a' },
    ]);
  });

  it('suggests photos without any facts, in the order they were added', () => {
    expect(suggest([tourOf('t1', [{ id: 'a' }, { id: 'b' }, { id: 'c' }])])).toEqual([
      'a',
      'b',
      'c',
    ]);
  });

  it('takes the sharpest first, and one without facts last', () => {
    const images = [
      { id: 'unknown' },
      { id: 'blurred', sharpness: 0 },
      { id: 'sharp', sharpness: 90 },
      { id: 'fair', sharpness: 40 },
    ];

    expect(suggest([tourOf('t1', images)])).toEqual(['sharp', 'fair', 'blurred', 'unknown']);
  });

  it('goes round by round, so that no tour fills the list alone', () => {
    const tours = [
      tourOf('t1', [
        { id: 'a1', sharpness: 9 },
        { id: 'a2', sharpness: 8 },
        { id: 'a3', sharpness: 7 },
      ]),
      tourOf('t2', [
        { id: 'b1', sharpness: 3 },
        { id: 'b2', sharpness: 2 },
      ]),
    ];

    expect(suggest(tours)).toEqual(['a1', 'b1', 'a2', 'b2', 'a3']);
    expect(suggest(tours, { most: 3 })).toEqual(['a1', 'b1', 'a2']);
  });

  it('suggests 24 pictures at most, with the chosen ones', () => {
    const images = Array.from({ length: 30 }, (_, index) => ({ id: `i${index}` }));
    const chosen = images.slice(0, 5).map(({ id }) => ({ tourId: 't1', imageId: id }));

    expect(suggest([tourOf('t1', images)])).toHaveLength(24);
    expect(suggest([tourOf('t1', images)], { chosen })).toHaveLength(19);
  });

  it('suggests nothing beside more chosen pictures than it would offer', () => {
    const images = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];
    const chosen = ['a', 'b'].map((imageId) => ({ tourId: 't1', imageId }));

    expect(suggest([tourOf('t1', images)], { chosen, most: 1 })).toEqual([]);
  });

  it('leaves out what is chosen already and what was dismissed', () => {
    const images = [{ id: 'chosen' }, { id: 'dismissed' }, { id: 'left' }];

    expect(
      suggest([tourOf('t1', images)], {
        chosen: [{ tourId: 't1', imageId: 'chosen' }],
        dismissed: ['dismissed'],
      }),
    ).toEqual(['left']);
  });

  it('counts no chosen picture that is gone', () => {
    const chosen = [
      { tourId: 'gone', imageId: 'a' },
      { tourId: 't1', imageId: 'gone' },
    ];

    expect(suggest([tourOf('t1', [{ id: 'a' }, { id: 'b' }])], { chosen, most: 2 })).toEqual([
      'a',
      'b',
    ]);
  });

  describe('of one tour', () => {
    const first = { id: 'first', sharpness: 9 };
    const second = { id: 'second', sharpness: 8 };
    const suggestedOf = (one, other) =>
      suggest([
        tourOf('t1', [
          { ...first, ...one },
          { ...second, ...other },
        ]),
      ]);

    it.each([
      ['1.9 km apart', 1.9, ['first']],
      ['2 km apart', 2, ['first', 'second']],
    ])('with two pictures %s', (_title, kilometres, expected) => {
      const position = { lat: 0, lon: 11 };
      const other = { lat: kilometres * KILOMETRE, lon: 11 };

      expect(suggestedOf(position, other)).toEqual(expected);
    });

    it.each([
      ['19 minutes', 19, ['first']],
      ['20 minutes', 20, ['first', 'second']],
    ])('with two pictures taken within %s, whichever came first', (_title, minutes, expected) => {
      const early = { takenAt: takenAfter(0) };
      const late = { takenAt: takenAfter(minutes) };

      expect(suggestedOf(early, late)).toEqual(expected);
      expect(suggestedOf(late, early)).toEqual(expected);
    });

    it.each([
      ['nine', '1111111110000000', ['first']],
      ['ten', '1111111111000000', ['first', 'second']],
    ])('with two looks that differ in %s bits', (_title, look, expected) => {
      expect(suggestedOf({ look: LOOKS[0] }, { look })).toEqual(expected);
    });

    it.each([
      ['its place', { lat: 48, lon: 11 }, { takenAt: takenAfter(0) }],
      ['its time', { takenAt: takenAfter(0) }, { lat: 48, lon: 11 }],
      ['its look', { look: LOOKS[0] }, {}],
    ])('with one picture that alone knows %s', (_title, one, other) => {
      expect(suggestedOf(one, other)).toEqual(['first', 'second']);
      expect(suggestedOf(other, one)).toEqual(['first', 'second']);
    });

    it('compares with every picture taken before, not only the last', () => {
      const images = [
        { id: 'a', sharpness: 9, takenAt: takenAfter(0) },
        { id: 'b', sharpness: 8, takenAt: takenAfter(2 * HOUR) },
        { id: 'near a', sharpness: 7, takenAt: takenAfter(5) },
        { id: 'c', sharpness: 6, takenAt: takenAfter(4 * HOUR) },
      ];

      expect(suggest([tourOf('t1', images)])).toEqual(['a', 'b', 'c']);
    });

    it('keeps its distance from a chosen picture too', () => {
      const images = [
        { id: 'chosen', takenAt: takenAfter(0) },
        { id: 'near', takenAt: takenAfter(10) },
        { id: 'far', takenAt: takenAfter(HOUR) },
      ];

      expect(
        suggest([tourOf('t1', images)], { chosen: [{ tourId: 't1', imageId: 'chosen' }] }),
      ).toEqual(['far']);
    });
  });

  describe('of several tours at one place and time', () => {
    const together = { lat: 48, lon: 11, takenAt: takenAfter(0) };

    it('has one of each, however close', () => {
      const tours = [
        tourOf('t1', [{ id: 'a', ...together, look: LOOKS[1] }]),
        tourOf('t2', [{ id: 'b', ...together, look: LOOKS[2] }]),
      ];

      expect(suggest(tours)).toEqual(['a', 'b']);
    });

    it('but never the same picture twice: the next best stands for the second tour', () => {
      const tours = [
        tourOf('t1', [{ id: 'a', sharpness: 9, look: LOOKS[1] }]),
        tourOf('t2', [
          { id: 'copy', sharpness: 8, look: LOOKS[1] },
          { id: 'other', sharpness: 7, look: LOOKS[3] },
        ]),
      ];

      expect(suggest(tours)).toEqual(['a', 'other']);
    });

    it('gives no first place to a tour that has a chosen picture', () => {
      const tours = [
        tourOf('t1', [
          { id: 'chosen', sharpness: 9 },
          { id: 'better', sharpness: 8 },
        ]),
        tourOf('t2', [{ id: 'worse', sharpness: 1 }]),
      ];
      const chosen = [{ tourId: 't1', imageId: 'chosen' }];

      expect(suggest(tours, { chosen, most: 2 })).toEqual(['worse']);
      expect(suggest(tours, { chosen })).toEqual(['worse', 'better']);
    });
  });
});

describe('coverOf', () => {
  const landscape = { width: 1200, height: 900 };
  const tours = [
    tourOf('t1', [
      { id: 'first', sharpness: 99, width: 900, height: 1200 },
      { id: 'wide', sharpness: 5, ...landscape },
      { id: 'sharp wide', sharpness: 50, ...landscape },
    ]),
    tourOf('t2', [{ id: 'elsewhere', sharpness: 80, ...landscape }]),
  ];
  const highlights = ['first', 'wide', 'sharp wide'].map((imageId) => ({ tourId: 't1', imageId }));

  it('is the one the rider chose, highlight or not', () => {
    const cover = { tourId: 't2', imageId: 'elsewhere' };

    expect(coverOf({ tours, cover, chosen: highlights, suggested: [] })).toStrictEqual(cover);
  });

  it.each([
    ['none was chosen', {}],
    ['the chosen one is gone', { cover: { tourId: 't1', imageId: 'deleted' } }],
    ['the tour of the chosen one is gone', { cover: { tourId: 'deleted', imageId: 'wide' } }],
  ])('is the sharpest landscape highlight where %s', (_title, choice) => {
    const best = { tourId: 't1', imageId: 'sharp wide' };

    expect(coverOf({ tours, ...choice, chosen: highlights, suggested: [] })).toStrictEqual(best);
    expect(coverOf({ tours, ...choice, chosen: [], suggested: highlights })).toStrictEqual(best);
  });

  it('is a favourite, however much better a suggested one is', () => {
    const [first, ...suggested] = highlights;

    expect(coverOf({ tours, chosen: [first], suggested })).toStrictEqual(first);
  });

  it.each([
    ['narrower than 1,200 pixels', { width: 1199, height: 900 }],
    ['square', { width: 1200, height: 1200 }],
    ['upright', { width: 1200, height: 1600 }],
    ['of unknown size', {}],
    ['of unknown width', { height: 900 }],
  ])('is the first highlight where the others are %s', (_title, size) => {
    const images = [{ id: 'a' }, { id: 'b', sharpness: 9, ...size }];

    expect(
      coverOf({
        tours: [tourOf('t1', images)],
        chosen: images.map(({ id }) => ({ tourId: 't1', imageId: id })),
        suggested: [],
      }),
    ).toStrictEqual({ tourId: 't1', imageId: 'a' });
  });

  it('is none without a highlight', () => {
    expect(coverOf({ tours, chosen: [], suggested: [] })).toBeUndefined();
  });
});
