'use strict';

const { uploadTour } = require('./index');
const { createRateLimiter } = require('../lib/rateLimit');
const { fakeTracksContainer, cosmosError } = require('../../test/fakes/cosmosContainer');
const {
  MEBIBYTE,
  limitsItem,
  riderStores,
  fullHouse,
  RIDERS_FULL,
} = require('../../test/fakes/riderStores');
const { fakeGpxContainer } = require('../../test/fakes/blobContainer');
const { withFailureResponse } = require('../lib/failureResponse');
const {
  signedInAs,
  signedOut,
  fixedClock,
  NOW,
  idsInOrder,
} = require('../../test/fakes/collaborators');

const TOUR_ID = '11111111-1111-4111-8111-111111111111';
const GPX_BLOB = `u1/${TOUR_ID}.gpx`;

const GPX = `<?xml version="1.0"?>
<gpx version="1.1" xmlns="http://www.topografix.com/GPX/1/1">
  <metadata><name>Test Tour</name><time>2024-06-01T10:00:00Z</time></metadata>
  <trk><trkseg>
    <trkpt lat="48.1351" lon="11.5820"/>
    <trkpt lat="48.1361" lon="11.5830"/>
  </trkseg></trk>
</gpx>`;
const BARE_GPX =
  '<gpx version="1.1" xmlns="http://www.topografix.com/GPX/1/1">' +
  '<trk><trkseg><trkpt lat="48.1" lon="11.5"/></trkseg></trk></gpx>';

const fileOf =
  (content, fields = {}) =>
  async () => ({
    filename: 'tour.gpx',
    mimeType: 'application/gpx+xml',
    buffer: Buffer.isBuffer(content) ? content : Buffer.from(content, 'utf8'),
    fields,
  });
const clientError = (message) => Object.assign(new Error(message), { status: 400 });

const ALLOW_ALL = { take: () => ({ allowed: true }) };

function setUp({
  authenticate = signedInAs('u1'),
  parseFile = fileOf(GPX),
  parseTrack,
  queued = [],
  users,
  documents = [],
  rateLimiter = ALLOW_ALL,
  byteLimiter = ALLOW_ALL,
  smallByteLimiter = ALLOW_ALL,
} = {}) {
  const { tours, collaborators } = riderStores({ users, tours: documents, queued });
  const tracks = fakeTracksContainer();
  const gpx = fakeGpxContainer();
  const run = (query = {}) =>
    uploadTour(
      { query: new URLSearchParams(query) },
      {
        ...collaborators,
        authenticate,
        tracksContainer: () => tracks,
        gpxContainer: async () => gpx,
        parseFile,
        ...(parseTrack && { parseTrack }),
        rateLimiter,
        byteLimiters: { full: byteLimiter, small: smallByteLimiter },
        newId: idsInOrder(TOUR_ID),
        now: fixedClock,
      },
    );
  const storedTour = () => tours.stored(TOUR_ID, 'u1');
  const storedTrack = () => tracks.stored(TOUR_ID, 'u1');
  return { tours, tracks, gpx, run, storedTour, storedTrack };
}

