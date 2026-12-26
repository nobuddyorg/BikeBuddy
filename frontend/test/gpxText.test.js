import { describe, it, expect } from 'vitest';
import fc from 'fast-check';

import { readGpx } from '../src/lib/gpxText.js';

const point = (lat, lon, more = '') => `<trkpt lat="${lat}" lon="${lon}">${more}</trkpt>`;
const track = (content) => `<trk><trkseg>${content}</trkseg></trk>`;
const gpx = (content) => `<?xml version="1.0"?>\n<gpx version="1.1">${content}</gpx>`;
const TWO_POINTS = point(48, 8) + point(48.1, 8.1);
const only = (content) => readGpx(gpx(content)).tracks[0];

describe('readGpx', () => {
  it('reads tracks, their heights and times, and the waypoints', () => {
    const text = gpx(`
      <metadata><name>The Alps &amp; back</name><author><name>Nobody</name></author></metadata>
      <wpt lat="48.05" lon="8.05"><name>Pass</name><sym>Summit</sym></wpt>
      <trk><name>Day 1</name><extensions><name>Colour</name></extensions><trkseg>
        ${point(48.123456, 8.1, '<ele>100.6</ele><time>2026-06-01T08:00:00Z</time>')}
        ${point(48.2, 8.2, '<ele>-3</ele><time>2026-06-01T08:30:00Z</time>')}
      </trkseg></trk>`);
    expect(readGpx(text)).toEqual({
      name: 'The Alps & back',
      tracks: [
        {
          name: 'Day 1',
          points: [
            [48.12346, 8.1],
            [48.2, 8.2],
          ],
          heights: [101, -3],
          times: [Date.UTC(2026, 5, 1, 8), Date.UTC(2026, 5, 1, 8, 30)],
        },
      ],
      waypoints: [{ name: 'Pass', lat: 48.05, lon: 8.05 }],
      skippedPoints: 0,
      routesLeftOut: 0,
    });
  });

  it('makes one line of the pieces of a track, and several of several tracks', () => {
    const text = gpx(
      `<trk><trkseg>${TWO_POINTS}</trkseg><trkseg>${point(49, 9)}</trkseg></trk>${track(TWO_POINTS)}`,
    );
    expect(readGpx(text).tracks.map(({ points }) => points.length)).toEqual([3, 2]);
  });

  it('takes the routes only where there is no track, and counts them otherwise', () => {
    const route = `<rte><name>Plan</name><rtept lat="1" lon="2"/><rtept lat="3" lon="4"/></rte>`;
    expect(readGpx(gpx(route))).toMatchObject({
      tracks: [
        {
          name: 'Plan',
          points: [
            [1, 2],
            [3, 4],
          ],
          heights: [],
          times: [],
        },
      ],
      routesLeftOut: 0,
    });
    expect(readGpx(gpx(route + track(TWO_POINTS)))).toMatchObject({
      tracks: [{ name: '' }],
      routesLeftOut: 1,
    });
    expect(readGpx(gpx(route + track(point(1, 1)))).tracks[0].name).toBe('Plan');
  });

  it('fills a missing height with the one before it, or the first', () => {
    const heights = (...values) =>
      only(track(values.map((ele, index) => point(48, 8 + index, `<ele>${ele}</ele>`)).join('')))
        .heights;
    expect(heights('', 200, 'x', 300, 9001)).toEqual([200, 200, 200, 300, 300]);
    expect(heights(-500, 9000)).toEqual([-500, 9000]);
    expect(heights(-501, 9001)).toEqual([]);
  });

  it('knows times only where every point has one', () => {
    const time = '<time>2026-06-01T08:00:00Z</time>';
    expect(only(track(point(48, 8, time) + point(48, 9))).times).toEqual([]);
    expect(only(track(point(48, 8, time) + point(48, 9, time))).times).toHaveLength(2);
    const long = `<time>2026-06-01T08:00:00Z${'0'.repeat(30)}</time>`;
    expect(only(track(point(48, 8, time) + point(48, 9, long))).times).toEqual([]);
  });

  it('takes no other element for one of its own', () => {
    const odd = '<tracks>1</tracks><points>1</points><lat>1</lat><skippedPoints>1</skippedPoints>';
    const text = gpx(
      `<metadata>${odd}</metadata><trk>${odd}<trkseg>${point(1, 2, odd)}${point(3, 4)}</trkseg></trk>`,
    );
    expect(readGpx(text)).toMatchObject({
      tracks: [
        {
          points: [
            [1, 2],
            [3, 4],
          ],
        },
      ],
      skippedPoints: 0,
    });
  });

  it('counts points that are nowhere on earth', () => {
    const wrong = [
      '<trkpt lat="91" lon="8"/>',
      '<trkpt lat="48" lon="181"/>',
      '<trkpt lat="-90.1" lon="8"/>',
      '<trkpt lat="48" lon="-180.1"/>',
      '<trkpt lat="" lon="8"/>',
      '<trkpt lat=" " lon="8"/>',
      '<trkpt lon="8"/>',
      '<trkpt lat="48"/>',
      '<trkpt lat="x" lon="8"/>',
      '<trkpt platlat="48" lon="8"/>',
      '<trkpt lat="48" xlon="8"/>',
    ].join('');
    const poles = '<trkpt lat=\'90\' lon=\'180\'/><trkpt lon = "-180"\n lat = "-90"/>';
    const text = gpx(`${track(wrong + poles)}<wpt lat="100" lon="1"/>`);
    expect(readGpx(text)).toMatchObject({
      tracks: [
        {
          points: [
            [90, 180],
            [-90, -180],
          ],
        },
      ],
      waypoints: [],
      skippedPoints: 12,
    });
    expect(readGpx(gpx(`<wpt lat="1" lon="2"/>${track(TWO_POINTS)}`))).toMatchObject({
      name: '',
      waypoints: [{ name: '', lat: 1, lon: 2 }],
    });
    const loose = `<trkpt lat="1" lon="1"/><rtept lat="1" lon="1"/>${track(TWO_POINTS)}`;
    expect(readGpx(gpx(loose)).skippedPoints).toBe(2);
  });

  it('keeps a long name, and not a book', () => {
    const named = (length) =>
      `<trk><name>${'x'.repeat(length)}</name><trkseg>${TWO_POINTS}</trkseg></trk>`;
    expect(only(named(2000)).name).toHaveLength(2000);
    expect(only(named(2001)).name).toHaveLength(2000);
  });

  it('takes a name together from its parts', () => {
    const text = '<trk><name> A<![CDATA[ & ]]>B </name><trkseg>';
    expect(only(`${text}${TWO_POINTS}</trkseg></trk>`).name).toBe('A & B');
  });

  it.each([
    ['notGpx', '<kml><trk><trkseg/></trk></kml>'],
    ['notGpx', '<name>gpx</name>'],
    ['notGpx', 'Day 1: Trier > Metz'],
    ['notGpx', gpx(track(TWO_POINTS)).slice(0, -3)],
    ['notGpx', `<!DOCTYPE gpx>${gpx(track(TWO_POINTS))}`],
    ['noLine', gpx('')],
    ['noLine', gpx(track(point(48, 8)))],
    ['noLine', gpx('<wpt lat="1" lon="1"/><wpt lat="2" lon="2"/>')],
  ])('answers "%s"', (refused, text) => {
    expect(readGpx(text)).toEqual({ refused });
  });

  it('reads files as large as an upload, and none larger', () => {
    const file = gpx(track(TWO_POINTS));
    const most = 10 * 1024 * 1024;
    expect(readGpx(file.padEnd(most))).toHaveProperty('tracks');
    expect(readGpx(file.padEnd(most + 1))).toEqual({ refused: 'tooLarge' });
  });

  it('answers something for any text', () => {
    const piece = fc.constantFrom(
      '<gpx>',
      '</gpx>',
      '<trk>',
      '</trk>',
      '<trkseg>',
      '</trkseg>',
      '<name>',
      '</name>',
      '<ele>',
      '</ele>',
      '<trkpt lat="1" lon="1">',
      '</trkpt>',
      '<trkpt/>',
      '<wpt/>',
      '<metadata>',
      '</metadata>',
      '5',
      '&#0;',
      '<__proto__>',
      '</__proto__>',
      '<constructor/>',
    );
    fc.assert(
      fc.property(fc.array(fc.oneof(piece, fc.string())), (pieces) => {
        for (const text of [pieces.join(''), gpx(track(pieces.join('')))]) {
          const read = readGpx(text);
          expect('refused' in read || read.tracks.length > 0).toBe(true);
        }
      }),
    );
  });
});
