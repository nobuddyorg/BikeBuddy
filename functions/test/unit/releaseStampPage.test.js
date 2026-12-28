'use strict';

// The stamp against the real page, as deploy.yml publishes it.

const { readFileSync } = require('node:fs');
const { resolve } = require('node:path');
const { stampRelease } = require('../../scripts/lib/releaseStamp');

const readSource = (name) =>
  readFileSync(resolve(__dirname, '../../../frontend/src', name), 'utf8');

describe('the published frontend/src/index.html', () => {
  it('names its release where sw.js looks for it', () => {
    const { page, manifest } = stampRelease({ page: readSource('index.html'), files: {} });

    const [, pattern] = /const RELEASE_META = \/(.+)\/;/.exec(readSource('sw.js'));
    expect(new RegExp(pattern).exec(page)[1]).toBe(manifest.release);
  });
});
