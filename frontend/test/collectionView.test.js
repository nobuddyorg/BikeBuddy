import { describe, expect, it } from 'vitest';
import { newCollection } from '../src/lib/collections.js';
import {
  figureRuns,
  highlightsOf,
  ownCoverPicture,
  panelPhotos,
  picturesByPhoto,
  plansOnScreen,
  toursOnScreen,
  uniquePhotos,
} from '../src/lib/collectionView.js';

const picture = (tourId, imageId, version = 1) => ({
  tourId,
  imageId,
  url: `${tourId}/${imageId}.jpg?${version}`,
  thumbUrl: `${tourId}/${imageId}_thumb.jpg?${version}`,
});
const reference = ({ tourId, imageId }) => ({ tourId, imageId });
const tour = (id, ...imageIds) => ({
  id,
  name: `Tour ${id}`,
  createdAt: '2026-06-03T08:00:00Z',
  images: imageIds.map((imageId) => ({ id: imageId })),
});

describe('picturesByPhoto', () => {
  it('keeps the latest link of a photo', () => {
    const pictures = picturesByPhoto([picture('a', '1'), picture('b', '1'), picture('a', '1', 2)]);

    expect([...pictures.values()]).toEqual([picture('a', '1', 2), picture('b', '1')]);
  });
});

it('has a photo once that is the cover as well', () => {
  const cover = picture('a', '1');

  expect(uniquePhotos([cover, picture('b', '1'), { ...cover }])).toEqual([
    cover,
    picture('b', '1'),
  ]);
});

describe('plansOnScreen', () => {
  const answered = [{ id: 'p', name: 'Once', outline: [[48, 7]] }];

  it('are those of the list, with the outline of the answer', () => {
    const listed = [
      { id: 'p', name: 'Renamed' },
      { id: 'q', name: 'Another' },
    ];
    expect(plansOnScreen({ answered, listed, isListed: true })).toEqual([
      { id: 'p', name: 'Renamed', outline: [[48, 7]] },
      { id: 'q', name: 'Another' },
    ]);
    expect(plansOnScreen({ answered, listed: [], isListed: true })).toEqual([]);
  });

  it('are those of the answer until the list is there', () => {
    expect(plansOnScreen({ answered, listed: [], isListed: false })).toEqual(answered);
  });
});

describe('toursOnScreen', () => {
  const answered = [{ ...tour('a', '1', '2'), elevationGain: 900 }, tour('b')];

  it('takes names and dates from the rider’s list, the rest from the answer', () => {
    const listed = [{ id: 'a', name: 'Renamed', createdAt: '2026-06-04T08:00:00Z', distance: 7 }];

    expect(toursOnScreen({ answered, listed, unlistedIds: [] })).toEqual([
      {
        ...answered[0],
        name: 'Renamed',
        createdAt: '2026-06-04T08:00:00Z',
        distance: 7,
      },
    ]);
  });

  it('keeps a tour the list never had, and adds one that joined since', () => {
    const added = { id: 'c', name: 'New', createdAt: '2026-06-05T08:00:00Z' };

    expect(toursOnScreen({ answered, listed: [added], unlistedIds: ['b', 'c'] })).toEqual([
      { ...added, images: [] },
      answered[1],
    ]);
  });

  it('knows the photos from the detail once that is loaded, from the map only without an answer', () => {
    const onMap = { ...tour('a', '2'), images: [{ id: '2' }] };
    const idsOf = (listed) =>
      toursOnScreen({ answered, listed: [listed], unlistedIds: [] })[0].images.map(({ id }) => id);

    expect(idsOf(onMap)).toEqual(['1', '2']);
    expect(idsOf({ ...onMap, detailLoaded: true })).toEqual(['2']);
    expect(idsOf({ ...onMap, id: 'x' })).toEqual(['2']);
  });
});

