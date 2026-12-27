import { afterEach, beforeEach, describe, it, expect, vi } from 'vitest';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve, join } from 'node:path';

// sw.js is a classic worker script, not a module, so the list is read from its source.
const here = dirname(fileURLToPath(import.meta.url));
const srcDir = resolve(here, '../src');

const swSource = readFileSync(resolve(srcDir, 'sw.js'), 'utf8');
const match = swSource.match(/const PRECACHE_URLS = (\[[\s\S]*?\]);/);
if (!match) throw new Error('sw.js: PRECACHE_URLS not found');
const PRECACHE_URLS = new Function(`return ${match[1]}`)();

function listFiles(dir, exts) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) return listFiles(full, exts);
    return exts.some((ext) => entry.name.endsWith(ext)) ? [full] : [];
  });
}

const relativePath = (full) =>
  full
    .slice(srcDir.length + 1)
    .split('\\')
    .join('/');

describe('service worker precache list', () => {
  it('includes every lib/ and ui/ module', () => {
    const jsFiles = [
      ...listFiles(join(srcDir, 'lib'), ['.js']),
      ...listFiles(join(srcDir, 'ui'), ['.js']),
    ].map(relativePath);
    for (const file of jsFiles) expect(PRECACHE_URLS).toContain(file);
  });

  it('includes every stylesheet and the icon sprite', () => {
    const assets = [...listFiles(join(srcDir, 'css'), ['.css']).map(relativePath), 'icons.svg'];
    expect(assets.length).toBeGreaterThan(1);
    for (const file of assets) expect(PRECACHE_URLS).toContain(file);
  });

  it('precaches the stylesheets in the order index.html links them', () => {
    const html = readFileSync(resolve(srcDir, 'index.html'), 'utf8');
    const linked = [...html.matchAll(/<link rel="stylesheet" href="(css\/[\w-]+\.css)"/g)].map(
      (match) => match[1],
    );
    expect(linked).toEqual(PRECACHE_URLS.filter((url) => url.startsWith('css/')));
  });

  it('includes every locale file', () => {
    const localeFiles = listFiles(join(srcDir, 'locales'), ['.json']).map(relativePath);
    for (const file of localeFiles) expect(PRECACHE_URLS).toContain(file);
  });

  // config.js is generated per deployment and gitignored.
  it('lists no file that is missing on disk', () => {
    for (const url of PRECACHE_URLS) {
      if (url === './' || url === 'config.js') continue;
      expect(existsSync(join(srcDir, url)), `${url} is listed but missing on disk`).toBe(true);
    }
  });
});

// Runs sw.js against a fake worker scope: its listeners, a Map for each cache, a stubbed network.
const SCOPE = 'https://nobuddy.org/BikeBuddy/';
const SHELL = /const CACHE_PREFIX = '([^']+)'[\s\S]*CACHE_PREFIX\}(v\d+)/.exec(swSource);
const CACHE_NAME = `${SHELL[1]}${SHELL[2]}`;
const SLOW_MS = 2000;
const REFRESH_MS = 5000;

function loadWorker(network, { cacheNames = [] } = {}) {
  const listeners = {};
  const stored = new Map(cacheNames.map((name) => [name, new Map()]));
  const keyOf = (request) =>
    new URL(typeof request === 'string' ? request : request.url, SCOPE).href;
  const open = (name) => {
    if (!stored.has(name)) stored.set(name, new Map());
    const files = stored.get(name);
    return {
      put: async (request, response) => files.set(keyOf(request), { response }),
      match: async (request) => files.get(keyOf(request))?.response?.clone(),
    };
  };
  const caches = {
    open: async (name) => open(name),
    keys: async () => [...stored.keys()],
    delete: async (name) => stored.delete(name),
  };
  class ScopedRequest extends Request {
    constructor(url, init) {
      super(new URL(url, SCOPE), init);
    }
  }
  const self = {
    location: new URL('sw.js', SCOPE),
    addEventListener: (type, listener) => {
      listeners[type] = listener;
    },
    skipWaiting: async () => {},
    clients: { claim: async () => {} },
  };
  new Function('self', 'caches', 'fetch', 'Request', swSource)(
    self,
    caches,
    network,
    ScopedRequest,
  );
  const shell = open(CACHE_NAME);
  return {
    listeners,
    cacheNames: () => [...stored.keys()],
    keep: (path, body, headers) => shell.put(path, new Response(body, { headers })),
    kept: async (path) => (await shell.match(path))?.text(),
    shared: () => open('bikebuddy-shared-file').match('shared-file'),
  };
}

// Resolves once what the listener handed to waitUntil() has settled.
async function dispatchLifecycle(listener) {
  let done;
  listener({
    waitUntil: (promise) => {
      done = promise;
    },
  });
  await done;
}

