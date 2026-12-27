// Serves frontend/src the way GitHub Pages serves it: under /BikeBuddy/, gzip,
// max-age=600. `node lighthouse/serve-pages.mjs <port> <signed-out|signed-in> [h2]`.
// With h2 over HTTP/2, as the live site is: a page of many small modules waits
// far longer on HTTP/1.1, which asks for six files at a time. Browsers speak it
// only over TLS, so the certificate is made here, for this run alone.
// config.js is generated in memory per state (the repo file is never touched):
// signed-out is production-shaped (MSAL configured, nobody signed in);
// signed-in is devMode against the local Functions host, proxied at /api like
// the SWA CLI does, so the app talks same-origin.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { createServer, request } from 'node:http';
import { createSecureServer } from 'node:http2';
import { tmpdir } from 'node:os';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';

const ROOT = fileURLToPath(new URL('../../frontend/src/', import.meta.url));
const BASE = '/BikeBuddy/';
const port = Number(process.argv[2] ?? 4173);
const state = process.argv[3] ?? 'signed-out';
const isHttp2 = process.argv[4] === 'h2';
const api = new URL(process.env.LIGHTHOUSE_API_URL ?? 'http://127.0.0.1:7071');

const CONFIGS = {
  'signed-out': {
    apiBaseUrl: '',
    entraSubdomain: 'example',
    entraClientId: '00000000-0000-0000-0000-000000000000',
    entraTenantId: '00000000-0000-0000-0000-000000000000',
    entraApiScope: 'api://00000000-0000-0000-0000-000000000000/access_as_user',
    devMode: false,
  },
  'signed-in': {
    apiBaseUrl: '',
    entraSubdomain: '',
    entraClientId: '',
    entraApiScope: '',
    devMode: true,
  },
};
if (!CONFIGS[state]) throw new Error(`unknown state "${state}" (signed-out | signed-in)`);
const CONFIG_JS = `'use strict';\nwindow.BIKEBUDDY_CONFIG = ${JSON.stringify(CONFIGS[state])};\n`;

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
};
const COMPRESSIBLE = /^(text\/|application\/(json|manifest\+json)|image\/svg)/;

function send(req, res, status, type, body) {
  const headers = { 'content-type': type, 'cache-control': 'max-age=600' };
  if (COMPRESSIBLE.test(type) && /\bgzip\b/.test(req.headers['accept-encoding'] ?? '')) {
    body = gzipSync(body);
    headers['content-encoding'] = 'gzip';
  }
  res.writeHead(status, headers);
  res.end(body);
}

// HTTP/2 has no word for these, and names of its own that begin with a colon.
const HOP_BY_HOP = ['connection', 'keep-alive', 'transfer-encoding'];
const forwardable = (headers) =>
  Object.fromEntries(
    Object.entries(headers).filter(([name]) => !name.startsWith(':') && !HOP_BY_HOP.includes(name)),
  );

function proxyApi(req, res) {
  const upstream = request(
    {
      host: api.hostname,
      port: api.port,
      method: req.method,
      path: req.url,
      headers: forwardable(req.headers),
    },
    (up) => {
      res.writeHead(up.statusCode ?? 502, forwardable(up.headers));
      up.pipe(res);
    },
  );
  upstream.on('error', () => {
    res.writeHead(502);
    res.end();
  });
  req.pipe(upstream);
}

async function answer(req, res) {
  const path = decodeURIComponent((req.url ?? '/').split('?')[0]);
  if (path.startsWith('/api/')) return proxyApi(req, res);
  // Only the site root redirects; anything else outside the base path (e.g.
  // /robots.txt, which belongs to the nobuddy.org site) is not ours to serve.
  if (path === '/') {
    res.writeHead(302, { location: BASE });
    return res.end();
  }
  if (!path.startsWith(BASE)) {
    res.writeHead(404, { 'content-type': 'text/plain' });
    return res.end('Not found');
  }
  const rel = normalize(path.slice(BASE.length) || 'index.html').replace(/^(\.\.[/\\])+/, '');
  if (rel === 'config.js') return send(req, res, 200, TYPES['.js'], Buffer.from(CONFIG_JS));
  try {
    const body = await readFile(join(ROOT, rel));
    send(req, res, 200, TYPES[extname(rel)] ?? 'application/octet-stream', body);
  } catch {
    send(req, res, 404, TYPES['.html'], await readFile(join(ROOT, '404.html')));
  }
}

function ownCertificate() {
  const dir = mkdtempSync(join(tmpdir(), 'lighthouse-'));
  const [keyFile, certFile] = [join(dir, 'key.pem'), join(dir, 'cert.pem')];
  try {
    const kind = ['-newkey', 'ec', '-pkeyopt', 'ec_paramgen_curve:prime256v1', '-nodes'];
    const names = ['-subj', '/CN=127.0.0.1', '-addext', 'subjectAltName=IP:127.0.0.1'];
    const files = ['-keyout', keyFile, '-out', certFile];
    execFileSync('openssl', ['req', '-x509', '-days', '1', ...kind, ...names, ...files], {
      stdio: 'pipe',
    });
    return { key: readFileSync(keyFile), cert: readFileSync(certFile) };
  } finally {
    rmSync(dir, { recursive: true });
  }
}

const server = isHttp2 ? createSecureServer(ownCertificate(), answer) : createServer(answer);
server.listen(port, '127.0.0.1', () => {
  const origin = `${isHttp2 ? 'https' : 'http'}://127.0.0.1:${port}`;
  // lhci's startServerReadyPattern waits for this line.
  console.log(`Accepting connections at ${origin}${BASE} (${state})`);
});
