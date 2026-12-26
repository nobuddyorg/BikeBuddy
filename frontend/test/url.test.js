import { describe, it, expect } from 'vitest';
import { parseAppUrl, buildAppUrl, isYear } from '../src/lib/url.js';

describe('parseAppUrl', () => {
  it('reads a tour id from the hash', () => {
    expect(parseAppUrl('', '#/tour/abc-123')).toMatchObject({ tourId: 'abc-123' });
  });

  it('decodes an encoded tour id', () => {
    expect(parseAppUrl('', '#/tour/a%20b')).toMatchObject({ tourId: 'a b' });
  });

  it('reads a collection id from the hash, and decodes it', () => {
    expect(parseAppUrl('', '#/collection/a%20b')).toMatchObject({
      collectionId: 'a b',
      tourId: '',
    });
    expect(parseAppUrl('', '#/tour/abc').collectionId).toBe('');
  });

  it('reads the open day of a trip as well, and decodes it', () => {
    expect(parseAppUrl('', '#/collection/trip-1/day/a%20b')).toMatchObject({
      collectionId: 'trip-1',
      dayId: 'a b',
      tourId: '',
    });
    expect(parseAppUrl('', '#/collection/trip-1').dayId).toBe('');
    expect(parseAppUrl('', '#/tour/abc/day/d1')).toMatchObject({ tourId: '', dayId: '' });
  });

  it('opens the trip without a day that cannot be read', () => {
    expect(parseAppUrl('', '#/collection/trip-1/day/%')).toMatchObject({
      collectionId: 'trip-1',
      dayId: '',
    });
    expect(parseAppUrl('', '#/collection/trip-1/day/').collectionId).toBe('');
    const others = ['#/collection/trip-1/day/d1/stops', '#x#/collection/trip-1/day/d1'];
    for (const hash of others) {
      expect(parseAppUrl('', hash)).toMatchObject({ collectionId: '', dayId: '' });
    }
  });

  it.each(['today', 'look-back'])('knows the view "%s" of a trip, and only that', (view) => {
    expect(parseAppUrl('', `#/collection/a%20b/${view}`)).toMatchObject({
      collectionId: 'a b',
      dayId: '',
      view,
    });
    expect(parseAppUrl('', `#/collection/trip-1/day/${view}`)).toMatchObject({
      dayId: view,
      view: '',
    });
    const others = [
      `#/collection/a/${view}/stops`,
      `#/collection//${view}`,
      `#x#/collection/a/${view}`,
    ];
    for (const hash of others) {
      expect(parseAppUrl('', hash)).toMatchObject({ collectionId: '', view: '' });
    }
  });

  it('opens a year like a collection, and nothing else that looks like one', () => {
    expect(parseAppUrl('', '#/year/2026').collectionId).toBe('2026');
    for (const hash of [
      '#/year/',
      '#/year/202',
      '#/year/20261',
      '#/year/2026/map',
      '#x#/year/2026',
    ])
      expect(parseAppUrl('', hash).collectionId).toBe('');
    expect(isYear('2026')).toBe(true);
    for (const id of ['', '20261', 'a2026', '202', '1c9a2026-5f0e-4a43-9d0f-0c6f2f1b7a10'])
      expect(isYear(id)).toBe(false);
  });

  it('opens no collection for a malformed escape or a longer hash', () => {
    expect(parseAppUrl('', '#/collection/%').collectionId).toBe('');
    expect(parseAppUrl('', '#/collection/abc/rides').collectionId).toBe('');
    expect(parseAppUrl('', '#x#/collection/abc').collectionId).toBe('');
  });

  // A truncated or hand-edited link must not stop the app from starting.
  it('returns an empty tourId for a malformed escape instead of throwing', () => {
    expect(parseAppUrl('', '#/tour/%E0%A4%A').tourId).toBe('');
    expect(parseAppUrl('?sort=name-asc', '#/tour/%')).toMatchObject({
      tourId: '',
      sort: 'name-asc',
    });
  });

  it('returns an empty tourId for an unrelated or empty hash', () => {
    expect(parseAppUrl('', '')).toMatchObject({ tourId: '' });
    expect(parseAppUrl('', '#something-else')).toMatchObject({ tourId: '' });
    expect(parseAppUrl('', '#/tour/abc/photos')).toMatchObject({ tourId: '' });
    expect(parseAppUrl('', '#x#/tour/abc')).toMatchObject({ tourId: '' });
  });

  it('reads sort, q and inView from the query string', () => {
    expect(parseAppUrl('?sort=name-asc&q=alps&inView=1', '')).toEqual({
      tourId: '',
      collectionId: '',
      dayId: '',
      view: '',
      sort: 'name-asc',
      search: 'alps',
      inView: true,
      adminPage: false,
      place: 'tours',
    });
  });

  it('treats a missing or non-"1" inView as false', () => {
    expect(parseAppUrl('', '').inView).toBe(false);
    expect(parseAppUrl('?inView=true', '').inView).toBe(false);
  });

  it('combines query params and hash together', () => {
    expect(parseAppUrl('?sort=date-asc', '#/tour/xyz')).toEqual({
      tourId: 'xyz',
      collectionId: '',
      dayId: '',
      view: '',
      sort: 'date-asc',
      search: '',
      inView: false,
      adminPage: false,
      place: 'tours',
    });
  });

  it('reads the place, and opens the tours for an address that names none', () => {
    expect(parseAppUrl('', '#/collections')).toMatchObject({ place: 'collections', tourId: '' });
    expect(parseAppUrl('?q=alps', '#/map')).toMatchObject({ place: 'map', search: 'alps' });
    for (const hash of ['', '#/tours', '#/collections/a', '#x#/map', '#/collection/map']) {
      expect(parseAppUrl('', hash).place).toBe('tours');
    }
  });

  it("knows the admin page's address, and only that", () => {
    expect(parseAppUrl('', '#/admin')).toMatchObject({ adminPage: true, tourId: '' });
    expect(parseAppUrl('', '#/admin/riders').adminPage).toBe(false);
  });
});

