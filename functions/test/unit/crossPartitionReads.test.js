'use strict';

// CLAUDE.md allows no query across partitions in a request path; the limits for riders are the one
// exception (design-decisions.md, "Limits for riders"), and it must stay the only one.

const { readdirSync, readFileSync } = require('node:fs');
const { join, relative, resolve } = require('node:path');

const SOURCE_DIRECTORY = resolve(__dirname, '..', '..', 'src');
const SOURCES = readdirSync(SOURCE_DIRECTORY, { recursive: true, withFileTypes: true })
  .filter((entry) => entry.isFile() && /(?<!\.test)\.js$/.test(entry.name))
  .map((entry) => join(entry.parentPath, entry.name));

const filesWith = (pattern) =>
  SOURCES.filter((file) => pattern.test(readFileSync(file, 'utf8')))
    .map((file) => relative(SOURCE_DIRECTORY, file))
    .sort();

test('only the limits for riders list everybody', () => {
  expect(filesWith(/\blistUsers\b/)).toEqual(['lib/db.js', 'lib/serviceLimits.js']);
});

test('only lib/db.js queries a container itself', () => {
  expect(filesWith(/\.items\s*\.query\(/)).toEqual(['lib/db.js']);
});
