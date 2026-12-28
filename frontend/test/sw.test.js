import { afterEach, beforeEach, describe, it, expect, vi } from 'vitest';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { dirname, resolve, join } from 'node:path';
import {
  SCOPE,
  CACHE_NAME,
  SLOW_MS,
  REFRESH_MS,
  loadWorker,
  dispatchLifecycle,
  startFetch,
  textOf,
  offline,
  hanging,
  pathOf,
  notStamped,
  asset,
  page,
} from './serviceWorkerScope.js';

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
    const network = vi.fn(notStamped(async () => new Response('fresh')));
    const worker = loadWorker(network);
    await dispatchLifecycle(worker.listeners.install);

    const requests = network.mock.calls.map(([request]) => request);
    expect(requests.map(({ url }) => url)).toEqual(
      ['release.json', ...PRECACHE_URLS].map((path) => new URL(path, SCOPE).href),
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

  // GitHub Pages refuses an address for some minutes, and answers each file with a page of its own.
  it.each([429, 500, 503])('comes from this device where the server answers %i', async (status) => {
    const network = vi.fn(async () => new Response('Rate limit exceeded', { status }));
    const worker = await shellOn(network);
    expect(await textOf(worker, page())).toBe('cached');
    expect(await textOf(worker, asset('app.js'))).toBe('cached');
    expect(network).toHaveBeenCalledTimes(1);
    expect((await startFetch(worker, asset('ui/new.js')).answer).status).toBe(status);
  });

  it('comes from this device where the page breaks off', async () => {
    const broken = new ReadableStream({ start: (body) => body.error(new TypeError('network')) });
    const worker = await shellOn(async () => new Response(broken));
    expect(await textOf(worker, page())).toBe('cached');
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
  const deployed = (tag) => notStamped(async () => new Response(tag, { headers: { ETag: tag } }));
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
      network = async (request) =>
        pathOf(request) === 'app.js' ? answerFor() : deployed('new')(request);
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
    network = async (request) =>
      pathOf(request) === 'app.js' ? brokenOff() : deployed('new')(request);
    await openPage(worker);
    expect(await everyFile(worker)).toEqual(new Set(['old']));
  });

  it.each([
    ['is missing', () => new Response('', { status: 503 })],
    ['fails', offline],
    ['breaks off', brokenOff],
  ])('leaves it as it was if a file for its new worker %s', async (_label, answerFor) => {
    const worker = await workerWithDeploy('old');
    network = async (request) =>
      pathOf(request) === 'app.js' ? answerFor() : deployed('new')(request);
    await expect(dispatchLifecycle(worker.listeners.install)).rejects.toThrow();
    expect(await everyFile(worker)).toEqual(new Set(['old']));
  });

  it('does without config.js, which a checkout may lack', async () => {
    const worker = await workerWithDeploy('old');
    network = async (request) =>
      pathOf(request) === 'config.js'
        ? new Response('', { status: 404 })
        : deployed('new')(request);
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

describe('a deploy that lists its files', () => {
  const hashOf = (text) => createHash('sha256').update(text).digest('hex').slice(0, 16);
  const FILES = PRECACHE_URLS.filter((url) => !['./', 'index.html'].includes(url));
  const pageOf = (release) => `<meta name="release" content="${release}" />`;

  /** What the server has: `changed` files say the name of the release, the others are as ever. */
  function release(name, changed = []) {
    const files = Object.fromEntries(
      FILES.map((url) => [url, changed.includes(url) ? `${url} of ${name}` : url]),
    );
    const hashes = Object.fromEntries(FILES.map((url) => [url, hashOf(files[url])]));
    return {
      ...files,
      ...{ '': pageOf(name), 'index.html': pageOf(name) },
      'release.json': JSON.stringify({ release: name, files: hashes }),
    };
  }

  let server;
  let network;

  beforeEach(() => {
    vi.useFakeTimers();
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    server = release('one');
    // The servers of GitHub Pages have a tag of their own each for one and the same file.
    let count = 0;
    network = vi.fn(async (request) => {
      count += 1;
      return new Response(server[pathOf(request)], { headers: { ETag: String(count) } });
    });
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  async function installed() {
    const worker = loadWorker((...request) => network(...request));
    await dispatchLifecycle(worker.listeners.install);
    network.mockClear();
    return worker;
  }

  async function openPage(worker, load = 'one') {
    const { answer, rest } = startFetch(worker, page(), { load });
    const isDone = rest();
    await answer;
    await vi.advanceTimersByTimeAsync(REFRESH_MS);
    await isDone;
  }

  const asked = () => network.mock.calls.map(([request]) => pathOf(request) || './');

  it('is asked for its page alone while it is the one on this device', async () => {
    const worker = await installed();
    await openPage(worker);
    expect(await textOf(worker, asset('app.js'))).toBe('app.js');
    expect(await textOf(worker, asset('ui/map.js'))).toBe('ui/map.js');
    expect(asked()).toEqual(['./']);
  });

  it('is asked for what has changed, once there is a new one', async () => {
    const worker = await installed();
    server = release('two', ['app.js', 'ui/map.js']);
    await openPage(worker);
    expect(asked().sort()).toEqual(
      ['./', './', 'app.js', 'index.html', 'release.json', 'ui/map.js'].sort(),
    );
    expect(await worker.kept('app.js')).toBe('app.js of two');
    expect(await worker.kept('ui/sidebar.js')).toBe('ui/sidebar.js');

    network.mockClear();
    await openPage(worker, 'two');
    expect(await textOf(worker, asset('app.js'), { load: 'two' })).toBe('app.js of two');
    expect(asked()).toEqual(['./']);
  });

  it('answers a load that brought it from the network until it is here', async () => {
    const worker = await installed();
    server = release('two', ['app.js']);
    const { rest } = startFetch(worker, page());
    expect(await textOf(worker, asset('app.js'))).toBe('app.js of two');
    await vi.advanceTimersByTimeAsync(REFRESH_MS);
    await rest();
  });

  it('takes from the HTTP cache what is right there, and asks for the rest', async () => {
    const worker = await installed();
    server = release('two', ['app.js', 'ui/map.js']);
    const current = network;
    network = vi.fn(async (request) =>
      request.cache === 'default' && pathOf(request) === 'app.js'
        ? new Response('app.js of the last deploy')
        : current(request),
    );
    await openPage(worker);
    const modes = network.mock.calls
      .filter(([request]) => ['app.js', 'ui/map.js'].includes(pathOf(request)))
      .map(([request]) => `${pathOf(request)} ${request.cache}`);
    expect(modes.sort()).toEqual(['app.js default', 'app.js reload', 'ui/map.js default']);
    expect(await worker.kept('app.js')).toBe('app.js of two');
  });

  it.each([
    ['a file', 'app.js', 'app.js of the last deploy'],
    ['the page', 'index.html', pageOf('one')],
  ])('is not kept while the server still has %s of the one before', async (_label, path, old) => {
    const worker = await installed();
    server = { ...release('two', ['app.js', 'ui/map.js']), [path]: old };
    await openPage(worker);
    expect(await worker.kept('index.html')).toBe(pageOf('one'));
    expect(await worker.kept('ui/map.js')).toBe('ui/map.js');

    server = release('two', ['app.js', 'ui/map.js']);
    await openPage(worker, 'two');
    expect(await worker.kept('index.html')).toBe(pageOf('two'));
    expect(await worker.kept('app.js')).toBe('app.js of two');
  });

  it('is asked for no more once the server refuses', async () => {
    const worker = await installed();
    server = release('two', FILES);
    const current = network;
    network = vi.fn(async (request) =>
      FILES.includes(pathOf(request)) ? new Response('', { status: 429 }) : current(request),
    );
    await openPage(worker);
    expect(network.mock.calls.length).toBeLessThan(30);
    expect(await worker.kept('app.js')).toBe('app.js');
  });

  it('is not kept without its list where the server refuses that', async () => {
    const worker = await installed();
    server = release('two', ['app.js']);
    const current = network;
    network = async (request) =>
      pathOf(request) === 'release.json' ? new Response('', { status: 429 }) : current(request);
    await openPage(worker);
    expect(await worker.kept('index.html')).toBe(pageOf('one'));
  });

  it('is left to its new worker while that is being installed', async () => {
    const worker = await installed();
    server = release('two', ['app.js']);
    worker.registration.installing = {};
    await openPage(worker);
    expect(asked()).toEqual(['./']);
  });

  it('is loaded once by two tabs', async () => {
    const worker = await installed();
    server = release('two', ['app.js']);
    await Promise.all([openPage(worker, 'one'), openPage(worker, 'two')]);
    expect(asked().filter((path) => path === 'app.js')).toHaveLength(1);
  });

  it('takes a file anew that the copy lacks, although its list names it', async () => {
    const worker = await installed();
    await worker.forget('ui/map.js');
    server = release('two');
    await openPage(worker);
    expect(await worker.kept('ui/map.js')).toBe('ui/map.js');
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
    const network = notStamped(async () => new Response('fresh'));
    const worker = loadWorker(network, { cacheNames: ['bikebuddy-shell-v1', ...others] });
    await dispatchLifecycle(worker.listeners.install);
    await dispatchLifecycle(worker.listeners.activate);
    expect(worker.cacheNames()).toEqual([...others, CACHE_NAME]);
  });
});
