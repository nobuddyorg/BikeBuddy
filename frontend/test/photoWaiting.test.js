import { describe, it, expect } from 'vitest';
import {
  MAX_WAITING_PHOTOS,
  nextToSend,
  planWaiting,
  refusalOf,
  rideOfPhoto,
  waitingByDay,
} from '../src/lib/photoWaiting.js';

const jpeg = (name, size = 1000) => ({ name, size, type: 'image/jpeg' });
const FULL = { key: 'waiting.full', params: {} };

describe('planWaiting', () => {
  it('takes every picture while there is room', () => {
    const files = [jpeg('a.jpg'), jpeg('b.jpg')];
    expect(planWaiting({ files, waitingCount: 28 })).toEqual({ files, problems: [] });
  });

  it('takes the first ones that fit, and says that no more can wait', () => {
    const files = [jpeg('a.jpg'), jpeg('b.jpg'), jpeg('c.jpg')];
    expect(planWaiting({ files, waitingCount: 28 })).toEqual({
      files: files.slice(0, 2),
      problems: [FULL],
    });
    expect(planWaiting({ files, waitingCount: MAX_WAITING_PHOTOS }).files).toEqual([]);
  });

  it('takes none where more wait than may', () => {
    const files = [jpeg('a.jpg'), jpeg('b.jpg'), jpeg('c.jpg')];
    expect(planWaiting({ files, waitingCount: 31 })).toEqual({ files: [], problems: [FULL] });
  });

  it('leaves out what is no picture, which takes nobody the room', () => {
    const picture = jpeg('a.jpg');
    const film = { name: 'film.mp4', size: 1000, type: 'video/mp4' };
    expect(planWaiting({ files: [film, picture], waitingCount: 29 })).toEqual({
      files: [picture],
      problems: [{ key: 'errors.imageType', params: {} }],
    });
  });

  it('says each thing once', () => {
    const film = { name: 'film.mp4', size: 1000, type: 'video/mp4' };
    const files = [film, film, jpeg('huge.jpg', 11 * 1024 * 1024), jpeg('a.jpg')];
    expect(planWaiting({ files, waitingCount: 30 }).problems).toEqual([
      { key: 'errors.imageType', params: {} },
      { key: 'errors.imageSize', params: { maxMegabytes: 10 } },
      FULL,
    ]);
  });
});

describe('waitingByDay', () => {
  const numbers = new Map([
    ['saturday', 1],
    ['sunday', 2],
  ]);
  const photo = (id, dayId) => ({ id, dayId });

  it('is empty where none waits', () => {
    expect(waitingByDay({ photos: [], numbers })).toEqual([]);
  });

  it('goes by the days of the trip and leaves out those without photos', () => {
    const photos = [photo('a', 'sunday'), photo('b', 'saturday'), photo('c', 'sunday')];
    expect(waitingByDay({ photos, numbers })).toEqual([
      { dayId: 'saturday', number: 1, photos: [photos[1]] },
      { dayId: 'sunday', number: 2, photos: [photos[0], photos[2]] },
    ]);
    expect(waitingByDay({ photos: [photos[0]], numbers })).toEqual([
      { dayId: 'sunday', number: 2, photos: [photos[0]] },
    ]);
  });

  it('puts those whose day is skipped or gone last, together', () => {
    const photos = [photo('a', 'gone'), photo('b', 'saturday'), photo('c', 'skipped')];
    expect(waitingByDay({ photos, numbers }).at(-1)).toEqual({
      dayId: '',
      number: 0,
      photos: [photos[0], photos[2]],
    });
  });
});

describe('rideOfPhoto', () => {
  const morning = { id: 'morning', createdAt: '2090-06-03T07:00:00.000Z' };
  const evening = { id: 'evening', createdAt: '2090-06-03T16:00:00.000Z' };
  // The rider may have added them in any order.
  const rides = [evening, morning];
  const at = (time) => Date.parse(`2090-06-03T${time}:00.000Z`);

  it.each([
    ['before both', '06:00', morning],
    ['as the first begins', '07:00', morning],
    ['between them', '12:00', morning],
    ['as the second begins', '16:00', evening],
    ['after both', '23:00', evening],
  ])('is the last ride that had begun: %s', (_when, time, ride) => {
    expect(rideOfPhoto({ rides, takenAtMs: at(time) })).toBe(ride);
  });

  it('is the only ride, also where nobody knows when it began', () => {
    const only = { id: 'only', createdAt: '' };
    expect(rideOfPhoto({ rides: [only], takenAtMs: at('12:00') })).toBe(only);
  });
});

describe('nextToSend', () => {
  const photo = (id, lastModified, tourId) => ({
    id,
    picture: { lastModified },
    ...(tourId && { tourId }),
  });

  it('is the one taken first of those given to a ride', () => {
    const photos = [photo('late', 3, 'ride'), photo('waits', 1), photo('early', 2, 'ride')];
    expect(nextToSend(photos).id).toBe('early');
  });

  it('is nothing while none was given to a ride', () => {
    expect(nextToSend([photo('waits', 1)])).toBeUndefined();
  });
});

describe('refusalOf', () => {
  it.each(['errors.tourImageLimit', 'errors.tourNotFound', 'errors.storageLimit'])(
    'is about the ride: %s',
    (message) => expect(refusalOf(message)).toBe('ride'),
  );

  it.each(['errors.imageUnreadable', 'errors.imageType', 'errors.fileSize'])(
    'is about this photo: %s',
    (message) => expect(refusalOf(message)).toBe('photo'),
  );

  // Each may hide an upload that arrived all the same.
  it.each(['errors.uploadNetwork', 'errors.uploadUnreadable', 'errors.rateLimited', 'anything'])(
    'is none yet, so it is sent again: %s',
    (message) => expect(refusalOf(message)).toBe('later'),
  );
});
