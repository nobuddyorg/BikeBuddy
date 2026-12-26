import { beforeEach, describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { paintLevels, rainFromPictures, readLevels } from '../src/lib/rainPixels.js';
import { sectionFor } from '../src/lib/rainSection.js';
import { readPng } from './readPng.js';

const [DRY, LIGHT, MODERATE, HEAVY, NO_DATA] = [0, 1, 2, 3, 4];

/** What the service answered on 26 December 2026 (testing.md, "Weather"). */
const answered = (name) =>
  readPng(readFileSync(new URL(`weatherAnswers/${name}.png`, import.meta.url)));

/** How many pixels of a real picture have which level. */
function countLevels(name, scale) {
  const levels = readLevels(answered(name), scale);
  return [DRY, LIGHT, MODERATE, HEAVY, NO_DATA].map(
    (level) => levels.filter((one) => one === level).length,
  );
}
const levelOf = (scale, ...pixel) => readLevels(Uint8ClampedArray.from(pixel), scale)[0];

describe('a real picture', () => {
  it('of the forecast has light rain where it is grey', () => {
    expect(countLevels('icon-rain', 'hour')).toEqual([47955, 33965, 0, 0, 0]);
    expect(countLevels('icon-dry', 'hour')).toEqual([65536, 0, 0, 0, 0]);
  });

  it('of the radar has no data where it is grey, and at its edge', () => {
    const [dry, light, moderate, heavy, noData] = countLevels('radar-edge', 'radar');
    expect([dry, light, moderate, heavy]).toEqual([54540, 214, 1, 0]);
    expect(noData).toBe(256 * 246 - 54540 - 214 - 1);
  });
});

/** As the service's legends show them, from little to much. */
const FORECAST = [
  ...[
    [192, 192, 192],
    [254, 254, 192],
    [254, 254, 91],
    [207, 242, 0],
    [160, 214, 37],
  ],
  ...[
    [54, 201, 105],
    [0, 215, 215],
    [0, 166, 221],
    [0, 0, 254],
    [151, 48, 194],
  ],
  ...[
    [217, 38, 199],
    [254, 0, 0],
    [160, 0, 0],
    [96, 96, 96],
  ],
];
const RADAR = [
  ...[
    [51, 255, 255],
    [26, 204, 154],
    [1, 153, 52],
    [77, 179, 27],
    [153, 204, 1],
  ],
  ...[
    [204, 230, 1],
    [255, 255, 1],
    [255, 196, 1],
    [255, 137, 1],
    [255, 69, 1],
  ],
  ...[
    [254, 0, 0],
    [229, 0, 76],
    [204, 0, 152],
    [102, 0, 203],
    [0, 0, 254],
  ],
];
const times = (count, level) => Array.from({ length: count }, () => level);

describe('the colours', () => {
  it.each([
    ['hour', FORECAST, [LIGHT, MODERATE, ...times(12, HEAVY)]],
    ['threeHours', FORECAST, [...times(2, LIGHT), ...times(2, MODERATE), ...times(10, HEAVY)]],
    ['radar', RADAR, [...times(4, LIGHT), ...times(2, MODERATE), ...times(9, HEAVY)]],
  ])('of %s become few steps', (scale, legend, expected) => {
    expect(legend.map((colour) => levelOf(scale, ...colour, 255))).toEqual(expected);
  });

  it('may be a little off, as some browsers make them', () => {
    expect(levelOf('hour', 199, 185, 199, 255)).toBe(NO_DATA);
    expect(levelOf('hour', 200, 200, 196, 255)).toBe(LIGHT);
    expect(levelOf('hour', 204, 192, 192, 255)).toBe(LIGHT);
    expect(levelOf('hour', 205, 192, 192, 255)).toBe(NO_DATA);
    expect(levelOf('hour', 192, 204, 192, 255)).toBe(LIGHT);
    expect(levelOf('hour', 192, 192, 204, 255)).toBe(LIGHT);
    expect(levelOf('hour', 192, 192, 192, 247)).toBe(LIGHT);
    expect(levelOf('hour', 192, 192, 192, 246)).toBe(NO_DATA);
    expect(levelOf('hour', 3, 1, 2, 1)).toBe(DRY);
    expect(levelOf('radar', 255, 0, 255, 2)).toBe(NO_DATA);
  });

  it('that no legend has say nothing', () => {
    expect(levelOf('hour', 255, 255, 255, 255)).toBe(NO_DATA);
    expect(levelOf('radar', 251, 0, 255, 255)).toBe(NO_DATA);
  });

  it('are read wherever they stand, also in a part of a buffer', () => {
    const [clear, grey] = [
      [255, 255, 255, 0],
      [192, 192, 192, 255],
    ];
    const pixels = Uint8ClampedArray.from([...grey, ...clear, ...grey, ...grey, ...clear].flat());
    expect([...readLevels(pixels, 'hour')]).toEqual([LIGHT, DRY, LIGHT, LIGHT, DRY]);
    expect([...readLevels(pixels.subarray(4, 12), 'hour')]).toEqual([DRY, LIGHT]);
  });
});

describe('painting', () => {
  it('gives each step its own colour, and none to where it is dry', () => {
    const pixels = new Uint8ClampedArray(20);
    paintLevels(Uint8Array.of(DRY, LIGHT, MODERATE, HEAVY, NO_DATA), pixels);
    expect([...pixels]).toEqual([
      ...[0, 0, 0, 0],
      ...[56, 139, 253, 150],
      ...[29, 78, 216, 185],
      ...[76, 29, 149, 215],
      ...[100, 116, 139, 70],
    ]);
  });
});

describe('rain by place and minute', () => {
  const pictureOf = (id) => ({ id });
  let section;
  let rainAt;
  /** One level north of the equator, another one south of it. */
  const halves = (north, south) =>
    new Uint8Array(section.width * section.height)
      .fill(north, 0, (section.width * section.height) / 2)
      .fill(south, (section.width * section.height) / 2);
  beforeEach(() => {
    section = sectionFor({ south: -10, west: -10, north: 10, east: 10 });
    rainAt = rainFromPictures({
      section,
      pictureAt: (minute) =>
        minute < 600 ? pictureOf(minute < 300 ? 'night' : 'morning') : undefined,
      levels: new Map([
        ['morning', halves(LIGHT, DRY)],
        ['night', undefined],
      ]),
    });
  });
  const [NORTH, SOUTH] = [5, -5].map((lat) => ({ lat, lon: 0 }));

  it('is what the pixel says', () => {
    expect(rainAt(NORTH, 400)).toBe(true);
    expect(rainAt(SOUTH, 400)).toBe(false);
  });

  it('is unknown without a picture, beside it and where it has no data', () => {
    expect(rainAt(NORTH, 100)).toBe('unknown');
    expect(rainAt(NORTH, 700)).toBe('unknown');
    expect(rainAt({ lat: 5, lon: 20 }, 400)).toBe('unknown');
    const unknown = {
      section,
      pictureAt: pictureOf,
      levels: new Map([[1, halves(NO_DATA, HEAVY)]]),
    };
    expect(rainFromPictures(unknown)(NORTH, 1)).toBe('unknown');
    expect(rainFromPictures(unknown)(SOUTH, 1)).toBe(true);
  });
});