describe('POST /api/v1/tours (and /api/tours/upload)', () => {
  it('stores the GPX, the track and the tour, and returns 201 with the new tour id', async () => {
    const { gpx, run, storedTour, storedTrack } = setUp();

    const response = await run();

    expect(response.status).toBe(201);
    expect(response.headers).toEqual({ Location: `/api/v1/tours/${TOUR_ID}` });
    expect(response.jsonBody).toStrictEqual({
      id: TOUR_ID,
      tourId: TOUR_ID,
      name: 'Test Tour',
      distance: expect.any(Number),
      createdAt: '2024-06-01T10:00:00.000Z',
    });
    expect(gpx.blob(GPX_BLOB)).toEqual({
      data: Buffer.from(GPX, 'utf8'),
      contentType: 'application/gpx+xml',
    });
    expect(storedTour()).toMatchObject({
      id: TOUR_ID,
      userId: 'u1',
      schemaVersion: 4,
      name: 'Test Tour',
      description: '',
      images: [],
      gpxFileUrl: `https://fake.blob/gpx-files/${GPX_BLOB}`,
      gpxBytes: Buffer.byteLength(GPX),
      pointCount: 2,
    });
    // The points live in the track item only, so no tour query ever loads them (#615).
    expect(storedTour()).not.toHaveProperty('heatmapData');
    expect(storedTrack()).toMatchObject({
      id: TOUR_ID,
      userId: 'u1',
      schemaVersion: 1,
      heatmapData: [
        [48.1351, 11.582],
        [48.1361, 11.583],
      ],
      segmentStarts: [],
    });
  });

  it('never returns the stored blob URL', async () => {
    const { run } = setUp();

    const response = await run();

    expect(JSON.stringify(response.jsonBody)).not.toContain('fake.blob');
  });

  it('files the tour, its track and its blob under the token user, whatever the request says', async () => {
    const { tours, tracks, gpx, run } = setUp();

    await run({ userId: 'u2', name: 'Mine' });

    expect(tours.all().map((stored) => stored.userId)).toEqual(['u1']);
    expect(tracks.all().map((stored) => stored.userId)).toEqual(['u1']);
    expect(gpx.names()).toEqual([GPX_BLOB]);
  });

  it('takes name and description from the form fields, the name over the GPX name (#579)', async () => {
    const parseFile = vi.fn(fileOf(GPX, { name: 'My Custom Name', description: 'Nice ride' }));
    const { run, storedTour } = setUp({ parseFile });

    await run();

    expect(storedTour()).toMatchObject({ name: 'My Custom Name', description: 'Nice ride' });
    expect(parseFile).toHaveBeenCalledWith(expect.anything(), {
      fieldNames: ['name', 'description'],
    });
  });

  it('takes them from the query string, as pages from before #579 send them', async () => {
    const { run, storedTour } = setUp();

    await run({ name: 'My Custom Name', description: 'Nice ride' });

    expect(storedTour()).toMatchObject({ name: 'My Custom Name', description: 'Nice ride' });
  });

  it('prefers each form field over the same query parameter', async () => {
    const { run, storedTour } = setUp({ parseFile: fileOf(GPX, { description: 'From the form' }) });

    await run({ name: 'From the query', description: 'Also from the query' });

    expect(storedTour()).toMatchObject({ name: 'From the query', description: 'From the form' });
  });

  it('falls back to "Untitled Tour" and the upload time without GPX name or time', async () => {
    const { run, storedTour } = setUp({ parseFile: fileOf(BARE_GPX) });

    const response = await run();

    expect(response.jsonBody.name).toBe('Untitled Tour');
    expect(storedTour().createdAt).toBe(NOW.toISOString());
  });

  it.each([
    ['a numeric name as text (#548)', '<name>20240512</name>', '20240512'],
    ['the text of a name with attributes', '<name lang="de">Isartal</name>', 'Isartal'],
    ['a name with markup as typed (#574)', '<name>&lt;b&gt;Alps&lt;/b&gt;</name>', '<b>Alps</b>'],
    [
      '"Untitled Tour" for a name over 200 characters',
      `<name>${'a'.repeat(201)}</name>`,
      'Untitled Tour',
    ],
    ['"Untitled Tour" for a name that is only whitespace', '<name>  </name>', 'Untitled Tour'],
  ])('stores %s from the GPX', async (_label, nameTag, expected) => {
    const gpx = `<gpx><metadata>${nameTag}</metadata><trk><trkseg><trkpt lat="48" lon="11"/></trkseg></trk></gpx>`;
    const { run, storedTour } = setUp({ parseFile: fileOf(gpx) });

    await run();

    expect(storedTour().name).toBe(expected);
  });

  it('accepts a file behind a UTF-8 byte order mark', async () => {
    const withMark = Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), Buffer.from(GPX, 'utf8')]);
    const { run } = setUp({ parseFile: fileOf(withMark) });

    expect((await run()).status).toBe(201);
  });

  it('stores elevation, duration and speed parsed from the GPX, null when absent', async () => {
    const timed = `<?xml version="1.0"?>
<gpx version="1.1" xmlns="http://www.topografix.com/GPX/1/1">
  <trk><trkseg>
    <trkpt lat="48.1351" lon="11.5820"><ele>500</ele><time>2024-06-01T10:00:00Z</time></trkpt>
    <trkpt lat="48.1361" lon="11.5830"><ele>520</ele><time>2024-06-01T10:10:00Z</time></trkpt>
  </trkseg></trk>
</gpx>`;
    const withStats = setUp({ parseFile: fileOf(timed) });
    const withoutStats = setUp();

    await withStats.run();
    await withoutStats.run();

    expect(withStats.storedTour()).toMatchObject({
      elevationGain: 20,
      elevationLoss: 0,
      minElevation: 500,
      maxElevation: 520,
      durationSeconds: 600,
    });
    expect(withoutStats.storedTour()).toMatchObject({ elevationGain: null, durationSeconds: null });
  });

  it('writes the blob, then the track, then the tour', async () => {
    const { tours, tracks, gpx, run } = setUp();
    let blobsWhenTrackCreated = [];
    let tracksWhenTourCreated = [];
    tracks.beforeNext('create', () => {
      blobsWhenTrackCreated = gpx.names();
    });
    tours.beforeNext('create', () => {
      tracksWhenTourCreated = tracks.all().map((track) => track.id);
    });

    await run();

    expect(blobsWhenTrackCreated).toEqual([GPX_BLOB]);
    expect(tracksWhenTourCreated).toEqual([TOUR_ID]);
  });

  it('rolls the blob back and writes no tour when the track create fails', async () => {
    const { tours, tracks, gpx, run } = setUp();
    tracks.failOn('create', { error: cosmosError(503, 'cosmos down') });

    await expect(run()).rejects.toThrow('cosmos down');

    expect(gpx.names()).toEqual([]);
    expect(tours.all()).toEqual([]);
  });

  it('writes no document when the blob upload fails', async () => {
    const { tours, gpx, run } = setUp();
    gpx.failOn('upload', { error: new Error('storage down') });

    await expect(run()).rejects.toThrow('storage down');

    expect(tours.all()).toEqual([]);
  });

  it('rolls the track and the blob back and rethrows when the tour create fails', async () => {
    const { tours, tracks, gpx, run } = setUp();
    tours.failOn('create', { error: cosmosError(503, 'cosmos down') });

    await expect(run()).rejects.toThrow('cosmos down');

    expect(tracks.all()).toEqual([]);
    expect(gpx.names()).toEqual([]);
  });

  it('surfaces both errors when the create and the rollback fail', async () => {
    const { tours, gpx, run } = setUp();
    tours.failOn('create', { error: cosmosError(503, 'cosmos down') });
    gpx.failOn('delete', { error: new Error('storage down') });

    const error = await run().catch((failure) => failure);

    expect(error).toBeInstanceOf(AggregateError);
    const [createError, rollbackError] = error.errors;
    expect(createError.message).toBe('cosmos down');
    expect(rollbackError.message).toBe(
      `Tour ${TOUR_ID} was not created, and its track or GPX was not rolled back`,
    );
    expect(rollbackError.errors.map((failure) => failure.message)).toEqual(['storage down']);
  });

  it.each([
    ['metadata that fails validation', { query: { name: 'a'.repeat(201) } }, 'errors.tourName'],
    [
      'a form field that fails validation',
      { parseFile: fileOf(GPX, { description: 'd'.repeat(2001) }) },
      'errors.tourDescription',
    ],
    [
      'a file without XML magic bytes',
      { parseFile: fileOf('not xml at all') },
      'errors.gpxInvalid',
    ],
    [
      'XML that is not GPX',
      { parseFile: fileOf('<?xml version="1.0"?><notgpx/>') },
      'errors.gpxInvalid',
    ],
    [
      'a GPX file without a single track or route point',
      { parseFile: fileOf('<?xml version="1.0"?><gpx><trk><trkseg/></trk></gpx>') },
      'errors.gpxNoTrack',
    ],
    [
      'an upload the parser refuses',
      {
        parseFile: async () => {
          throw clientError('errors.noFile');
        },
      },
      'errors.noFile',
    ],
  ])('returns 400 for %s, storing nothing', async (_label, { query, parseFile }, message) => {
    const { tours, gpx, run } = setUp({ parseFile });

    const response = await run(query);

    expect(response.status).toBe(400);
    expect(response.jsonBody.error).toBe(message);
    const writes = tours.calls.filter((call) => call.operation !== 'query');
    expect([...writes, ...gpx.calls]).toEqual([]);
  });

  it('rolls its GPX blob back and answers 503 when Cosmos throttles the create', async () => {
    const { tours, gpx, run } = setUp();
    tours.failOn('create', { error: cosmosError(429, 'Request rate is large') });
    const context = { invocationId: 'invocation-1', error: vi.fn() };

    const response = await withFailureResponse(() => run())({}, context);

    expect(response.status).toBe(503);
    expect(response.jsonBody).toStrictEqual({ error: 'errors.busy', invocationId: 'invocation-1' });
    expect(gpx.names()).toEqual([]);
    expect(tours.all()).toEqual([]);
  });

  it('answers 410 and stores nothing while the account deletion is queued', async () => {
    const { tours, gpx, run } = setUp({
      authenticate: signedInAs('u1', { userOid: 'oid-1' }),
      queued: [{ id: 'oid-1', userId: 'u1' }],
    });

    const response = await run();

    expect(response).toEqual({ status: 410, jsonBody: { error: 'errors.accountDeleted' } });
    expect([...tours.calls, ...gpx.calls]).toEqual([]);
  });

  it('refuses a file without XML magic bytes before parsing it', async () => {
    const parseTrack = vi.fn();
    const { run } = setUp({ parseFile: fileOf('not xml at all'), parseTrack });

    expect((await run()).jsonBody).toEqual({ error: 'errors.gpxInvalid' });
    expect(parseTrack).not.toHaveBeenCalled();
  });

  it('rethrows a GPX parser failure that is not an invalid file', async () => {
    const { tours, run } = setUp({
      parseTrack: () => {
        throw new TypeError('parser bug');
      },
    });

    await expect(run()).rejects.toThrow('parser bug');
    expect(tours.all()).toEqual([]);
  });

  it('rethrows a parser failure that is not the client’s fault', async () => {
    const { run } = setUp({
      parseFile: async () => {
        throw new Error('boom');
      },
    });

    await expect(run()).rejects.toThrow('boom');
  });

  it('returns 401 without parsing or storing anything when the caller is not signed in', async () => {
    const parseFile = vi.fn(fileOf(GPX));
    const { tours, gpx, run } = setUp({ authenticate: signedOut, parseFile });

    const response = await run();

    expect(response.status).toBe(401);
    expect(parseFile).not.toHaveBeenCalled();
    expect([...tours.calls, ...gpx.calls]).toEqual([]);
  });

  it('answers 403 to a new rider while every place is taken, reading and storing nothing', async () => {
    const parseFile = vi.fn(fileOf(GPX));
    const { tours, tracks, gpx, run } = setUp({ users: fullHouse(), parseFile });

    expect(await run()).toEqual(RIDERS_FULL);
    expect(parseFile).not.toHaveBeenCalled();
    expect([...tours.all(), ...tracks.all(), ...gpx.names()]).toEqual([]);
  });

  describe('limits (#549)', () => {
    const GIGABYTE = 1024 ** 3;
    const storedTour = (index, gpxBytes = 0) => ({
      id: `stored-${index}`,
      userId: 'u1',
      gpxBytes,
      images: [],
    });

    it('answers 429 with Retry-After before reading the upload once the rider is over the rate', async () => {
      const parseFile = vi.fn(fileOf(GPX));
      const rateLimiter = { take: vi.fn(() => ({ allowed: false, retryAfterSeconds: 36 })) };
      const { tours, gpx, run } = setUp({ parseFile, rateLimiter });

      const response = await run();

      expect(response).toEqual({
        status: 429,
        headers: { 'Retry-After': '36' },
        jsonBody: { error: 'errors.rateLimited' },
      });
      expect(rateLimiter.take).toHaveBeenCalledWith('u1', { nowMs: NOW.getTime(), cost: 1 });
      expect(parseFile).not.toHaveBeenCalled();
      expect([...tours.calls, ...gpx.calls]).toEqual([]);
    });

    it('refuses the tour past the tour limit before parsing its GPX', async () => {
      const parseTrack = vi.fn();
      const documents = Array.from({ length: 1000 }, (_, index) => storedTour(index));
      const { tours, gpx, run } = setUp({ documents, parseTrack });

      const response = await run();

      expect(response).toEqual({ status: 400, jsonBody: { error: 'errors.tourLimit' } });
      expect(parseTrack).not.toHaveBeenCalled();
      expect(tours.all()).toHaveLength(1000);
      expect(gpx.calls).toEqual([]);
    });

    it('refuses a GPX that would pass the storage limit, counting its size', async () => {
      const room = 5 * GIGABYTE - Buffer.byteLength(GPX);
      const { run: fits } = setUp({ documents: [storedTour(1, room)] });
      const { run: overflows } = setUp({ documents: [storedTour(1, room + 1)] });

      expect((await fits()).status).toBe(201);
      expect(await overflows()).toEqual({
        status: 400,
        jsonBody: { error: 'errors.storageLimit' },
      });
    });

    // A deleted tour leaves the storage limit at once, but is billed until the soft delete ends.
    it('counts the bytes of an upload per rider and refuses it before parsing past the allowance', async () => {
      const byteLimiter = createRateLimiter({
        capacity: Buffer.byteLength(GPX),
        refillIntervalMs: 1000,
      });
      const parseTrack = vi.fn();
      const { run: runFirst } = setUp({ byteLimiter });
      const { tours, gpx, run: runSecond } = setUp({ byteLimiter, parseTrack });

      expect((await runFirst()).status).toBe(201);
      expect(await runSecond()).toEqual({
        status: 429,
        headers: { 'Retry-After': String(Buffer.byteLength(GPX)) },
        jsonBody: { error: 'errors.rateLimited' },
      });
      expect(parseTrack).not.toHaveBeenCalled();
      expect(tours.all()).toEqual([]);
      expect(gpx.calls).toEqual([]);
    });

    it('takes nothing off the allowance for a tour the storage limit refuses', async () => {
      const byteLimiter = { take: vi.fn(() => ({ allowed: true })) };
      const { run } = setUp({ documents: [storedTour(1, 5 * GIGABYTE)], byteLimiter });

      expect((await run()).status).toBe(400);
      expect(byteLimiter.take).not.toHaveBeenCalled();
    });

    it("never counts another rider's tours", async () => {
      const documents = Array.from({ length: 1000 }, (_, index) => ({
        ...storedTour(index),
        userId: 'u2',
      }));
      const { run } = setUp({ documents });

      expect((await run()).status).toBe(201);
    });

    it('holds a rider to the space limit once there is one, and to the small upload allowance', async () => {
      const room = 250 * MEBIBYTE - Buffer.byteLength(GPX);
      const users = [{ id: 'u1' }, limitsItem({ riderIds: ['u1'] })];
      const byteLimiter = { take: vi.fn() };
      const smallByteLimiter = { take: vi.fn(() => ({ allowed: true })) };
      const limiters = { byteLimiter, smallByteLimiter };
      const { run: fits } = setUp({ users, documents: [storedTour(1, room)], ...limiters });
      const { run: overflows } = setUp({ users, documents: [storedTour(1, room + 1)] });

      expect((await fits()).status).toBe(201);
      expect(smallByteLimiter.take).toHaveBeenCalledWith('u1', {
        nowMs: NOW.getTime(),
        cost: Buffer.byteLength(GPX),
      });
      expect(byteLimiter.take).not.toHaveBeenCalled();
      expect((await overflows()).jsonBody).toEqual({ error: 'errors.storageLimit' });
    });

    it('leaves the admin what everybody had before', async () => {
      const users = [{ id: 'u1', role: 'admin' }, limitsItem()];
      const { run } = setUp({ users, documents: [storedTour(1, GIGABYTE)] });

      expect((await run()).status).toBe(201);
    });
  });
});
