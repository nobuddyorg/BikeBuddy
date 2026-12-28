'use strict';

const { createHash } = require('node:crypto');
const { stampRelease } = require('./releaseStamp');

const PAGE = '<head><meta name="release" content="" /></head>';
const site = (changes = {}) => ({
  page: PAGE,
  files: { 'ui/map.js': Buffer.from('map'), 'app.js': Buffer.from('app') },
  ...changes,
});
const releaseOf = (changes) => stampRelease(site(changes)).manifest.release;

describe('stampRelease', () => {
  test('lists every file by the start of its SHA-256, in the order of the paths', () => {
    const { manifest } = stampRelease(site());
    const sha = (text) => createHash('sha256').update(text).digest('hex').slice(0, 16);
    expect(Object.entries(manifest.files)).toEqual([
      ['app.js', sha('app')],
      ['ui/map.js', sha('map')],
    ]);
  });

  test('names the release in the page, as in the list', () => {
    const { page, manifest } = stampRelease(site());
    expect(manifest.release).toMatch(/^[0-9a-f]{16}$/);
    expect(page).toBe(`<head><meta name="release" content="${manifest.release}" /></head>`);
  });

  test('is the same release for the same files, however they are listed', () => {
    const { files } = site();
    const reversed = Object.fromEntries(Object.entries(files).reverse());
    expect(releaseOf({ files: reversed })).toBe(releaseOf());
  });

  test.each([
    ['a file', { files: { ...site().files, 'app.js': Buffer.from('App') } }],
    [
      'the name of a file',
      { files: { 'ui/map.js': Buffer.from('map'), 'a.js': Buffer.from('app') } },
    ],
    ['the page', { page: `${PAGE}<body>` }],
  ])('is another one with a change to %s', (_label, changes) => {
    expect(releaseOf(changes)).not.toBe(releaseOf());
  });

  test.each([
    ['none', '<head></head>'],
    ['one that is filled in', '<head><meta name="release" content="abc" /></head>'],
    ['two', PAGE + PAGE],
  ])('refuses a page with %s', (_label, page) => {
    expect(() => stampRelease(site({ page }))).toThrow(
      'The page must contain <meta name="release" content="" /> once: it is where the release goes',
    );
  });
});