/** `answer` as the browser gets it, `rest` once every waitUntil() has settled. */
function startFetch({ listeners }, request, { load = 'one' } = {}) {
  let answer;
  const extensions = [];
  const isPage = request.mode === 'navigate';
  listeners.fetch({
    request,
    clientId: isPage ? '' : load,
    resultingClientId: isPage ? load : '',
    respondWith: (promise) => {
      answer = promise;
    },
    waitUntil: (promise) => extensions.push(promise),
  });
  return { answer, rest: async () => (await answer, await Promise.all(extensions)) };
}

const textOf = async (worker, request, options) =>
  (await startFetch(worker, request, options).answer).text();

const offline = async () => {
  throw new TypeError('Failed to fetch');
};
const hanging = () => new Promise(() => {});
const asset = (path, init) => new Request(new URL(path, SCOPE), init);
const page = (path = '') => ({ method: 'GET', mode: 'navigate', url: `${SCOPE}${path}` });

describe('service worker fetch strategy (#544)', () => {
  it('serves the network while it answers', async () => {
    const worker = loadWorker(async () => new Response('fresh'));
    await worker.keep('ui/sidebar.js', 'cached');
    await worker.keep('index.html', 'shell');

    expect(await textOf(worker, page())).toBe('fresh');
    expect(await textOf(worker, asset('ui/sidebar.js'))).toBe('fresh');
  });

  it('fails like the network when offline and nothing is cached', async () => {
    await expect(startFetch(loadWorker(offline), asset('app.js')).answer).rejects.toThrow(
      'Failed to fetch',
    );
  });

  it('passes an error response through', async () => {
    const worker = loadWorker(async () => new Response('missing', { status: 404 }));
    await worker.keep('ui/gone.js', 'cached');
    expect((await startFetch(worker, asset('ui/gone.js')).answer).status).toBe(404);
  });

  it.each([
    ['a map tile from another origin', 'https://tile.openstreetmap.org/1/0/0.png', 'GET'],
    ['an API call', 'https://nobuddy.org/api/tours', 'GET'],
    ['a write', `${SCOPE}app.js`, 'POST'],
  ])('leaves %s to the browser', (_label, url, method) => {
    const worker = loadWorker(async () => new Response('network'));
    expect(startFetch(worker, new Request(url, { method })).answer).toBeUndefined();
  });

  it('precaches every file past the HTTP cache, which may still hold the last deploy', async () => {
    const network = vi.fn(async () => new Response('fresh'));
    const worker = loadWorker(network);
    await dispatchLifecycle(worker.listeners.install);

    const requests = network.mock.calls.map(([request]) => request);
    expect(requests.map(({ url }) => url)).toEqual(
      PRECACHE_URLS.map((path) => new URL(path, SCOPE).href),
    );
    for (const request of requests) expect(request.cache).toBe('reload');
    for (const url of PRECACHE_URLS) expect(await worker.kept(url)).toBe('fresh');
  });

  // GitHub Pages lets the browser keep each file for ten minutes, each from its own moment on.
  it.each([
    ['a module', asset('ui/routes.js')],
    ['the page', page()],
  ])('asks the server for %s, whatever the HTTP cache still holds', async (_label, request) => {
    const network = vi.fn(async () => new Response('fresh'));

    await startFetch(loadWorker(network), request).rest();

    expect(network).toHaveBeenCalledExactlyOnceWith(request, { cache: 'no-cache' });
  });
});

describe('how long the page may use a file without asking (GitHub Pages says ten minutes)', () => {
  const HEADERS = {
    'Cache-Control': 'max-age=600',
    'Content-Type': 'text/javascript',
    ETag: 'new',
  };
  const requests = [
    ['the page', page()],
    ['a module', asset('app.js')],
  ];

  it.each(requests)('is not at all for %s from the network', async (_label, request) => {
    const worker = loadWorker(async () => new Response('fresh', { headers: HEADERS }));
    const answer = await startFetch(worker, request).answer;
    expect(Object.fromEntries(answer.headers)).toEqual({
      'cache-control': 'no-cache',
      'content-type': 'text/javascript',
      etag: 'new',
    });
    expect([answer.status, await answer.text()]).toEqual([200, 'fresh']);
  });

  it.each(requests)('is not at all for %s from this device', async (_label, request) => {
    const worker = loadWorker(offline);
    for (const path of ['index.html', 'app.js']) await worker.keep(path, 'cached', HEADERS);
    const answer = await startFetch(worker, request).answer;
    expect(answer.headers.get('Cache-Control')).toBe('no-cache');
    expect(await answer.text()).toBe('cached');
  });

  it.each([
    ['an error', new Response('missing', { status: 404 })],
    ['no content', new Response(null, { status: 204 })],
    ['a part of a file', new Response('part', { status: 206 })],
    ['a redirect for the browser to follow', { type: 'opaqueredirect', status: 0 }],
    [
      'a file from another address',
      Object.defineProperty(new Response(), 'redirected', { value: true }),
    ],
  ])('is left alone for %s', async (_label, response) => {
    const worker = loadWorker(async () => response);
    expect(await startFetch(worker, asset('ui/map.js')).answer).toBe(response);
  });
});

