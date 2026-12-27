import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';

const english = JSON.parse(
  readFileSync(new URL('../src/locales/en.json', import.meta.url), 'utf8'),
);

describe('the user guide', () => {
  const KEYS_AND_SIGNS = /^(\+|−|⋯|!|Back|Esc|Escape|Enter|Shift|Shift\+Tab|(Ctrl|Cmd)\+[APZ])$/;
  // Bold because a paragraph begins with it, or as a word of the text.
  const NO_LABELS = [
    'share',
    'Tap a day',
    'optional',
    'transfer',
    'in parts of the region',
    'Tap the day',
    'On the day itself',
    'Grey',
    'How far does the tank last?',
    'range ends',
    'Tick a stop',
    'slide show',
    '+ Add',
    'Open it',
    'Pick a tour',
    'Rename, describe or delete',
    'Was that a trip?',
    'Tap the hotel',
  ];

  it('calls each button by its name', () => {
    const guide = readFileSync(new URL('../../docs/how-to/user-guide.md', import.meta.url), 'utf8');
    const labels = Object.values(english);
    const isLabel = (name) =>
      labels.some((label) => {
        const parts = label.split(/\{\w+\}/);
        const isFilledIn = parts.length > 1 && parts.every((part) => name.includes(part));
        return label.startsWith(name) || isFilledIn;
      });
    // With a colon behind it, bold is the heading of a list entry.
    const named = [...guide.replace(/\s+/g, ' ').matchAll(/\*\*(.+?)\*\*:?/g)]
      .filter(([marked]) => !/:(\*\*)?$/.test(marked))
      .map((match) => match[1])
      .filter((name) => !KEYS_AND_SIGNS.test(name) && !NO_LABELS.includes(name));
    expect(named.length).toBeGreaterThan(200);
    expect(named.filter((name) => !isLabel(name))).toEqual([]);
  });
});