describe('highlightsOf', () => {
  const [one, two, three, four] = ['1', '2', '3', '4'].map((imageId) => picture('a', imageId));
  const tours = [tour('a', '1', '2', '3', '4')];
  const answered = { chosen: [one], suggested: [two, three], cover: three };
  const shown = (changes = {}, more = {}) =>
    highlightsOf({
      answered,
      tours,
      pictures: picturesByPhoto([one, two, three, four]),
      collection: {
        ...newCollection({ id: 'c1', name: 'Alps', tourIds: ['a'] }),
        highlights: [reference(one)],
        ...changes,
      },
      ...more,
    });

  it('are the answered ones as long as nothing has changed', () => {
    const best = { ...answered, chosen: [one, four], cover: four };

    expect(shown({ highlights: [one, four].map(reference) }, { answered: best })).toEqual(best);
  });

  it('follow the stars: a new one is no suggestion any more, one taken away is the first', () => {
    expect(shown({ highlights: [reference(two), reference(four)] })).toEqual({
      chosen: [two, four],
      suggested: [one, three],
      cover: two,
    });
  });

  it('have the picture of the rider’s own as the cover before any photo', () => {
    const own = ownCoverPicture('c1', { id: 'own', url: 'own.jpg', thumbUrl: 'own_thumb.jpg' });

    expect(own).toEqual({
      tourId: 'c1',
      imageId: 'own',
      url: 'own.jpg',
      thumbUrl: 'own_thumb.jpg',
    });
    expect(ownCoverPicture('c1', undefined)).toBeUndefined();
    const { cover, chosen, suggested } = shown({ cover: reference(four) }, { ownCover: own });
    expect(cover).toEqual(own);
    expect([...chosen, ...suggested]).toEqual([one, two, three]);
  });

  it('have the rider’s cover, else the API’s, else the first one shown', () => {
    expect(shown({ cover: reference(four) }).cover).toEqual(four);
    expect(shown({ highlights: [] }).cover).toEqual(three);
    // The API answered it before the first star was set.
    expect(shown().cover).toEqual(one);
    const without = { answered: { chosen: [one], suggested: [two] } };
    expect(shown({}, without).cover).toEqual(one);
    expect(shown({ highlights: [], dismissedImages: ['1'] }, without).cover).toEqual(two);
    expect(shown({}, { answered: { chosen: [], suggested: [] }, tours: [] })).toEqual({
      chosen: [],
      suggested: [],
    });
  });

  it('leave out what is not wanted, also as the cover', () => {
    expect(shown({ highlights: [], dismissedImages: ['1', '3'] })).toEqual({
      chosen: [],
      suggested: [two],
      cover: two,
    });
  });

  it('have another cover once the rider’s own is not wanted any more', () => {
    expect(shown({ cover: reference(four), dismissedImages: ['4'] }).cover).toEqual(one);
  });

  it('leave out a photo that was deleted, or whose tour is gone, or without a link', () => {
    expect(shown({}, { tours: [tour('a', '2')] })).toEqual({
      chosen: [],
      suggested: [two],
      cover: two,
    });
    expect(shown({}, { tours: [tour('b', '1', '2', '3')] })).toEqual({ chosen: [], suggested: [] });
    expect(shown({}, { pictures: picturesByPhoto([two]) })).toMatchObject({
      chosen: [],
      suggested: [two],
    });
  });
});

describe('panelPhotos', () => {
  const tours = [tour('b', '1', '2'), tour('a', '1', '2')];
  const [a1, a2] = [picture('a', '1'), picture('a', '2')];
  const [b1, b2] = [picture('b', '1'), picture('b', '2')];
  const shown = (highlights, atLeast) =>
    panelPhotos({ highlights, tours, atLeast }).map(({ tourId, imageId, isChosen }) =>
      [tourId, imageId, isChosen ? '*' : ''].join(''),
    );

  it('are in the order of the rides, filled up with suggestions', () => {
    const highlights = { chosen: [a2], suggested: [b1, a1, b2] };

    expect(shown(highlights, 3)).toEqual(['b1', 'a1', 'a2*']);
    expect(panelPhotos({ highlights, tours, atLeast: 1 })).toEqual([{ ...a2, isChosen: true }]);
  });

  it('stay where they are when one gets a star', () => {
    expect(shown({ chosen: [a2, b1], suggested: [a1, b2] }, 3)).toEqual(['b1*', 'a1', 'a2*']);
  });

  it('show every photo with a star, however many', () => {
    expect(shown({ chosen: [a1, a2, b1], suggested: [b2] }, 2)).toEqual(['b1*', 'a1*', 'a2*']);
  });
});

describe('figureRuns', () => {
  const marked = (text) =>
    figureRuns(text)
      .map((run) => (run.isNumber ? `<${run.text}>` : run.text))
      .join('');

  it.each([
    ['9 tours', '<9> tours'],
    ['62 h 10 min', '<62> h <10> min'],
    ['highest point 2,877 m', 'highest point <2,877> m'],
    ['12.650,5 m bergauf', '<12.650,5> m bergauf'],
    ['12\u202f650 m, 1\u00a0000 m', '<12\u202f650> m, <1\u00a0000> m'],
    ['1’234 m', '<1’234> m'],
    ["1'234 m", "<1'234> m"],
    ['—', '—'],
    ['', ''],
  ])('%s', (text, expected) => {
    expect(marked(text)).toBe(expected);
    expect(figureRuns(text).every((run) => run.text !== '')).toBe(true);
  });
});
