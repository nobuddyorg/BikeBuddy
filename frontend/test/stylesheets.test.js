import { describe, it, expect } from 'vitest';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join, resolve } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));
const cssDir = resolve(here, '../src/css');
const stylesheets = readdirSync(cssDir).filter((name) => name.endsWith('.css'));

// A circle is only what is one: a place on a map, the avatar, what turns.
const CIRCLES = [
  ...['.trip-pin-fuel', '.trip-pin-stop', '.trip-pin-through', '.trip-pin-end', '.trip-pin-idea'],
  ...['.trip-pin-closure', '.trip-pin-found', '.replay-rider', '.rain-rider', '.profile-avatar'],
  ...['.spinner', '.image-progress-ring', '.road-sign'],
];

/** Each rule that sets a property, as its selector and the value. */
function settings(source, property) {
  const open = [];
  const found = [];
  const parts = source.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/([^{};]*)([{};])/g);
  for (const [, text, end] of parts) {
    const [name, ...value] = text.split(':');
    if (end === '{') open.push(text.trim());
    else if (name.trim() === property)
      found.push({ selector: open.at(-1), value: value.join(':').trim() });
    if (end === '}') open.pop();
  }
  return found;
}

describe('settings', () => {
  it('finds what a rule sets before, in and after a nested one', () => {
    const source = `
      @media (min-width: 1px) {
        .figures {
          font-size: 11px;
          li { font-size: 12px }
          /* font-size: 13px; */
          font-size: 14px;
        }
      }
      .plain { color: red; font-size: 15px; }`;
    expect(settings(source, 'font-size')).toEqual([
      { selector: '.figures', value: '11px' },
      { selector: 'li', value: '12px' },
      { selector: '.figures', value: '14px' },
      { selector: '.plain', value: '15px' },
    ]);
  });
});

describe('stylesheets', () => {
  // A url() resolves against the stylesheet, not the page, so a moved rule can silently 404.
  it.each(stylesheets)('%s only points at files that exist', (name) => {
    const source = readFileSync(join(cssDir, name), 'utf8');
    for (const [, target] of source.matchAll(/url\(\s*['"]?([^'")]+)['"]?\s*\)/g)) {
      expect(existsSync(resolve(cssDir, target)), `${name}: ${target}`).toBe(true);
    }
  });

  it.each(stylesheets)('%s takes its text sizes from base.css', (name) => {
    const own = settings(readFileSync(join(cssDir, name), 'utf8'), 'font-size');
    expect(own.filter(({ value }) => /\d(px|rem|em)/.test(value))).toEqual([]);
  });

  it.each(stylesheets)('%s takes the height of what is tapped from base.css', (name) => {
    const own = settings(readFileSync(join(cssDir, name), 'utf8'), 'min-height');
    expect(own.filter(({ value }) => ['44px', '52px', '56px'].includes(value))).toEqual([]);
  });

  it.each(stylesheets)('%s rounds nothing but circles', (name) => {
    const rounded = settings(readFileSync(join(cssDir, name), 'utf8'), 'border-radius');
    expect(
      rounded.filter(({ selector, value }) => value !== '0' && !CIRCLES.includes(selector)),
    ).toEqual([]);
  });

  // Such a rule matches nothing at all.
  it.each(stylesheets)('%s names no pseudo-element inside :where() or :is()', (name) => {
    expect(readFileSync(join(cssDir, name), 'utf8')).not.toMatch(/:(where|is)\([^)]*::/);
  });

  it('never @import each other, so the browser fetches them in parallel', () => {
    for (const name of stylesheets) {
      expect(readFileSync(join(cssDir, name), 'utf8')).not.toMatch(/@import/);
    }
  });
});
