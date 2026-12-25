import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import { SHARE_FORMATS, shareLayout } from '../src/lib/shareLayout.js';

// Every letter half as wide as the font is high.
const measure = (text, fontPx) => [...text].length * fontPx * 0.5;
const ride = (...points) => ({ id: 'a', colour: '#1d4ed8', parts: [points] });
const LINES = [ride([48, 8], [48.5, 8.2], [49, 9])];
const FIGURES = [
  { value: '978 km', label: 'Distance' },
  { value: '6', label: 'Days' },
];
const layout = (changes = {}) =>
  shareLayout({
    format: 'square',
    lines: LINES,
    title: 'Vosges',
    figures: FIGURES,
    measure,
    ...changes,
  });

const textBoxes = ({ title, credit, figures }) => [
  ...title,
  credit,
  ...figures.flatMap(({ value, label }) => [value, label]),
];
const boxes = (picture) => [
  ...textBoxes(picture),
  picture.map,
  ...(picture.photo ? [picture.photo] : []),
];
const overlap = (one, other) =>
  one.x < other.x + other.width - 1e-6 &&
  other.x < one.x + one.width - 1e-6 &&
  one.y < other.y + other.height - 1e-6 &&
  other.y < one.y + one.height - 1e-6;

const isInside = (box, room) =>
  box.x >= room.x &&
  box.y >= room.y &&
  box.x + box.width <= room.x + room.width &&
  box.y + box.height <= room.y + room.height;

describe('shareLayout', () => {
  it('knows the three formats and their sizes', () => {
    const sizes = SHARE_FORMATS.map((format) => {
      const { width, height } = layout({ format });
      return [format, width, height];
    });
    expect(sizes).toEqual([
      ['story', 1080, 1920],
      ['post', 1080, 1350],
      ['square', 1080, 1080],
    ]);
  });

  it('stands from top to bottom: title, photo, map, credit, figures', () => {
    const { title, photo, map, credit, figures } = layout({
      photo: { width: 1000, height: 1000 },
    });

    const areas = [title[0], photo, map, credit, figures[0].value];
    expect(areas.map(({ x }) => x)).toEqual([60, 60, 60, 60, 60]);
    expect(title[0].y).toBe(60);
    for (const [index, area] of areas.slice(1).entries()) {
      expect(area.y).toBeCloseTo(areas[index].y + areas[index].height + 30);
    }
    const [{ label }] = figures;
    expect(label.y + label.height).toBeCloseTo(1020);
    expect([title[0].width, photo.width, map.width, credit.width]).toEqual([960, 960, 960, 960]);
    // The map is what the picture is about.
    expect(photo.height / (photo.height + map.height)).toBeCloseTo(0.45);
  });

  it('gives the map the place of what is not there', () => {
    const { title, map, credit, figures, ...rest } = layout({ title: ' ', figures: [] });

    expect([title, figures]).toEqual([[], []]);
    expect('photo' in rest).toBe(false);
    expect(map.y).toBe(60);
    expect(credit.y).toBeCloseTo(map.y + map.height + 30);
    expect(credit.y + credit.height).toBeCloseTo(1020);
  });

  it('credits the map in every picture', () => {
    for (const format of SHARE_FORMATS) {
      const { credit } = layout({ format, title: '', figures: [] });
      expect(credit).toMatchObject({ text: '© OpenStreetMap contributors', fontPx: 26 });
      expect(credit.height).toBeGreaterThan(26);
    }
  });

  it('keeps the top and the bottom of a story free, where apps have their controls', () => {
    const picture = layout({ format: 'story', photo: { width: 100, height: 100 } });
    expect(Math.min(...boxes(picture).map(({ y }) => y))).toBe(250);
    expect(Math.max(...boxes(picture).map(({ y, height }) => y + height))).toBeCloseTo(1670);
  });

  it('lets nothing overlap, leave the picture or outgrow its box, whatever is shown', () => {
    const point = fc.tuple(
      fc.double({ min: -80, max: 80, noNaN: true }),
      fc.double({ min: -180, max: 180, noNaN: true }),
    );
    const size = fc.integer({ min: 1, max: 8000 });
    fc.assert(
      fc.property(
        fc.record(
          {
            format: fc.constantFrom(...SHARE_FORMATS),
            lines: fc.array(fc.record({ parts: fc.array(fc.array(point)) })),
            photo: fc.record({ width: size, height: size }),
            title: fc.string({ maxLength: 200, unit: 'grapheme' }),
            figures: fc.array(
              fc.record({
                value: fc.string({ maxLength: 40 }),
                label: fc.string({ maxLength: 40 }),
              }),
              { maxLength: 6 },
            ),
          },
          { requiredKeys: ['format', 'lines', 'title', 'figures'] },
        ),
        (content) => {
          const picture = shareLayout({ ...content, measure });
          const marginY = content.format === 'story' ? 250 : 60;
          const all = boxes(picture);
          const texts = textBoxes(picture);
          const room = {
            x: 60,
            y: marginY,
            width: 960 + 1e-6,
            height: picture.height - 2 * marginY + 1e-6,
          };
          const { map } = picture;
          const mapRoom = {
            x: map.x + 23.999,
            y: map.y + 23.999,
            width: map.width - 47.998,
            height: map.height - 47.998,
          };
          const points = picture.lines
            .flatMap(({ parts }) => parts.flat())
            .map(({ x, y }) => ({ x, y, width: 0, height: 0 }));

          expect(all.filter(({ width, height }) => width <= 0 || height <= 0)).toEqual([]);
          expect(all.filter((box) => !isInside(box, room))).toEqual([]);
          expect(
            all.filter((one, index) => all.slice(index + 1).some((other) => overlap(one, other))),
          ).toEqual([]);
          expect(
            texts.filter(
              ({ text, fontPx, width, height }) =>
                measure(text, fontPx) > width || fontPx >= height,
            ),
          ).toEqual([]);
          expect(points.filter((point) => !isInside(point, mapRoom))).toEqual([]);
        },
      ),
    );
  });
});

