import { describe, it, expect, vi, afterEach } from 'vitest';
import fc from 'fast-check';
import { hideHome, homesOf } from '../src/lib/hideHome.js';

const KM_PER_DEGREE = 111.195;
const eastDegrees = (km, lat) => km / (KM_PER_DEGREE * Math.cos((lat * Math.PI) / 180));
const northDegrees = (km) => km / KM_PER_DEGREE;

/** Kilometres over the globe, by another formula than the code's. */
function kmBetween(one, other) {
  const [lat, otherLat] = [one[0], other[0]].map((degrees) => (degrees * Math.PI) / 180);
  const halfLat = (otherLat - lat) / 2;
  const halfLon = ((other[1] - one[1]) * Math.PI) / 360;
  const part = Math.sin(halfLat) ** 2 + Math.cos(lat) * Math.cos(otherLat) * Math.sin(halfLon) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(part));
}

const HOME = { lat: 48.137, lon: 11.575 };
const at = ({ lat, lon }, [eastKm, northKm]) => [
  lat + northDegrees(northKm),
  lon + eastDegrees(eastKm, lat),
];
const straight = (id, ...places) => ({ id, parts: [places.map((place) => at(HOME, place))] });

/** Finds the hidden circle: tiny lines all around the home, of which only those in it are gone. */
function hiddenCircle({ home, radiusKm, shift, homes = [home], fineness = 20 }) {
  const step = radiusKm / fineness;
  const reach = 1.5 * fineness;
  const offsets = Array.from({ length: 2 * reach + 1 }, (_, index) => (index - reach) * step);
  const places = offsets.flatMap((east) => offsets.map((north) => at(home, [east, north])));
  const lines = places.map(([lat, lon], index) => ({
    id: `${index}`,
    parts: [
      [
        [lat, lon],
        [lat + 1e-7, lon],
      ],
    ],
  }));
  const gone = hideHome({ lines, homes, radiusKm, shift }).lines.flatMap(({ parts }, index) =>
    parts.length === 0 ? [places[index]] : [],
  );
  const mean = (axis) => gone.reduce((sum, place) => sum + place[axis], 0) / gone.length;
  const centre = [mean(0), mean(1)];
  return {
    centre,
    offKm: kmBetween(centre, [home.lat, home.lon]),
    radiusKm: Math.max(...gone.map((place) => kmBetween(centre, place))),
    areaKm2: gone.length * step ** 2,
  };
}

