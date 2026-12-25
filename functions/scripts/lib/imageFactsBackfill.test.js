'use strict';

const {
  planImageFactsBackfill,
  applyImageFactsBackfill,
  runImageFactsBackfill,
} = require('./imageFactsBackfill');
const { imageFacts } = require('../../src/lib/imageFacts');
const { detailedJpeg } = require('../../test/fixtures/jpegs');
const { fakeCosmosContainer, fakeBlobContainer } = require('../../test/scriptFakes');

const ENVIRONMENT = {
  COSMOS_CONNECTION_STRING: 'AccountEndpoint=http://localhost:8081/;AccountKey=a2V5;',
  COSMOS_DATABASE: 'bikebuddy',
  BLOB_CONNECTION_STRING: 'UseDevelopmentStorage=true',
};

const tour = (id, extra = {}) => ({
  id,
  userId: 'user-1',
  schemaVersion: 3,
  _etag: `"etag-${id}"`,
  images: [],
  ...extra,
});

let picture;
let facts;
beforeAll(async () => {
  picture = await detailedJpeg({ width: 60, height: 40 });
  facts = await imageFacts(picture);
});

// Plays PENDING_TOURS_QUERY: version 3, with the fields it selects.
function stores(tours, images = {}) {
  const toursStore = fakeCosmosContainer({
    documents: tours,
    answerQuery: (all) =>
      all
        .filter((stored) => stored.schemaVersion === 3)
        .map(({ id, userId, images: entries, _etag }) => ({ id, userId, images: entries, _etag })),
    partitionKeyOf: (document) => document.userId,
  });
  const imagesStore = fakeBlobContainer(new Map(Object.entries(images)));
  const containers = {
    toursContainer: toursStore.container,
    imagesContainer: imagesStore.container,
  };
  return { toursStore, imagesStore, containers };
}

function recordingLog() {
  const lines = [];
  return { lines, info: (line) => lines.push(line), error: (line) => lines.push(`ERROR ${line}`) };
}