describe('the title', () => {
  const titleOf = (title) => layout({ title }).title.map(({ text }) => text);

  it('is one line while it fits, without stray spaces', () => {
    expect(titleOf('  Vosges \n and  Black Forest ')).toEqual(['Vosges and Black Forest']);
    // 960 pixels take 30 letters of 32.
    expect(titleOf('a'.repeat(30))).toEqual(['a'.repeat(30)]);
  });

  it('goes on in a second line, broken between words', () => {
    expect(titleOf('Vosges and Black Forest in June')).toEqual([
      'Vosges and Black Forest in',
      'June',
    ]);
    expect(titleOf(`${'a'.repeat(30)} bc`)).toEqual(['a'.repeat(30), 'bc']);
    const [first, second] = layout({ title: `${'a'.repeat(30)} bc` }).title;
    expect(second.y).toBeCloseTo(first.y + first.height);
    expect(first).toMatchObject({ fontPx: 64, x: 60, y: 60, width: 960 });
  });

  it('breaks inside a word only if it is longer than a line', () => {
    expect(titleOf('a'.repeat(35))).toEqual(['a'.repeat(30), 'aaaaa']);
  });

  it('takes an emoji of many characters for one letter, and never apart', () => {
    const [flag, family, accent] = ['🇩🇪', '👨‍👩‍👧‍👦', 'e\u0301'];
    // By the characters measured, 15 flags, 4 families and 15 accents fit a line.
    expect(titleOf(flag.repeat(40))).toEqual([flag.repeat(15), `${flag.repeat(14)}…`]);
    expect(titleOf(family.repeat(40))).toEqual([family.repeat(4), `${family.repeat(4)}…`]);
    expect(titleOf(accent.repeat(40))).toEqual([accent.repeat(15), `${accent.repeat(14)}…`]);
  });

  it('ends after the second line with an ellipsis', () => {
    expect(titleOf(`${'a'.repeat(30)} ${'b'.repeat(31)}`)).toEqual([
      'a'.repeat(30),
      `${'b'.repeat(29)}…`,
    ]);
    expect(titleOf(`${'a'.repeat(30)} ${'b'.repeat(28)} ccc`)).toEqual([
      'a'.repeat(30),
      `${'b'.repeat(28)}…`,
    ]);
  });
});

describe('the photo', () => {
  it('fills its frame with its middle, wide or tall', () => {
    const frame = layout({ photo: { width: 10, height: 10 } }).photo;
    const ratio = frame.width / frame.height;

    const wide = layout({ photo: { width: 8000, height: 1000 } }).photo.crop;
    expect(wide).toMatchObject({ y: 0, height: 1000 });
    expect(wide.width / wide.height).toBeCloseTo(ratio);
    expect(wide.x).toBeCloseTo((8000 - wide.width) / 2);

    const tall = layout({ photo: { width: 1000, height: 4000 } }).photo.crop;
    expect(tall).toMatchObject({ x: 0, width: 1000 });
    expect(tall.width / tall.height).toBeCloseTo(ratio);
    expect(tall.y).toBeCloseTo((4000 - tall.height) / 2);
  });
});

