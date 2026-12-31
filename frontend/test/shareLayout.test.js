import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import { SHARE_FORMATS, shareLayout } from '../src/lib/shareLayout.js';

// Every letter half as wide as the font is high.
const measure = (text, { fontPx }) => [...text].length * fontPx * 0.5;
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
    date: '3 June 2027',
    figures: FIGURES,
    measure,
    ...changes,
  });

const textBoxes = ({ title, date, brand, credit, figures }) => [
  ...title,
  ...date,
  brand,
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

  it('stands from top to bottom: photo, map, title, date, figures, credit', () => {
    const { photo, map, title, date, figures, brand, credit } = layout({
      photo: { width: 1000, height: 1000 },
    });

    expect(photo).toMatchObject({ x: 0, y: 0, width: 1080 });
    expect(map).toMatchObject({ x: 60, y: photo.height, width: 960 });
    expect(map.height).toBeGreaterThan(300);
    const [{ value, label }] = figures;
    const areas = [map, title[0], date[0], value, label, credit];
    expect([title[0], date[0], value, label, brand].map(({ x }) => x)).toEqual([
      60, 60, 60, 60, 60,
    ]);
    const gaps = areas.slice(1).map((area, index) => area.y - areas[index].y - areas[index].height);
    expect(gaps.map(Math.round)).toEqual([30, 8, 30, 0, 30]);
    expect(credit.y + credit.height).toBeCloseTo(1020);
    // The photo ends halfway between the top and the gap over the title.
    expect(photo.height).toBeCloseTo((title[0].y - 30) / 2);
  });

  it('gives the map the place of what is not there', () => {
    const { title, map, date, credit, figures, ...rest } = layout({
      title: ' ',
      date: '',
      figures: [],
    });

    expect([title, date, figures]).toEqual([[], [], []]);
    expect('photo' in rest).toBe(false);
    expect(map.y).toBe(60);
    expect(credit.y).toBeCloseTo(map.y + map.height + 30);
    expect(credit.y + credit.height).toBeCloseTo(1020);
  });

  it('keeps the usual gap under a title without a date', () => {
    const { title, figures } = layout({ date: '' });
    expect(figures[0].value.y - title[0].y - title[0].height).toBeCloseTo(30);
  });

  it('credits the map in every picture', () => {
    for (const format of SHARE_FORMATS) {
      const { brand, credit } = layout({ format, title: '', date: '', figures: [] });
      expect(credit).toMatchObject({
        text: '© OpenStreetMap contributors',
        face: 'text',
        fontPx: 26,
      });
      // At the right edge, in one line with the app's name.
      expect(credit.x + credit.width).toBe(1020);
      expect(credit.width).toBe(28 * 13);
      expect(brand).toEqual({ ...credit, text: 'BikeBuddy', x: 60, width: 9 * 13 });
      expect(credit.height).toBeGreaterThan(26);
    }
  });

  it('keeps the top and the bottom of a story free, where apps have their controls', () => {
    const top = (picture) => Math.min(...boxes(picture).map(({ y }) => y));
    const bottom = (picture) => Math.max(...boxes(picture).map(({ y, height }) => y + height));
    const plain = layout({ format: 'story' });
    expect(top(plain)).toBe(250);
    expect(bottom(plain)).toBeCloseTo(1670);
    // Only a photo lies there.
    const { photo, ...rest } = layout({ format: 'story', photo: { width: 100, height: 100 } });
    expect(photo.y).toBe(0);
    expect(top(rest)).toBeGreaterThan(250);
    expect(bottom(rest)).toBeCloseTo(1670);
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
            date: fc.string({ maxLength: 40 }),
            figures: fc.array(
              fc.record({
                value: fc.string({ maxLength: 40 }),
                label: fc.string({ maxLength: 40 }),
              }),
              { maxLength: 6 },
            ),
          },
          { requiredKeys: ['format', 'lines', 'title', 'date', 'figures'] },
        ),
        (content) => {
          const picture = shareLayout({ ...content, measure });
          const marginY = content.format === 'story' ? 250 : 60;
          const all = boxes(picture);
          const texts = textBoxes(picture);
          const { photo, ...rest } = picture;
          const room = {
            x: 60,
            y: marginY,
            width: 960 + 1e-6,
            height: picture.height - 2 * marginY + 1e-6,
          };
          const { map } = picture;
          const picturePage = { x: 0, y: 0, width: picture.width, height: picture.height };
          const mapRoom = {
            x: map.x + 31.999,
            y: map.y + 31.999,
            width: map.width - 63.998,
            height: map.height - 63.998,
          };
          const points = picture.lines
            .flatMap(({ parts }) => parts.flat())
            .map(({ x, y }) => ({ x, y, width: 0, height: 0 }));

          // An empty text is as wide as it is.
          expect(all.filter(({ width, height }) => width < 0 || height <= 0)).toEqual([]);
          expect(boxes(rest).filter((box) => !isInside(box, room))).toEqual([]);
          expect(isInside(photo ?? map, picturePage)).toBe(true);
          expect(
            all.filter((one, index) => all.slice(index + 1).some((other) => overlap(one, other))),
          ).toEqual([]);
          expect(
            texts.filter(
              ({ text, fontPx, width, height }) =>
                measure(text, { fontPx }) > width || fontPx >= height,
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

  it('is measured in its own face, which is wider', () => {
    const wideTitles = (text, { face, fontPx }) =>
      text.length * fontPx * (face === 'title' ? 1 : 0.5);
    const { title } = layout({ title: `${'a'.repeat(10)} ${'b'.repeat(10)}`, measure: wideTitles });
    expect(title.map(({ text }) => text)).toEqual(['a'.repeat(10), 'b'.repeat(10)]);
  });

  it('goes on in a second line, broken between words', () => {
    expect(titleOf('Vosges and Black Forest in June')).toEqual([
      'Vosges and Black Forest in',
      'June',
    ]);
    expect(titleOf(`${'a'.repeat(30)} bc`)).toEqual(['a'.repeat(30), 'bc']);
    const [first, second] = layout({ title: `${'a'.repeat(30)} bc` }).title;
    expect(second.y).toBeCloseTo(first.y + first.height);
    expect(first).toMatchObject({ face: 'title', fontPx: 64, x: 60, width: 960 });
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

  it('is an ellipsis where not even a letter fits', () => {
    const { title } = layout({ measure: (_text, { face }) => (face === 'title' ? 2000 : 10) });
    expect(title.map(({ text }) => text)).toEqual(['', '…']);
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
    expect(tall.x).toBeCloseTo(0);
    expect(tall.width).toBeCloseTo(1000);
    expect(tall.width / tall.height).toBeCloseTo(ratio);
    expect(tall.y).toBeCloseTo((4000 - tall.height) / 2);
  });
});

describe('the date', () => {
  it('is one line under the title', () => {
    expect(layout().date).toEqual([
      expect.objectContaining({ text: '3 June 2027', face: 'text', fontPx: 32, x: 60 }),
    ]);
  });
});

describe('the figures', () => {
  it('stand side by side, each value over its label, as wide as they are', () => {
    const { figures } = layout();
    expect(figures.map(({ value, label }) => [value.text, label.text])).toEqual([
      ['978 km', 'Distance'],
      ['6', 'Days'],
    ]);
    const [first, second] = figures;
    expect(first.value).toMatchObject({ face: 'title', fontPx: 56, x: 60, width: 6 * 28 });
    expect(first.label).toMatchObject({ face: 'text', fontPx: 28, x: 60, width: 8 * 14 });
    expect(first.label.y).toBeCloseTo(first.value.y + first.value.height);
    // After the wider of the two, and a gap.
    expect([second.value.x, second.label.x]).toEqual([60 + 168 + 72, 60 + 168 + 72]);
  });

  it('move together before they shrink', () => {
    // 30 letters of 28 pixels leave 120 for two gaps.
    const { figures } = layout({
      figures: ['a'.repeat(15), 'b'.repeat(8), 'c'.repeat(7)].map((value) => ({
        value,
        label: 'd',
      })),
    });
    expect(figures.map(({ value }) => value.x)).toEqual([60, 540, 824]);
    expect(figures.map(({ value }) => value.fontPx)).toEqual([56, 56, 56]);
  });

  it('shrink together until they fit, also by a wide label', () => {
    const { figures } = layout({
      figures: [
        { value: '1', label: 'a'.repeat(100) },
        { value: '2'.repeat(10), label: 'b' },
      ],
    });
    // 1400 and 280 pixels into 930.
    expect(figures.map(({ value }) => value.fontPx)).toEqual([31, 31]);
    expect(figures.map(({ label }) => label.fontPx)).toEqual([15, 15]);
    const last = figures[1].value;
    expect(last.x + last.width).toBeLessThanOrEqual(1020);
    expect(last.x).toBeGreaterThanOrEqual(60 + 750 + 30);
  });
});

describe('the lines', () => {
  it('fill the map in its middle, north up, and keep what they carry', () => {
    const { map, lines } = layout({ lines: [ride([0, 0], [0, 1]), ride([0.01, 0.5])] });
    const [[west, east]] = lines[0].parts;

    expect(lines[0]).toMatchObject({ id: 'a', colour: '#1d4ed8' });
    expect([west.x, east.x]).toEqual([92, 988]);
    const middle = map.y + map.height / 2;
    const north = lines[1].parts[0][0];
    expect(north.x).toBeCloseTo(540);
    expect(north.y).toBeCloseTo(middle - 0.005 * 896, 1);
    expect(west.y).toBeCloseTo(middle + 0.005 * 896, 1);
  });

  it('fill its height when they lead north', () => {
    const { map, lines } = layout({ lines: [ride([40, 5], [50, 5.1])] });
    const [[south, north]] = lines[0].parts;
    expect(south.y).toBeCloseTo(map.y + map.height - 32);
    expect(north.y).toBeCloseTo(map.y + 32);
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

    expect(xOf([over])).toEqual([92, 450, 809, 988]);
    expect(xOf([ride([-17, -179], [-17, -178]), ride([-17, 179], [-17, 178])])).toEqual([
      764, 988, 316, 92,
    ]);
    expect(xOf([ride([-17, 0], [-17, 170], [-17, -170])])).toEqual([92, 894, 988]);
    // Halfway round is as wide either way.
    expect(xOf([ride([0, -90], [0, 90])])).toEqual([92, 988]);
    // The usual count where that is narrower: west and east of Greenwich.
    expect(xOf([ride([50, -1], [50, 0], [50, 3])])).toEqual([92, 316, 988]);
  });

  it('may all be hidden', () => {
    expect(layout({ lines: [{ id: 'a', parts: [] }] }).lines).toEqual([{ id: 'a', parts: [] }]);
  });
});

describe('the ground behind the lines', () => {
  it('places the roads behind it by the projection of the shown lines', () => {
    const { lines, behind } = layout({
      lines: [ride([0, 0], [0, 1])],
      behind: [{ id: 'b', parts: [[[0, 0.25]]] }],
    });
    expect(behind[0].parts[0][0].x).toBeCloseTo(316, 9);
    expect(behind[0].parts[0][0].y).toBeCloseTo(lines[0].parts[0][0].y, 9);
  });

  it('draws the grid in the same projection, inside the map', () => {
    const { map, grid } = layout({ lines: [ride([0, 0], [0, 1])] });
    // 896 pixels to a degree: the power of two of a degree that keeps 128 apart is a quarter, and
    // placed, the quarter meridian runs 92 + 224 pixels east of where the ride begins.
    const quarter = grid.find(
      ({ parts: [part] }) => part[0].x === part[1].x && Math.abs(part[0].x - 316) < 0.001,
    );
    expect(quarter).toBeDefined();
    const equator = grid.find(
      ({ parts: [part] }) => Math.abs(part[0].y - (map.y + map.height / 2)) < 0.001,
    );
    expect(equator).toBeDefined();
    for (const { x, y } of grid.flatMap(({ parts }) => parts.flat())) {
      expect(x).toBeGreaterThanOrEqual(map.x);
      expect(x).toBeLessThanOrEqual(map.x + map.width);
      expect(y).toBeGreaterThanOrEqual(map.y);
      expect(y).toBeLessThanOrEqual(map.y + map.height);
    }
  });

  it('hides the grid and the roads behind round the homes, like the lines', () => {
    const shown = layout({ lines: [ride([48, 8], [48, 9])] });
    const homeAt = shown.lines[0].parts[0][0];
    const span = shown.lines[0].parts[0].at(-1).y - homeAt.y;
    const pixelsPerKm = Math.abs(span) / 111.195;
    const hidden = layout({
      lines: [ride([48, 8], [48, 9])],
      behind: [
        {
          id: 'b',
          parts: [
            [
              [48, 8],
              [48, 8.02],
            ],
          ],
        },
      ],
      homes: [{ lat: 48, lon: 8 }],
      circle: { radiusKm: 5, shift: 0.3 },
    });
    const near = (placed) =>
      placed
        .flatMap(({ parts }) => parts.flat())
        .filter(({ x, y }) => Math.hypot(x - homeAt.x, y - homeAt.y) < 2.9 * pixelsPerKm);
    expect(near(hidden.grid)).toEqual([]);
    expect(near(hidden.behind)).toEqual([]);
    expect(hidden.grid.length).toBeGreaterThan(0);
  });

  it('leaves the ground whole while the homes are shown', () => {
    const ground = {
      behind: [
        {
          id: 'b',
          parts: [
            [
              [48, 8],
              [48, 8.5],
            ],
          ],
        },
      ],
      homes: [{ lat: 48, lon: 8 }],
    };
    const whole = layout({ lines: [ride([48, 8], [48, 9])], ...ground });
    const cut = layout({
      lines: [ride([48, 8], [48, 9])],
      ...ground,
      circle: { radiusKm: 5, shift: 0.3 },
    });
    expect(whole.behind).not.toEqual(cut.behind);
    expect(whole.grid).not.toEqual(cut.grid);
  });

  it('needs no grid where no line gives the map its place', () => {
    expect(layout({ lines: [{ id: 'a', parts: [] }] }).grid).toEqual([]);
  });
});
