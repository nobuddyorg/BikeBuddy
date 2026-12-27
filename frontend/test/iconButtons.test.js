import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const html = readFileSync(fileURLToPath(new URL('../src/index.html', import.meta.url)), 'utf8');

const buttons = [...html.matchAll(/<button\b([^>]*)>([\s\S]*?)<\/button>/g)].map(
  ([, attributes, content]) => ({ attributes, content }),
);
// Words are there already, or come by a key or by script into an element of their own.
const isIconOnly = ({ content }) =>
  content.replace(/<svg[\s\S]*?<\/svg>/g, '').trim() === '' && content.includes('<svg');

// It says what would be undone.
const NAMED_BY_SCRIPT = ['btn-undo-trip'];

describe('index.html', () => {
  it('names each button without words, for the ear and under the mouse', () => {
    const iconOnly = buttons.filter(isIconOnly);
    expect(iconOnly.length).toBeGreaterThan(50);
    const unnamed = iconOnly.filter(
      ({ attributes }) => !/aria-label="/.test(attributes) || !/title="/.test(attributes),
    );
    expect(unnamed.map(({ attributes }) => /id="([^"]+)"/.exec(attributes)?.[1])).toEqual(
      NAMED_BY_SCRIPT,
    );
  });
});
