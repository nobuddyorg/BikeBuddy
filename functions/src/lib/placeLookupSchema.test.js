'use strict';

const { placeLookupSchema } = require('./placeLookupSchema');

const MILTENBERG = { lat: 49.7039, lon: 9.2644 };
const SEARCH = { text: 'Miltenberg', language: 'de' };

const isAccepted = (body) => placeLookupSchema.safeParse(body).success;

describe('placeLookupSchema', () => {
  it.each([
    ['a text', SEARCH],
    ['a text near a position', { ...SEARCH, near: MILTENBERG }],
    ['a position', { at: MILTENBERG, language: 'en' }],
    ['the town at a position', { town: true, at: MILTENBERG, language: 'en' }],
    ['petrol stations around a position', { kind: 'fuel', at: MILTENBERG }],
    ['places to sleep around a position', { stays: true, at: MILTENBERG, language: 'en' }],
  ])('takes %s', (_label, body) => {
    expect(placeLookupSchema.parse(body)).toStrictEqual(body);
  });

  it('takes no tag of a request into a query', () => {
    const lookup = { kind: 'fuel', at: MILTENBERG };

    expect(placeLookupSchema.parse({ ...lookup, tag: '"];', language: 'de' })).toStrictEqual(
      lookup,
    );
  });

  it('trims the text before its length counts', () => {
    expect(placeLookupSchema.parse({ ...SEARCH, text: '  Ulm \n' }).text).toBe('Ulm');
    expect(isAccepted({ ...SEARCH, text: ` ${'x'.repeat(200)} ` })).toBe(true);
    expect(isAccepted({ ...SEARCH, text: ' x ' })).toBe(false);
  });

  it('takes 2 to 200 characters', () => {
    expect(
      [1, 2, 200, 201].map((length) => isAccepted({ ...SEARCH, text: 'x'.repeat(length) })),
    ).toEqual([false, true, true, false]);
  });

  it('keeps nothing else, such as the name of a stop', () => {
    const named = { ...MILTENBERG, name: 'Home of Ada' };

    expect(placeLookupSchema.parse({ at: named, language: 'de', userId: 'u1' })).toStrictEqual({
      at: MILTENBERG,
      language: 'de',
    });
    expect(placeLookupSchema.parse({ ...SEARCH, near: named }).near).toStrictEqual(MILTENBERG);
  });

  it.each([
    ['neither text nor position', { language: 'de' }],
    ['a text that is no string', { ...SEARCH, text: 42 }],
    ['no language', { text: 'Miltenberg' }],
    ['a position without a language', { at: MILTENBERG }],
    ['a language the app does not speak', { ...SEARCH, language: 'xx' }],
    ['a map centre off the globe', { ...SEARCH, near: { lat: 91, lon: 0 } }],
    ['a position off the globe', { at: { lat: 0, lon: 181 }, language: 'de' }],
    ['places to sleep nowhere in particular', { stays: true, language: 'de' }],
    ['a kind of place it does not know', { kind: 'bank', at: MILTENBERG, language: 'de' }],
    ['petrol stations nowhere in particular', { kind: 'fuel', language: 'de' }],
    ['no body', undefined],
    ['a JSON null', null],
  ])('refuses %s', (_label, body) => {
    expect(isAccepted(body)).toBe(false);
  });
});
