import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const swSource = readFileSync(fileURLToPath(new URL('../src/sw.js', import.meta.url)), 'utf8');

// Runs sw.js against a fake worker scope: its listeners, a Map for each cache, a stubbed network.
export const SCOPE = 'https://nobuddy.org/BikeBuddy/';
const SHELL = /const CACHE_PREFIX = '([^']+)'[\s\S]*CACHE_PREFIX\}(v\d+)/.exec(swSource);
export const CACHE_NAME = `${SHELL[1]}${SHELL[2]}`;
export const SLOW_MS = 2000;
export const REFRESH_MS = 5000;

export function loadWorker(network, { cacheNames = [] } = {}) {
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
      delete: async (request) => files.delete(keyOf(request)),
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
    registration: { installing: null },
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
    registration: self.registration,
    cacheNames: () => [...stored.keys()],
    keep: (path, body, headers) => shell.put(path, new Response(body, { headers })),
    forget: (path) => shell.delete(path),
    kept: async (path) => (await shell.match(path))?.text(),
    shared: () => open('bikebuddy-shared-file').match('shared-file'),
  };
}

// Resolves once what the listener handed to waitUntil() has settled.
export async function dispatchLifecycle(listener) {
  let done;
  listener({
    waitUntil: (promise) => {
      done = promise;
    },
  });
  await done;
}

/** `answer` as the browser gets it, `rest` once every waitUntil() has settled. */
export function startFetch({ listeners }, request, { load = 'one' } = {}) {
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

export const textOf = async (worker, request, options) =>
  (await startFetch(worker, request, options).answer).text();

export const offline = async () => {
  throw new TypeError('Failed to fetch');
};
export const hanging = () => new Promise(() => {});
export const pathOf = ({ url }) => url.slice(SCOPE.length);
/** A checkout, or a deploy from before the list of its files. */
export const notStamped = (answer) => async (request, init) =>
  pathOf(request) === 'release.json' ? new Response('', { status: 404 }) : answer(request, init);
export const asset = (path, init) => new Request(new URL(path, SCOPE), init);
export const page = (path = '') => ({ method: 'GET', mode: 'navigate', url: `${SCOPE}${path}` });