describe('hideHome', () => {
  afterEach(() => vi.restoreAllMocks());

  it('hides a circle of the wished size that is not centred on the home', () => {
    const circle = hiddenCircle({ home: HOME, radiusKm: 5, shift: 0.7 });

    expect(circle.radiusKm).toBeGreaterThan(4.6);
    expect(circle.radiusKm).toBeLessThan(5.3);
    expect(circle.areaKm2 / (Math.PI * 25)).toBeCloseTo(1, 1);
    expect(circle.offKm).toBeGreaterThan(0.2);
  });

  it('puts the centre anywhere up to 0.4 of the radius away, in every direction', () => {
    const circles = Array.from({ length: 60 }, (_, index) => ({
      ...hiddenCircle({ home: HOME, radiusKm: 2, shift: index / 60, fineness: 8 }),
    }));
    const shares = circles.map(({ offKm }) => offKm / 2);
    const mean = shares.reduce((sum, share) => sum + share) / shares.length;
    const towards = new Set(
      circles.map(({ centre }) => `${centre[0] > HOME.lat} ${centre[1] > HOME.lon}`),
    );

    expect(Math.max(...shares)).toBeLessThan(0.41);
    expect(Math.max(...shares)).toBeGreaterThan(0.36);
    // Evenly over the area: on average two thirds of the way out.
    expect(mean).toBeGreaterThan(0.23);
    expect(mean).toBeLessThan(0.3);
    expect(towards.size).toBe(4);
  });

  it('hides the same circle for the same home every time, wherever at the door a ride starts', () => {
    const wish = { radiusKm: 1, shift: 0.42 };
    const [lat, lon] = at(HOME, [0.02, 0.02]);
    const first = hiddenCircle({ ...wish, home: HOME });
    const again = hiddenCircle({ ...wish, home: HOME, homes: [{ lat, lon }] });

    expect(kmBetween(first.centre, again.centre)).toBeLessThan(0.06);
  });

  // Two circles around one home would narrow down where it is.
  it('keeps the circle in place for rides that start a few metres apart, wherever the home lies', () => {
    // Four kilometres north-east, a hundred and forty metres at a time.
    const centres = Array.from({ length: 41 }, (_, index) => {
      const [lat, lon] = at(HOME, [index / 10, index / 10]);
      return hiddenCircle({ home: { lat, lon }, radiusKm: 5, shift: 0.42, fineness: 10 }).centre;
    });
    const steps = centres.slice(1).map((centre, index) => kmBetween(centre, centres[index]));
    expect(Math.max(...steps)).toBeLessThan(0.5);
  });

  // One known place would otherwise tell how far off the circle around the home is.
  it('moves the circle another way on another device, for another home and for another size', () => {
    const offset = ({ home = HOME, radiusKm = 1, shift = 0.42 }) => {
      const { centre } = hiddenCircle({ home, radiusKm, shift });
      return [(centre[0] - home.lat) / radiusKm, (centre[1] - home.lon) / radiusKm];
    };
    const offsets = [
      offset({}),
      offset({ shift: 0.43 }),
      offset({ radiusKm: 2 }),
      offset({ home: { ...HOME, lat: 48.337 } }),
      offset({ home: { ...HOME, lon: 11.975 } }),
    ];

    for (const [index, one] of offsets.entries()) {
      for (const other of offsets.slice(index + 1)) {
        expect(kmBetween(one, other)).toBeGreaterThan(0.03);
      }
    }
  });

  it('cuts a line that passes the home in two, even without a point near it', () => {
    const { lines } = hideHome({
      lines: [
        straight('sparse', [-50, 0], [50, 0], [60, 0]),
        straight('dense', [-20, 0], [-10, 0], [-0.5, 0], [0, 0], [0.5, 0], [10, 0], [20, 0]),
      ],
      homes: [HOME],
      radiusKm: 2,
      shift: 0.5,
    });

    // Only one point is left before the home, which draws no line.
    expect(lines[0].parts).toEqual([[at(HOME, [50, 0]), at(HOME, [60, 0])]]);
    expect(lines[1].parts).toEqual([
      [at(HOME, [-20, 0]), at(HOME, [-10, 0])],
      [at(HOME, [10, 0]), at(HOME, [20, 0])],
    ]);
  });

  it('hides every home: the start, the end, and one between', () => {
    const line = straight(
      'a',
      [0, 0],
      [5, 0],
      [10, 0],
      [15, 0],
      [20, 0],
      [25, 0],
      [30, 0],
      [35, 0],
      [40, 0],
    );
    const homes = [0, 20, 40].map((east) => {
      const [lat, lon] = at(HOME, [east, 0]);
      return { lat, lon };
    });

    const { lines } = hideHome({ lines: [line], homes, radiusKm: 2, shift: 0.1 });

    expect(lines[0].parts).toEqual([line.parts[0].slice(1, 4), line.parts[0].slice(5, 8)]);
  });

  it('leaves a line elsewhere as it is, with all it carries', () => {
    const far = { ...straight('far', [30, 0], [40, 0]), colour: '#1d4ed8' };

    const { lines, mostlyHiddenIds } = hideHome({
      lines: [far],
      homes: [HOME],
      radiusKm: 10,
      shift: 0.5,
    });

    expect(lines).toEqual([far]);
    expect(lines[0].parts[0]).toBe(far.parts[0]);
    expect(mostlyHiddenIds).toEqual([]);
  });

  it('hides nothing without a home', () => {
    const line = straight('a', [0, 0], [1, 0]);
    expect(hideHome({ lines: [line], homes: [], radiusKm: 5, shift: 0.5 })).toEqual({
      lines: [line],
      mostlyHiddenIds: [],
    });
  });

  it('names the lines of which less than a fifth is left', () => {
    // 10 km with a point every 100 m, from the home on.
    const ride = (id, km) =>
      straight(id, ...Array.from({ length: km * 10 + 1 }, (_, index) => [index / 10, 0]));
    const idsHidden = (radiusKm) =>
      hideHome({
        lines: [ride('short', 10), ride('long', 40), ride('gone', 1)],
        homes: [HOME],
        radiusKm,
        shift: 0.5,
      }).mostlyHiddenIds;

    expect(idsHidden(2)).toEqual(['gone']);
    expect(idsHidden(10)).toEqual(['short', 'gone']);
  });

  it('measures by length, not by the number of points', () => {
    // Many points at home, and one far away.
    const slowStart = straight(
      'a',
      [0, 0],
      [0.1, 0],
      [0.2, 0],
      [0.3, 0],
      [0.4, 0],
      [10, 0],
      [90, 0],
    );
    // The same the other way round, north to south: 12 of 100 km are left.
    const longHidden = straight('b', [0, 0], [0, -88], [0, -92], [0, -96], [0, -100]);

    const { mostlyHiddenIds } = hideHome({
      lines: [slowStart, longHidden],
      homes: [HOME],
      radiusKm: 2,
      shift: 0.5,
    });

    expect(mostlyHiddenIds).toEqual(['b']);
  });

  // The share is taken over all parts, hidden and shown.
  it('adds up the parts of a broken line', () => {
    const [near, middle, far] = [
      straight('', [0, 0], [0.5, 0]),
      straight('', [20, 0], [21, 0]),
      straight('', [30, 0], [30.5, 0]),
    ].map(({ parts }) => parts[0]);
    const { mostlyHiddenIds } = hideHome({
      lines: [{ id: 'a', parts: [near, middle, far] }],
      homes: [HOME],
      radiusKm: 2,
      shift: 0.5,
    });

    expect(mostlyHiddenIds).toEqual([]);
  });

  it('shows no line in a hidden circle, for any ride and any home', () => {
    const place = fc.tuple(
      fc.double({ min: -15, max: 15, noNaN: true }),
      fc.double({ min: -15, max: 15, noNaN: true }),
    );
    fc.assert(
      fc.property(
        fc.array(place, { minLength: 2, maxLength: 40 }),
        fc.double({ min: 0, max: 1, noNaN: true }),
        fc.constantFrom(1, 2, 5, 10),
        fc.double({ min: -60, max: 65, noNaN: true }),
        (offsets, shift, radiusKm, lat) => {
          const origin = { lat, lon: 11 };
          const line = { id: 'a', parts: [offsets.map((offset) => at(origin, offset))] };
          const homes = homesOf([line]);

          const { lines } = hideHome({ lines: [line], homes, radiusKm, shift });

          // Shifted by 0.4 of the radius at most, so 0.6 of it around the home are always hidden.
          const hiddenKm = radiusKm * 0.59 - 0.1;
          const shown = lines[0].parts.flatMap((part) =>
            part
              .slice(1)
              .flatMap((to, index) =>
                [0, 0.25, 0.5, 0.75, 1].map((share) =>
                  to.map((value, axis) => value + share * (part[index][axis] - value)),
                ),
              ),
          );
          const distances = homes.flatMap((home) =>
            shown.map((point) => kmBetween([home.lat, home.lon], point)),
          );
          expect(Math.min(...distances)).toBeGreaterThan(hiddenKm);
          expect(lines[0].parts.filter((part) => part.length < 2)).toEqual([]);
        },
      ),
    );
  });

  it('takes many rides from one door for one home', () => {
    const door = { ...HOME, lat: HOME.lat + 0.0002 };
    const wish = { home: HOME, radiusKm: 1, shift: 0.3 };

    expect(hiddenCircle({ ...wish, homes: [HOME, door] })).toEqual(
      hiddenCircle({ ...wish, homes: [door] }),
    );
    // A few houses on it is another one.
    const next = { ...HOME, lat: HOME.lat + 0.0008 };
    expect(hiddenCircle({ ...wish, homes: [HOME, next] }).areaKm2).toBeGreaterThan(
      hiddenCircle(wish).areaKm2,
    );
  });

  it('hides the home itself even without any distance around it', () => {
    const line = straight('a', [-1, 0], [0, 0], [1, 0], [2, 0]);
    const { lines } = hideHome({ lines: [line], homes: [HOME], radiusKm: 0, shift: 0.5 });
    expect(lines[0].parts).toEqual([line.parts[0].slice(2)]);
  });

  it('does not call a line hidden that has no length', () => {
    const lines = [{ id: 'empty', parts: [] }];
    expect(hideHome({ lines, homes: [HOME], radiusKm: 5, shift: 0.5 }).mostlyHiddenIds).toEqual([]);
  });

  it('hides the home on both sides of the date line, and nothing on the other side of the earth', () => {
    const home = { lat: -16.8, lon: 179.995 };
    const eastwards = Array.from({ length: 41 }, (_, index) => at(home, [index - 20, 0]));
    const over = eastwards.map(([lat, lon]) => [lat, lon > 180 ? lon - 360 : lon]);
    const opposite = [
      [-16.8, -0.1],
      [-16.8, 0.1],
    ];
    for (const [start, way] of [
      [home, over],
      [{ lat: home.lat, lon: -179.999 }, over],
      [home, over.slice(21)],
      [{ lat: home.lat, lon: -179.999 }, over.slice(0, 20)],
    ]) {
      const { lines } = hideHome({
        lines: [{ id: 'a', parts: [way, opposite] }],
        homes: [start],
        radiusKm: 5,
        shift: 0.3,
      });
      const shown = lines[0].parts.flat();
      const distances = shown.map((point) => kmBetween([start.lat, start.lon], point));
      expect(Math.min(...distances)).toBeGreaterThan(3);
      expect(shown.length).toBeGreaterThan(way.length - 14);
      expect(lines[0].parts.at(-1)).toEqual(opposite);
    }
  });

  it('counts the length over the date line, not around the earth', () => {
    // Two kilometres at the home, over the date line, and 111 elsewhere.
    const line = {
      id: 'a',
      parts: [
        [
          [0, 179.99],
          [0, -179.99],
        ],
        [
          [40, 0],
          [41, 0],
        ],
      ],
    };
    const homes = [{ lat: 0, lon: 180 }];
    expect(hideHome({ lines: [line], homes, radiusKm: 5, shift: 0.3 }).mostlyHiddenIds).toEqual([]);
  });

  // Browsers differ in the last digit of a sine, and an update may change it.
  it('hides the same circle when the browser rounds a sine another way', () => {
    const lines = [
      straight('a', ...Array.from({ length: 401 }, (_, index) => [index / 20 - 10, 0])),
    ];
    const wish = { lines, homes: [HOME], radiusKm: 5, shift: 0.3 };
    const before = hideHome(wish);
    const { sin } = Math;
    vi.spyOn(Math, 'sin').mockImplementation((angle) => sin(angle) * (1 + 2 ** -52));

    expect(hideHome(wish)).toEqual(before);
  });

  // Pictures of before and after an update of the app would otherwise be two circles to compare.
  it('hides the circle it has always hidden for this home and this device', () => {
    const cross = [
      straight('west to east', ...Array.from({ length: 201 }, (_, index) => [index / 10 - 10, 0])),
      straight(
        'south to north',
        ...Array.from({ length: 201 }, (_, index) => [0, index / 10 - 10]),
      ),
    ];
    const { lines } = hideHome({ lines: cross, homes: [HOME], radiusKm: 5, shift: 0.7 });
    expect(lines.map(({ parts }) => parts.map((part) => part.length))).toEqual([
      [34, 69],
      [44, 63],
    ]);
  });
});

describe('homesOf', () => {
  it('is where each line starts and ends, over all its parts', () => {
    const lines = [
      {
        id: 'a',
        parts: [
          [
            [1, 2],
            [3, 4],
          ],
          [
            [5, 6],
            [7, 8],
          ],
        ],
      },
      { id: 'empty', parts: [[]] },
      { id: 'b', parts: [[[9, 10]]] },
    ];

    expect(homesOf(lines)).toEqual([
      { lat: 1, lon: 2 },
      { lat: 7, lon: 8 },
      { lat: 9, lon: 10 },
      { lat: 9, lon: 10 },
    ]);
  });
});
