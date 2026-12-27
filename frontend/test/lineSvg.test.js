import { describe, expect, it } from 'vitest';
import { lineSvg } from '../src/lib/lineSvg.js';
import { readXml } from '../src/lib/xmlText.js';

const part = (lines, more = {}) => ({
  ...{ kind: 'ridden', number: 1, colour: '#1d4ed8', dashed: false, lines },
  ...more,
});
// At the equator the plane is as good as flat.
const NORTH = [
  [0, 0],
  [0.5, 0],
  [1, 0],
];
const PLACE = { width: 164, height: 264, label: 'All days' };

/** The elements with their attributes, in their order. */
function elementsOf(svg) {
  const elements = [];
  const isWell = readXml(svg, {
    open(name, attributes) {
      const pairs = [...attributes.matchAll(/([\w-]+)="([^"]*)"/g)].map(([, key, value]) => [
        key,
        value,
      ]);
      elements.push({ name, text: '', ...Object.fromEntries(pairs) });
    },
    close() {},
    text(text) {
      if (text) elements[elements.length - 1].text = text;
    },
  });
  expect(isWell).toBe(true);
  return elements;
}
const named = (svg, name) => elementsOf(svg).filter((element) => element.name === name);

describe('the lines of a look back as an SVG', () => {
  it('are drawn within their frame, each on a wider one of the ground', () => {
    const svg = lineSvg([part([NORTH])], PLACE);
    expect(named(svg, 'svg')).toEqual([
      expect.objectContaining({ viewBox: '0 0 164 264', role: 'img', 'aria-label': 'All days' }),
    ]);
    const d = 'M82 232L82 132L82 32';
    expect(named(svg, 'path')).toEqual([
      expect.objectContaining({ d, stroke: '#ffffff', 'stroke-width': '12' }),
      expect.objectContaining({
        ...{ d, stroke: '#1d4ed8', 'stroke-width': '6', 'stroke-dasharray': 'none' },
      }),
    ]);
  });

  it('leave a gap between two parts, and out what falls together', () => {
    const jitter = [
      [0, 0],
      [0.000001, 0],
      [0.25, 0],
    ];
    const [{ d }] = named(
      lineSvg(
        [
          part([
            jitter,
            [
              [0.75, 0],
              [1, 0],
            ],
          ]),
        ],
        PLACE,
      ),
      'path',
    );
    expect(d).toBe('M82 232L82 182M82 82L82 32');
  });

  it('say in their strokes what is planned and which colour comes again', () => {
    const dashesOf = (more) =>
      named(lineSvg([part([NORTH], more)], PLACE), 'path').at(-1)['stroke-dasharray'];
    expect(dashesOf({ dashed: true })).toBe('17 14');
    expect(dashesOf({ kind: 'planned' })).toBe('1 12');
    expect(dashesOf({ kind: 'planned', dashed: true })).toBe('1 12 1 24');
  });

  it('lie on a band of their colour where they are planned, and nowhere else', () => {
    const strokesOf = (more) =>
      named(lineSvg([part([NORTH], more)], PLACE), 'path').map((path) => [
        path.stroke,
        path['stroke-opacity'],
      ]);
    expect(strokesOf({ kind: 'planned' })).toEqual([
      ['#ffffff', undefined],
      ['#1d4ed8', '0.5'],
      ['#1d4ed8', undefined],
    ]);
    expect(strokesOf({})).toHaveLength(2);
  });

  it('have numbers if there are several, filled where ridden and a ring where planned', () => {
    const parts = [
      part([NORTH], { number: 7 }),
      part([NORTH.map(([lat]) => [lat, 0.5])], { number: 8, colour: '#a84f08', kind: 'planned' }),
      part([], { number: 9 }),
    ];
    const svg = lineSvg(parts, { ...PLACE, width: 264 });
    expect(named(svg, 'text')).toEqual([
      expect.objectContaining({ text: '7', x: '82', y: '138', fill: '#ffffff' }),
      expect.objectContaining({ text: '8', x: '182', y: '138', fill: '#a84f08' }),
    ]);
    const square = (x, y, side) => ({ x, y, width: side, height: side });
    expect(named(svg, 'rect')).toEqual([
      expect.objectContaining({ ...square('64', '114', '36'), fill: '#ffffff' }),
      expect.objectContaining({
        ...{ ...square('67', '117', '30'), fill: '#1d4ed8', stroke: '#1d4ed8' },
        'stroke-width': '3',
      }),
      expect.objectContaining({ ...square('164', '114', '36'), fill: '#ffffff' }),
      expect.objectContaining({
        ...{ ...square('167', '117', '30'), fill: '#ffffff', stroke: '#a84f08' },
      }),
    ]);
    expect(named(svg, 'g')).toEqual([
      expect.objectContaining({
        fill: 'none',
        'stroke-linecap': 'round',
        'stroke-linejoin': 'round',
      }),
      expect.objectContaining({
        ...{ 'font-family': 'system-ui, sans-serif', 'font-size': '17' },
        ...{ 'font-weight': '700', 'text-anchor': 'middle' },
      }),
    ]);
  });

  it('have no numbers if one would cover another, or if there is only one', () => {
    const numbersOf = (...parts) => named(lineSvg(parts, PLACE), 'text').map(({ text }) => text);
    // A hundredth of a degree is two pixels here, and a tile has 36.
    const long = part([NORTH.map(([lat]) => [lat, 0.5])]);
    const short = (lon) =>
      part([
        [
          [0, lon],
          [0.02, lon],
        ],
      ]);
    expect(numbersOf(short(0), short(0.2), long)).toEqual(['1', '1', '1']);
    expect(numbersOf(short(0), short(0.15), long)).toEqual([]);
    expect(numbersOf(long)).toEqual([]);
  });

  it('have nothing between their elements', () => {
    const texts = elementsOf(lineSvg([part([NORTH])], PLACE)).map(({ text }) => text);
    expect(texts.join('')).toBe('');
    const two = [part([NORTH]), part([NORTH.map(([lat]) => [lat, 0.4])], { number: 2 })];
    expect(
      elementsOf(lineSvg(two, PLACE))
        .map(({ text }) => text)
        .join(''),
    ).toBe('12');
  });

  it('of nothing are none', () => {
    expect(lineSvg([part([])], PLACE)).toBe('');
    expect(lineSvg([], PLACE)).toBe('');
  });

  it('let no name out of its attribute', () => {
    const label = '"><script>alert(1)</script>';
    expect(lineSvg([part([NORTH])], { ...PLACE, label })).toContain(
      'aria-label="&quot;&gt;&lt;script&gt;alert(1)&lt;/script&gt;"',
    );
    // As a picture it would not be shown at all.
    expect(lineSvg([part([NORTH])], { ...PLACE, label: 'A\u0001\u001fB' })).toContain(
      'aria-label="AB"',
    );
  });
});
