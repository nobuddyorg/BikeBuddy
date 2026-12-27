import { describe, expect, it } from 'vitest';
import { readdirSync, readFileSync } from 'node:fs';
import { SUPPORTED_LOCALES } from '../src/lib/i18n.js';
import { srcFile, wordsIn } from './tripWords.setup.js';

describe('a refusal', () => {
  /** Every code the rules answer, whether as `{ refused }` or from a check that names it. */
  const codes = () => {
    const files = readdirSync(srcFile('lib')).filter((name) => /^(trip|calendar|gpx)/.test(name));
    const sources = files.map((name) => readFileSync(srcFile(`lib/${name}`), 'utf8')).join('\n');
    return [...new Set([...sources.matchAll(/refused: '(\w+)'/g)].map(([, code]) => code))];
  };
  const CHECKED = [
    'lastDay',
    'tooManyDays',
    'tooManyStays',
    'tooManyIdeas',
    'exactLine',
    'tooManyStops',
    'tooManyAvoided',
    'tooManyTours',
    'noteTooLong',
    'noName',
    'noText',
    'tooManyListItems',
    'tooManyCosts',
    'tooManyPapers',
    'tooMuchText',
    'changedElsewhere',
    'sleptAt',
  ];

  it('has a sentence for each reason of the rules, in every language', () => {
    expect(codes()).toEqual(expect.arrayContaining(['gone', 'noDate', 'noTripFile', 'openEnd']));
    for (const { code: locale } of SUPPORTED_LOCALES) {
      const { refusal } = wordsIn(locale);
      const unknown = refusal('something new');
      for (const code of [...codes(), ...CHECKED]) {
        expect(refusal(code), `${code} in ${locale}`).not.toBe(unknown);
      }
    }
  });
});
