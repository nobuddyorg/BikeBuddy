import { describe, it, expect } from 'vitest';
import fc from 'fast-check';

import { foldText } from '../src/lib/foldText.js';
import { isSafeLink } from '../src/lib/safeLink.js';
import { trimMarks, trimMarksAtEnd } from '../src/lib/trimMarks.js';

describe('foldText', () => {
  it('drops accents and capitals', () => {
    expect(foldText('ÜBERNACHTUNG à Zoé, Ñandú')).toBe('ubernachtung a zoe, nandu');
  });

  it('keeps every place in the text where it was', () => {
    fc.assert(
      fc.property(fc.string({ unit: 'binary' }), (text) => {
        expect(foldText(text)).toHaveLength(text.length);
      }),
    );
  });
});

describe('trimMarks', () => {
  it('takes the marks off both ends, and never from within', () => {
    expect(trimMarks('„»Val d’Isère, “x”»', '„“”» ')).toBe('Val d’Isère, “x');
    expect(trimMarksAtEnd('..a.b..', '.')).toBe('..a.b');
  });

  it('leaves nothing of nothing but marks', () => {
    expect(trimMarks('...', '.')).toBe('');
    expect(trimMarksAtEnd('...', '.')).toBe('');
    expect(trimMarks('', '.')).toBe('');
  });
});

describe('isSafeLink', () => {
  it('takes an https link', () => {
    expect(isSafeLink('https://hotel.example/booking?id=1')).toBe(true);
    expect(isSafeLink(`https://hotel.example/${'a'.repeat(478)}`)).toBe(true);
  });

  it.each([
    ['another protocol', 'http://hotel.example'],
    ['a script', 'javascript:alert(1)//https://hotel.example'],
    ['no slashes', 'https:hotel.example'],
    ['a user name', 'https://bank.example@hotel.example'],
    ['a password', 'https://:secret@hotel.example'],
    ['no host', 'https://?'],
    ['a line break', 'https://hotel.example/\nBEGIN'],
    ['a line break before it', '\nhttps://hotel.example/'],
    ['501 characters', `https://hotel.example/${'a'.repeat(479)}`],
    ['nothing', ''],
  ])('refuses %s', (_, link) => {
    expect(isSafeLink(link)).toBe(false);
  });
});