describe('buildAppUrl', () => {
  const path = '/index.html';

  it('produces a bare path when everything is default/empty', () => {
    expect(buildAppUrl({ tourId: '', sort: 'date-desc', search: '', inView: false }, path)).toBe(
      path,
    );
  });

  it('omits sort when it is the default', () => {
    const url = buildAppUrl({ tourId: '', sort: 'date-desc', search: 'x', inView: false }, path);
    expect(url).not.toContain('sort=');
  });

  it('includes a non-default sort, q and inView as query params', () => {
    const url = buildAppUrl({ tourId: '', sort: 'name-asc', search: 'alps', inView: true }, path);
    expect(url).toBe(`${path}?sort=name-asc&q=alps&inView=1`);
  });

  it('appends the tour hash after any query string', () => {
    const url = buildAppUrl({ tourId: 'abc', sort: 'date-desc', search: '', inView: false }, path);
    expect(url).toBe(`${path}#/tour/abc`);
  });

  it('encodes a tour id that needs it', () => {
    const url = buildAppUrl({ tourId: 'a b', sort: 'date-desc', search: '', inView: false }, path);
    expect(url).toBe(`${path}#/tour/a%20b`);
  });

  it('names the admin page while it is open, in front of a tour', () => {
    const url = buildAppUrl({ tourId: 'abc', sort: 'date-desc', adminPage: true }, path);
    expect(url).toBe(`${path}#/admin`);
  });

  it('names the open collection, encoded, and the tour opened on top of it instead', () => {
    expect(buildAppUrl({ collectionId: 'a b' }, path)).toBe(`${path}#/collection/a%20b`);
    expect(buildAppUrl({ tourId: 'abc', collectionId: 'a b' }, path)).toBe(`${path}#/tour/abc`);
  });

  it('names the place as long as nothing is open on top of it', () => {
    expect(buildAppUrl({ place: 'collections' }, path)).toBe(`${path}#/collections`);
    expect(buildAppUrl({ place: 'map', search: 'alps' }, path)).toBe(`${path}?q=alps#/map`);
    expect(buildAppUrl({ place: 'tours' }, path)).toBe(path);
    expect(buildAppUrl({ place: 'collections', collectionId: 'abc' }, path)).toBe(
      `${path}#/collection/abc`,
    );
  });

  it('names the open day behind its trip, encoded, and never alone', () => {
    expect(buildAppUrl({ collectionId: 't1', dayId: 'a b' }, path)).toBe(
      `${path}#/collection/t1/day/a%20b`,
    );
    expect(buildAppUrl({ collectionId: '', dayId: 'd1' }, path)).toBe(path);
  });

  it('names a view in the place of the selected day, and never alone', () => {
    const view = 'look-back';
    expect(buildAppUrl({ collectionId: 'a b', dayId: 'd1', view }, path)).toBe(
      `${path}#/collection/a%20b/look-back`,
    );
    expect(buildAppUrl({ tourId: 'abc', collectionId: 't1', view }, path)).toBe(
      `${path}#/tour/abc`,
    );
    expect(buildAppUrl({ collectionId: '', view }, path)).toBe(path);
  });

  it('names a year', () => {
    expect(buildAppUrl({ collectionId: '2026' }, path)).toBe(`${path}#/year/2026`);
  });

  it.each([
    ['a tour', { tourId: 'tour-1' }],
    ['a collection', { collectionId: 'collection-1' }],
    ['a day', { collectionId: 'trip-1', dayId: 'day-1' }],
    ['Today', { collectionId: 'trip-1', view: 'today' }],
    ['a look back', { collectionId: 'trip-1', view: 'look-back' }],
    ['a year', { collectionId: '2026' }],
  ])('round-trips %s through parseAppUrl', (_name, opened) => {
    const original = {
      tourId: '',
      collectionId: '',
      dayId: '',
      view: '',
      place: 'tours',
      ...opened,
      sort: 'length-desc',
      search: 'coast run',
      inView: true,
      adminPage: false,
    };
    const url = buildAppUrl(original, path);
    const [rest, hash] = url.split('#');
    const [, query] = rest.split('?');
    expect(parseAppUrl(query ? `?${query}` : '', hash ? `#${hash}` : '')).toEqual(original);
  });
});