describe('applyImageFactsBackfill', () => {
  it('adds what each stored full size shows to its entry, then marks the tour 4', async () => {
    const entry = { id: 'i1', blobName: 'stale/name.jpg', bytes: 42, lat: 48, lon: 11 };
    const { toursStore, containers } = stores([tour('t1', { images: [entry] })], {
      'user-1/t1/i1.jpg': picture,
    });

    const tally = await applyImageFactsBackfill({ ...containers, log: recordingLog() });

    expect(facts).toMatchObject({ width: 60, height: 40 });
    expect(tally).toEqual({ changed: 1, failed: 0 });
    expect(toursStore.writes).toEqual([
      {
        patch: 't1',
        partitionKey: 'user-1',
        operations: [
          { op: 'set', path: '/images', value: [{ ...entry, ...facts }] },
          { op: 'set', path: '/schemaVersion', value: 4 },
        ],
        options: { accessCondition: { type: 'IfMatch', condition: '"etag-t1"' } },
      },
    ]);
  });

  it('keeps a photo that brought its facts and its time, without reading its blob', async () => {
    const uploaded = {
      id: 'i1',
      takenAt: '2027-06-04T14:20:11',
      ...facts,
      look: 'ff00ff00ff00ff00',
    };
    const { toursStore, containers } = stores([tour('t1', { images: [uploaded] })], {
      'user-1/t1/i1.jpg': picture,
    });

    await applyImageFactsBackfill({ ...containers, log: recordingLog() });

    expect(toursStore.writes[0].operations[0].value).toEqual([uploaded]);
  });

  it('leaves the facts of a photo without a blob unknown and logs how many it has', async () => {
    const { toursStore, containers } = stores(
      [tour('t1', { images: [{ id: 'i1' }, { id: 'i2' }] })],
      { 'user-1/t1/i1.jpg': picture },
    );
    const log = recordingLog();

    await applyImageFactsBackfill({ ...containers, log });

    expect(toursStore.writes[0].operations[0].value).toStrictEqual([
      { id: 'i1', ...facts },
      { id: 'i2' },
    ]);
    expect(log.lines).toEqual([
      'Done: record the facts of tour t1 (1 of 2 photo(s))',
      'Done: 1 tour(s) changed, 0 failed.',
    ]);
  });

  it('counts a blob it cannot read as failed, changing nothing, and carries on', async () => {
    const { toursStore, containers } = stores(
      [tour('t1', { images: [{ id: 'i1' }] }), tour('t2')],
      { 'user-1/t1/i1.jpg': Buffer.from('not an image') },
    );
    const log = recordingLog();

    const tally = await applyImageFactsBackfill({ ...containers, log });

    expect(tally).toEqual({ changed: 1, failed: 1 });
    expect(toursStore.writes.map((write) => write.patch)).toEqual(['t2']);
    expect(log.lines[0]).toMatch(/^ERROR Tour t1: .*unsupported image format/);
  });

  it('counts a download that fails for another reason than a missing blob as failed', async () => {
    const { toursStore, containers } = stores([tour('t1', { images: [{ id: 'i1' }] })]);
    containers.imagesContainer = {
      getBlockBlobClient: () => ({
        downloadToBuffer: async () => {
          throw Object.assign(new Error('storage down'), { statusCode: 503 });
        },
      }),
    };
    const log = recordingLog();

    const tally = await applyImageFactsBackfill({ ...containers, log });

    expect(tally).toEqual({ changed: 0, failed: 1 });
    expect(toursStore.writes).toEqual([]);
    expect(log.lines).toContain('ERROR Tour t1: storage down');
  });

  it('leaves tours of any other version alone, and a second run changes nothing', async () => {
    const { toursStore, containers } = stores([
      tour('t2', { schemaVersion: 2 }),
      tour('t3'),
      tour('t4', { schemaVersion: 4 }),
    ]);

    const first = await applyImageFactsBackfill({ ...containers, log: recordingLog() });
    const second = await applyImageFactsBackfill({ ...containers, log: recordingLog() });

    expect(first).toEqual({ changed: 1, failed: 0 });
    expect(second).toEqual({ changed: 0, failed: 0 });
    expect(toursStore.writes.map((write) => write.patch)).toEqual(['t3']);
    expect(toursStore.queries[0].query).toBe(
      'SELECT c.id, c.userId, c.images, c._etag FROM c WHERE c.schemaVersion = 3',
    );
  });
});

describe('planImageFactsBackfill', () => {
  it('reports what an apply would do and what would fail, and writes nothing', async () => {
    const { toursStore, imagesStore, containers } = stores(
      [tour('t1', { images: [{ id: 'i1' }] }), tour('t2', { images: [{ id: 'i2' }] })],
      { 'user-1/t1/i1.jpg': picture, 'user-1/t2/i2.jpg': Buffer.from('broken') },
    );
    const log = recordingLog();

    const tally = await planImageFactsBackfill({ ...containers, log });

    expect(tally).toEqual({ changed: 1, failed: 1 });
    expect([...toursStore.writes, ...imagesStore.writes]).toEqual([]);
    expect(log.lines).toEqual([
      'Would record the facts of tour t1 (1 of 1 photo(s))',
      expect.stringMatching(/^ERROR Tour t2: /),
      'Dry run, nothing changed: 1 tour(s) would change, 1 failed.',
    ]);
  });
});

describe('runImageFactsBackfill', () => {
  it('is a dry run by default and writes only with --apply', async () => {
    const dry = stores([tour('t1')]);
    const applied = stores([tour('t1')]);
    const run = (argv, { containers }) =>
      runImageFactsBackfill({
        argv,
        environment: ENVIRONMENT,
        openContainers: async () => containers,
        log: recordingLog(),
      });

    await expect(run([], dry)).resolves.toBe(0);
    await expect(run(['--apply'], applied)).resolves.toBe(0);

    expect(dry.toursStore.writes).toEqual([]);
    expect(applied.toursStore.writes).toHaveLength(1);
  });
});
