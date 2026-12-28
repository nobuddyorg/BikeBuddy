'use strict';

// Usage: node functions/scripts/stamp-release.js <page.html>; the files beside the page are the release.
// Runs in the Pages deploy job, which installs no packages: Node's own modules only.

const { readFileSync, readdirSync, writeFileSync } = require('node:fs');
const { basename, dirname, join, relative, sep } = require('node:path');
const { stampRelease } = require('./lib/releaseStamp');

const MANIFEST = 'release.json';
const [page] = process.argv.slice(2);
const root = dirname(page);

const paths = readdirSync(root, { recursive: true, withFileTypes: true })
  .filter((entry) => entry.isFile())
  .map((entry) => relative(root, join(entry.parentPath, entry.name)).split(sep).join('/'))
  .filter((path) => ![basename(page), MANIFEST].includes(path));
const stamped = stampRelease({
  page: readFileSync(page, 'utf8'),
  files: Object.fromEntries(paths.map((path) => [path, readFileSync(join(root, path))])),
});
writeFileSync(page, stamped.page);
writeFileSync(join(root, MANIFEST), JSON.stringify(stamped.manifest));
console.log(`==> Stamped ${page} as release ${stamped.manifest.release}, ${paths.length} files`);
