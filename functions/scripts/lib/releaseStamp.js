'use strict';

// What a deploy consists of, so that a browser that has the one before loads only what differs
// (frontend/src/sw.js). GitHub Pages' own tags differ between its servers for the same file.
const { createHash } = require('node:crypto');

const RELEASE_META = '<meta name="release" content="" />';
// Tells files apart, protects nothing: half a kilobyte less for every ten files.
const HASH_LENGTH = 16;

/** @param {string | Buffer} content */
const hashOf = (content) =>
  createHash('sha256').update(content).digest('hex').slice(0, HASH_LENGTH);

/**
 * @param {{ page: string, files: Record<string, Buffer> }} site the page that is to name the release, and
 *   every other file by its path
 * @returns {{ page: string, manifest: { release: string, files: Record<string, string> } }}
 */
function stampRelease({ page, files }) {
  if (page.split(RELEASE_META).length !== 2) {
    throw new Error(`The page must contain ${RELEASE_META} once: it is where the release goes`);
  }
  const hashes = Object.fromEntries(
    Object.keys(files)
      .sort()
      .map((path) => [path, hashOf(files[path])]),
  );
  const release = hashOf(JSON.stringify([hashOf(page), hashes]));
  return {
    page: page.replace(RELEASE_META, RELEASE_META.replace('""', `"${release}"`)),
    manifest: { release, files: hashes },
  };
}

module.exports = { stampRelease };