describe('the figures', () => {
  it('stand side by side, each value over its label', () => {
    const { figures } = layout();
    expect(figures.map(({ value, label }) => [value.text, label.text])).toEqual([
      ['978 km', 'Distance'],
      ['6', 'Days'],
    ]);
    const [first, second] = figures;
    expect([first.value.x, second.value.x]).toEqual([60, 555]);
    expect([first.label.x, second.label.x]).toEqual([60, 555]);
    expect(first.value.width).toBe(465);
    expect([first.value.fontPx, first.label.fontPx]).toEqual([56, 28]);
    expect(first.label.y).toBeCloseTo(first.value.y + first.value.height);
  });

  it('shrink together until the longest fits', () => {
    const { figures } = layout({
      figures: [
        { value: '123456789012345678901234567890', label: 'a' },
        { value: '1', label: 'b' },
      ],
    });
    // 465 pixels for 30 letters: 31 pixels each at half a letter per pixel.
    expect(figures.map(({ value }) => value.fontPx)).toEqual([31, 31]);
    expect(figures.map(({ label }) => label.fontPx)).toEqual([28, 28]);
  });
});

describe('the lines', () => {
  it('fill the map in its middle, north up, and keep what they carry', () => {
    const { map, lines } = layout({ lines: [ride([0, 0], [0, 1]), ride([0.01, 0.5])] });
    const [[west, east]] = lines[0].parts;

    expect(lines[0]).toMatchObject({ id: 'a', colour: '#1d4ed8' });
    expect([west.x, east.x]).toEqual([84, 996]);
    const middle = map.y + map.height / 2;
    const north = lines[1].parts[0][0];
    expect(north.x).toBeCloseTo(540);
    expect(north.y).toBeCloseTo(middle - 0.005 * 912, 1);
    expect(west.y).toBeCloseTo(middle + 0.005 * 912, 1);
  });

  it('fill its height when they lead north', () => {
    const { map, lines } = layout({ lines: [ride([40, 5], [50, 5.1])] });
    const [[south, north]] = lines[0].parts;
    expect(south.y).toBeCloseTo(map.y + map.height - 24);
    expect(north.y).toBeCloseTo(map.y + 24);
    expect((south.x + north.x) / 2).toBeCloseTo(540);
  });

  it('have the shape they have on the map: a degree east is narrower in the north', () => {
    const { lines } = layout({ lines: [ride([60, 10], [61, 10], [60, 12])] });
    const [[corner, north, east]] = lines[0].parts;
    expect((corner.y - north.y) / (east.x - corner.x)).toBeCloseTo(1.015, 2);
  });

  it('are a dot in the middle of the map when they never leave one place', () => {
    const { map, lines } = layout({ lines: [ride([48, 8], [48, 8])] });
    for (const { x, y } of lines[0].parts[0]) {
      expect(x).toBeCloseTo(540, 3);
      expect(y).toBeCloseTo(map.y + map.height / 2, 3);
    }
  });

  it('stay in one piece over the date line, in one ride or between two', () => {
    const over = ride([-17, 179], [-17, 179.8], [-17, -179.4], [-17, -179]);
    const xOf = (lines) =>
      layout({ lines }).lines.flatMap(({ parts }) => parts.flat().map(({ x }) => Math.round(x)));

    expect(xOf([over])).toEqual([84, 449, 814, 996]);
    expect(xOf([ride([-17, -179], [-17, -178]), ride([-17, 179], [-17, 178])])).toEqual([
      768, 996, 312, 84,
    ]);
    expect(xOf([ride([-17, 0], [-17, 170], [-17, -170])])).toEqual([84, 900, 996]);
    // Halfway round is as wide either way.
    expect(xOf([ride([0, -90], [0, 90])])).toEqual([84, 996]);
    // The usual count where that is narrower: west and east of Greenwich.
    expect(xOf([ride([50, -1], [50, 0], [50, 3])])).toEqual([84, 312, 996]);
  });

  it('may all be hidden', () => {
    expect(layout({ lines: [{ id: 'a', parts: [] }] }).lines).toEqual([{ id: 'a', parts: [] }]);
  });
});