describe('a page load on a bad network', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  async function shellOn(network) {
    const worker = loadWorker(network);
    for (const path of ['index.html', 'app.js', 'ui/map.js']) await worker.keep(path, 'cached');
    return worker;
  }

  it('comes from this device where the network fails', async () => {
    const worker = await shellOn(offline);
    expect(await textOf(worker, page('?tour=1'))).toBe('cached');
    expect(await textOf(worker, asset('app.js'))).toBe('cached');
  });

  it('waits two seconds for the first file without an answer, and for no other', async () => {
    const network = vi.fn(hanging);
    const worker = await shellOn(network);
    let shown;
    startFetch(worker, page()).answer.then((response) => {
      shown = response;
    });
    await vi.advanceTimersByTimeAsync(SLOW_MS - 1);
    expect(shown).toBeUndefined();
    await vi.advanceTimersByTimeAsync(1);
    expect(await shown.text()).toBe('cached');

    expect(await textOf(worker, asset('app.js'))).toBe('cached');
    expect(await textOf(worker, asset('ui/map.js'))).toBe('cached');
    expect(network).toHaveBeenCalledTimes(1);
  });

  it('stays with this device even if the network is back, unlike the next load', async () => {
    let network = offline;
    const worker = await shellOn((...request) => network(...request));
    expect(await textOf(worker, page())).toBe('cached');
    network = async () => new Response('fresh');
    expect(await textOf(worker, asset('app.js'))).toBe('cached');
    expect(await textOf(worker, page(), { load: 'two' })).toBe('fresh');
    expect(await textOf(worker, asset('app.js'), { load: 'two' })).toBe('fresh');
  });

  it('waits for what this device does not have, however long', async () => {
    const worker = await shellOn(
      () => new Promise((resolve) => setTimeout(() => resolve(new Response('late')), 30_000)),
    );
    const answers = [asset('ui/new.js'), page('privacy.html')].map((request) =>
      textOf(worker, request),
    );
    await vi.advanceTimersByTimeAsync(30_000);
    expect(await Promise.all(answers)).toEqual(['late', 'late']);
  });
});

describe('a new deploy', () => {
  const deployed = (tag) => async () => new Response(tag, { headers: { ETag: tag } });
  let network;

  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  async function workerWithDeploy(tag) {
    const worker = loadWorker((...request) => network(...request));
    for (const url of PRECACHE_URLS) await worker.keep(url, tag, { ETag: tag });
    return worker;
  }

  async function openPage(worker, options) {
    const { rest } = startFetch(worker, page(), options);
    const isDone = rest();
    await vi.advanceTimersByTimeAsync(REFRESH_MS);
    await isDone;
  }

  const everyFile = async (worker) =>
    new Set(await Promise.all(PRECACHE_URLS.map((url) => worker.kept(url))));

  it('replaces the whole copy after a load, not only the files that were asked for', async () => {
    const worker = await workerWithDeploy('old');
    network = deployed('new');
    await openPage(worker);
    expect(await everyFile(worker)).toEqual(new Set(['new']));
  });

  it('asks for nothing while the deploy is the same', async () => {
    const worker = await workerWithDeploy('old');
    network = vi.fn(deployed('old'));
    await openPage(worker);
    expect(network).toHaveBeenCalledTimes(1);
  });

  it('leaves the copy as it was if one file is missing or the network goes', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const worker = await workerWithDeploy('old');
    for (const answerFor of [() => new Response('', { status: 503 }), offline]) {
      network = async (request) => (request === 'app.js' ? answerFor() : deployed('new')());
      await openPage(worker);
      expect(await everyFile(worker)).toEqual(new Set(['old']));
    }
    network = deployed('new');
    await openPage(worker);
    expect(await everyFile(worker)).toEqual(new Set(['new']));
  });

  /** Its head arrives, the rest does not. */
  const brokenOff = () =>
    new Response(new ReadableStream({ start: (body) => body.error(new TypeError('network')) }), {
      headers: { ETag: 'new' },
    });

  it('leaves the copy as it was if a file breaks off', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const worker = await workerWithDeploy('old');
    network = async (request) => (request === 'app.js' ? brokenOff() : deployed('new')());
    await openPage(worker);
    expect(await everyFile(worker)).toEqual(new Set(['old']));
  });

  it.each([
    ['is missing', () => new Response('', { status: 503 })],
    ['fails', offline],
    ['breaks off', brokenOff],
  ])('leaves it as it was if a file for its new worker %s', async (_label, answerFor) => {
    const worker = await workerWithDeploy('old');
    network = async ({ url }) => (url.endsWith('/app.js') ? answerFor() : deployed('new')());
    await expect(dispatchLifecycle(worker.listeners.install)).rejects.toThrow();
    expect(await everyFile(worker)).toEqual(new Set(['old']));
  });

  it('does without config.js, which a checkout may lack', async () => {
    const worker = await workerWithDeploy('old');
    network = async (request) =>
      request === 'config.js' ? new Response('', { status: 404 }) : deployed('new')();
    await openPage(worker);
    expect(await worker.kept('config.js')).toBe('old');
    expect(await worker.kept('app.js')).toBe('new');
  });

  it('is left for the next load if this one has met a file without an answer', async () => {
    const worker = await workerWithDeploy('old');
    network = deployed('new');
    const { rest } = startFetch(worker, page());
    await vi.advanceTimersByTimeAsync(0);
    network = offline;
    expect(await textOf(worker, asset('app.js'))).toBe('old');
    network = deployed('new');
    await vi.advanceTimersByTimeAsync(REFRESH_MS);
    await rest();
    expect(await everyFile(worker)).toEqual(new Set(['old']));
  });
});

