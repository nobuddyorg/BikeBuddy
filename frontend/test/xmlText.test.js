import { describe, it, expect } from 'vitest';
import fc from 'fast-check';

import { readXml } from '../src/lib/xmlText.js';
import { takesLessThan } from './duration.js';

function read(text) {
  const events = [];
  const isRead = readXml(text, {
    open: (name, attributes) => events.push(['open', name, attributes.trim()]),
    close: (name) => events.push(['close', name]),
    text: (value) => value.trim() && events.push(['text', value]),
  });
  return { isRead, events };
}
const textIn = (text) =>
  read(`<a>${text}</a>`)
    .events.filter(([kind]) => kind === 'text')
    .map(([, value]) => value)
    .join('');

describe('readXml', () => {
  it('tells of elements, attributes and texts in their order', () => {
    const { isRead, events } = read(
      '\uFEFF<?xml version="1.0"?>\n<!-- a <b> --><ns3:gpx a="1">one<ele b=\'>\'/>two</ns3:gpx>\n',
    );
    expect(isRead).toBe(true);
    expect(events.filter(([, value]) => value !== '\uFEFF')).toEqual([
      ['open', 'gpx', 'a="1"'],
      ['text', 'one'],
      ['open', 'ele', "b='>'/"],
      ['close', 'ele'],
      ['text', 'two'],
      ['close', 'gpx'],
    ]);
  });

  it('replaces the entities of XML, once, and no others', () => {
    expect(textIn('&amp;&lt;&gt;&quot;&apos;')).toBe('&<>"\'');
    expect(textIn('&#228;&#x1F3CD;&#xe4;')).toBe('\u00E4\u{1F3CD}\u00E4');
    expect(textIn('&amp;lt;')).toBe('&lt;');
    expect(textIn('&nbsp;&xxe;&#x110000;&#1114111;')).toBe('&nbsp;&xxe;&#x110000;\u{10FFFF}');
  });

  it('takes a CDATA section as it is written, and no comment', () => {
    expect(textIn('a<![CDATA[<b>&amp;]]>c<!-- d -->')).toBe('a<b>&amp;c');
  });

  it.each([
    ['a document type', '<!DOCTYPE gpx [<!ENTITY a "aaaa">]><gpx/>'],
    ['an element that is not closed', '<a><b></b>'],
    ['one closed by another', '<a><b></a></b>'],
    ['one closed twice', '<a></a></a>'],
    ['a tag without an end', '<a><b'],
    ['a comment without an end', '<a><!-- </a>'],
    ['an open quote', '<a b="1></a>'],
    ['a tag in an attribute', '<a b="<c>"/>'],
    ['no name', '<a>1 < 2</a>'],
    ['no element', 'gpx'],
    ['nothing', ''],
  ])('refuses %s', (_, text) => {
    expect(read(text).isRead).toBe(false);
  });

  it('refuses elements nested more than 50 deep', () => {
    const nested = (depth) => '<a>'.repeat(depth) + '</a>'.repeat(depth);
    expect(read(nested(50)).isRead).toBe(true);
    expect(read(nested(51)).isRead).toBe(false);
  });

  it('stays fast whatever is repeated', () => {
    const piece = fc.oneof(
      fc.string({ minLength: 1, maxLength: 10 }),
      fc.constantFrom(
        '<',
        '<a',
        '<a ',
        '<a b="',
        "<a b='>",
        '<!--',
        '<![CDATA[',
        '&',
        '&#',
        '<a/>',
        '"',
      ),
    );
    fc.assert(
      fc.property(piece, (repeated) => {
        const text = `<gpx>${repeated.repeat(200_000 / repeated.length)}</gpx>`;
        const listener = { open: () => {}, close: () => {}, text: () => {} };
        expect(takesLessThan(500, () => readXml(text, listener))).toBe(true);
      }),
      { numRuns: 40 },
    );
  });
});
