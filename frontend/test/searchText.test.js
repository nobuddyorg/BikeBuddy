import { describe, expect, it } from 'vitest';
import {
  fold,
  foldedWords,
  holds,
  indicesOf,
  joined,
  scatteredIndices,
  startsWith,
} from '../src/lib/searchText.js';

const isFound = (word, text) => holds(fold(text), fold(word));
const marked = (word, text) =>
  indicesOf(text, fold(word))
    .map((index) => text[index])
    .join('');

describe('fold', () => {
  it('leaves case and accents out, and turns punctuation into spaces', () => {
    expect(fold("L'Alpe d’Huez_2026-05")).toEqual({
      long: 'l alpe d huez 2026 05',
      short: 'l alpe d huez 2026 05',
    });
    expect(fold('ÉÀÇÑÅ\tŁódź Đurđevac').short).toBe('eacna lodz durdevac');
  });

  it('keeps symbols and other scripts', () => {
    expect(fold('A+B 🏍 強').long).toBe('a+b 🏍 強');
    expect(fold('강릉').long).toBe('강릉'.normalize('NFD'));
  });

  it('writes a letter that is one of its own as two and as one', () => {
    expect(fold('ÄÖÜ äöü æœø ß')).toEqual({
      long: 'aeoeue aeoeue aeoeoe ss',
      short: 'aou aou aoo s',
    });
  });
});

describe('holds and startsWith', () => {
  it.each([
    ['rhon', 'Rhön'],
    ['rhoen', 'Rhön'],
    ['Rhön', 'Rhoen'],
    ['Rhön', 'Rhon'],
    ['RHÖN', 'Lange Rhönrunde'],
    ['königsbourg', 'Haut-Kœnigsbourg'],
    ['konigsbourg', 'Haut-Kœnigsbourg'],
    ['strasse', 'Hochstraße'],
    ['tromso', 'Tromsø'],
    ['Neuerberg', 'Neuerberg'],
    ['erberg', 'Neuerberg'],
  ])('finds "%s" in "%s"', (word, text) => {
    expect(isFound(word, text)).toBe(true);
  });

  it('finds nothing else', () => {
    expect(isFound('rhoen', 'Rhon')).toBe(false);
    expect(isFound('rhönx', 'Rhön')).toBe(false);
  });

  it('knows a start from the middle, in both spellings', () => {
    expect(startsWith(fold('März'), fold('maer'))).toBe(true);
    expect(startsWith(fold('März'), fold('mar'))).toBe(true);
    expect(startsWith(fold('März'), fold('rz'))).toBe(false);
  });
});

describe('foldedWords and joined', () => {
  it('are the words, however they are parted, and one run of them', () => {
    const words = foldedWords('  Köln/Bonn – St. Goar ');
    expect(words.map(({ long }) => long)).toEqual(['koeln', 'bonn', 'st', 'goar']);
    expect(joined(words)).toEqual({ long: 'koeln bonn st goar', short: 'koln bonn st goar' });
  });

  it('are none for punctuation or an accent alone', () => {
    expect(foldedWords(' -_. ')).toEqual([]);
    expect(foldedWords('\u0301')).toEqual([]);
  });
});

describe('indicesOf', () => {
  it('marks the original letters, whichever way the word is written', () => {
    for (const word of ['rhon', 'rhoen', 'Rhön']) expect(marked(word, 'Die Rhön 2')).toBe('Rhön');
    expect(marked('strass', 'Hochstraße')).toBe('straß');
    expect(marked('see', 'Föhr und Starnberger See')).toBe('See');
    expect(marked('hr', 'Föhr und See')).toBe('hr');
  });

  it('marks a letter of which only half was typed', () => {
    expect(marked('ko', 'Köln')).toBe('Kö');
    expect(marked('es', 'Größe')).toBe('öß');
  });

  it('is empty for a miss and for no word', () => {
    expect(indicesOf('Rhön', fold('harz'))).toEqual([]);
    expect(indicesOf('Rhön', fold(''))).toEqual([]);
  });
});

describe('scatteredIndices', () => {
  it('finds the letters in their order, with others between them', () => {
    expect(scatteredIndices('River to Brewery', fold('rivbrew'))).toEqual([0, 1, 2, 9, 10, 11, 12]);
    expect(scatteredIndices('Größe', fold('goe'))).toEqual([0, 2, 4]);
  });

  it('is empty as soon as one is missing', () => {
    expect(scatteredIndices('River to Brewery', fold('rivbrewz'))).toEqual([]);
    expect(scatteredIndices('River', fold('vir'))).toEqual([]);
  });
});