describe('a GPX file shared from another app', () => {
  const SHARE = `${SCOPE}?shared-file`;
  const gpx = (name = 'Vosges ü.gpx', size = 5) => new File(['x'.repeat(size)], name);
  const formWith = (...entries) => {
    const form = new FormData();
    for (const [field, value] of entries) form.append(field, value);
    return form;
  };
  /** The browser marks it as a navigation, which no page can. */
  const share = (body, { url = SHARE, mode = 'navigate' } = {}) => {
    const request = new Request(url, { method: 'POST', body });
    return { method: 'POST', mode, url, formData: () => request.formData() };
  };

  it('waits for the page, with its name', async () => {
    const worker = loadWorker(offline);
    const answer = await startFetch(worker, share(formWith(['gpx', gpx()]))).answer;
    expect([answer.status, answer.headers.get('Location')]).toEqual([303, `${SCOPE}#shared-file`]);
    const kept = await worker.shared();
    expect(await kept.text()).toBe('xxxxx');
    expect(decodeURIComponent(kept.headers.get('X-File-Name'))).toBe('Vosges ü.gpx');
  });

  it.each([
    ['no file', () => formWith(['gpx', 'only text'])],
    ['another field', () => formWith(['photo', gpx()])],
    ['two files', () => formWith(['gpx', gpx()], ['gpx', gpx()])],
    ['more than 10 MB', () => formWith(['gpx', gpx('a.gpx', 10 * 1024 * 1024 + 1)])],
    ['no form at all', () => 'text'],
  ])('is forgotten with %s', async (_label, body) => {
    const worker = loadWorker(offline);
    const answer = await startFetch(worker, share(body())).answer;
    expect([answer.status, answer.headers.get('Location')]).toEqual([303, SCOPE]);
    expect(await worker.shared()).toBeUndefined();
  });

  it.each([
    ['another address', { url: `${SCOPE}?shared-file=1` }],
    ['a script instead of a navigation', { mode: 'cors' }],
  ])('is not taken from %s', (_label, options) => {
    const worker = loadWorker(offline);
    expect(startFetch(worker, share(formWith(['gpx', gpx()]), options)).answer).toBeUndefined();
  });

  it('has its form in the manifest', () => {
    const manifest = JSON.parse(readFileSync(resolve(srcDir, 'manifest.webmanifest'), 'utf8'));
    const { action, method, enctype, params } = manifest.share_target;
    expect(new URL(action, SCOPE).href).toBe(SHARE);
    expect([method, enctype, params.files.map(({ name }) => name)]).toEqual([
      'POST',
      'multipart/form-data',
      ['gpx'],
    ]);
  });
});

describe('service worker activation', () => {
  it('drops its own old caches, not those of another app or a file that waits', async () => {
    const others = ['another-app-v1', 'shell-v2', 'bikebuddy-shared-file'];
    const network = async () => new Response('fresh');
    const worker = loadWorker(network, { cacheNames: ['bikebuddy-shell-v1', ...others] });
    await dispatchLifecycle(worker.listeners.install);
    await dispatchLifecycle(worker.listeners.activate);
    expect(worker.cacheNames()).toEqual([...others, CACHE_NAME]);
  });
});
