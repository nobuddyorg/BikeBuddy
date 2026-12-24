'use strict';

const { Session } = require('node:inspector');
const { setImmediate: nextTurn } = require('node:timers/promises');
const { MAX_JSON_BYTES, readJsonBody } = require('./jsonBody');
const { MAX_ROUTE_POINTS } = require('./plannedRouteResponse');
const { MAX_ROUTE_STOPS, NAME_MAX_LENGTH } = require('./validation');
const { planSchema } = require('./plan');
const { PLAN_BODY } = require('../../test/fixtures/plans');

const requestOf = (text) => ({ body: new Response(text).body });
const requestInChunks = (...chunks) => ({
  body: ReadableStream.from(chunks.map((chunk) => Buffer.from(chunk))),
});

describe('readJsonBody', () => {
  it.each([[{ name: 'Alps' }], [null], [0], ['']])('returns the parsed body %j', async (body) => {
    expect(await readJsonBody(requestOf(JSON.stringify(body)))).toEqual(body);
  });

  it('joins the chunks a body arrives in, also within a character', async () => {
    const bytes = Buffer.from('{"name":"Zürich"}');
    const withinTheUmlaut = bytes.indexOf('ü') + 1;
    const request = requestInChunks(
      bytes.subarray(0, withinTheUmlaut),
      bytes.subarray(withinTheUmlaut),
    );

    expect(await readJsonBody(request)).toEqual({ name: 'Zürich' });
  });

  it.each([
    ['that is not JSON', requestOf('{"name": ')],
    ['that is empty', requestOf('')],
    ['that is missing', { body: null }],
  ])('returns undefined for a body %s', async (_title, request) => {
    expect(await readJsonBody(request)).toBeUndefined();
  });

  it('reads a body of exactly the most bytes, and none longer', async () => {
    const longest = 'x'.repeat(MAX_JSON_BYTES - 2);

    expect(await readJsonBody(requestOf(JSON.stringify(longest)))).toBe(longest);
    expect(await readJsonBody(requestOf(JSON.stringify(`${longest}x`)))).toBeUndefined();
  });

  // What was kept of it would be a plan, so only the length can be what is refused.
  it('refuses a longer body that begins as JSON, and reads it to its end', async () => {
    let sent = 0;
    const half = Buffer.alloc(MAX_JSON_BYTES / 2, ' ');
    async function* longBody() {
      yield Buffer.from('{}');
      for (; sent < 6; sent++) yield half;
    }

    expect(await readJsonBody({ body: ReadableStream.from(longBody()) })).toBeUndefined();
    expect(sent).toBe(6);
  });

  it('lets go of what it read of a longer body instead of gathering it', async ({
    onTestFinished,
  }) => {
    const inspector = new Session();
    inspector.connect();
    onTestFinished(() => inspector.disconnect());
    const chunkBytes = 1024 * 1024;
    const heldAtEachChunk = [];
    async function* longBody() {
      for (let chunk = 0; chunk < 16; chunk++) {
        inspector.post('HeapProfiler.collectGarbage');
        await nextTurn(); // when the memory is really released
        heldAtEachChunk.push(process.memoryUsage().arrayBuffers);
        yield Buffer.alloc(chunkBytes, ' ');
      }
    }

    expect(await readJsonBody({ body: ReadableStream.from(longBody()) })).toBeUndefined();
    const gathered = Math.max(...heldAtEachChunk) - heldAtEachChunk[0];
    expect(gathered).toBeLessThan(8 * chunkBytes);
  });

  it('has room for the longest plan twice over', async () => {
    const coordinates = { lat: -12.345678901234567, lon: -123.45678901234567 };
    const plan = {
      ...PLAN_BODY,
      name: 'ü'.repeat(NAME_MAX_LENGTH),
      stops: Array(MAX_ROUTE_STOPS).fill({ ...coordinates, name: 'ü'.repeat(NAME_MAX_LENGTH) }),
      route: {
        ...PLAN_BODY.route,
        points: Array(MAX_ROUTE_POINTS).fill([coordinates.lat, coordinates.lon]),
      },
    };
    const text = JSON.stringify(plan);

    expect(planSchema.safeParse(plan).success).toBe(true);
    expect(Buffer.byteLength(text)).toBeLessThan(MAX_JSON_BYTES / 2);
    expect(await readJsonBody(requestOf(text))).toEqual(plan);
  });

  it('rethrows a failure to read the body', async () => {
    const failing = new ReadableStream({
      pull: (controller) => controller.error(new TypeError('connection lost')),
    });

    await expect(readJsonBody({ body: failing })).rejects.toThrow('connection lost');
  });
});
