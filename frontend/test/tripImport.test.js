import { describe, it, expect } from 'vitest';

import { readGpx } from '../src/lib/gpxText.js';
import { readItinerary } from '../src/lib/itineraryText.js';
import { placeChain } from '../src/lib/placeChain.js';
import {
  daysFromItinerary,
  daysFromPlans,
  lineDaysFromTracks,
  movableDaysFromTracks,
} from '../src/lib/tripImport.js';
import { ENGLISH_ANSWER, GERMAN_ANSWER } from './itineraryAnswers.js';
import { countingIds } from './smallTrip.js';

const context = (joined) => ({ newId: countingIds(), joined });
const TRIER = { name: 'Trier', lat: 49.757, lon: 6.641 };
const METZ = { name: 'Metz', lat: 49.12, lon: 6.177 };

describe('daysFromPlans', () => {
  const plan = (changes) => ({
    id: 'p',
    name: 'Out',
    stops: [TRIER, METZ],
    motorwayKm: 60,
    curvy: true,
    roundTrip: false,
    ...changes,
  });

  it('takes the way of a plan over', () => {
    const { days } = daysFromPlans([plan()], context());
    expect(days).toEqual([
      {
        id: expect.any(String),
        title: 'Out',
        note: '',
        stops: [],
        end: { kind: 'place', ...METZ },
        motorwayKm: 60,
        curvy: true,
      },
    ]);
  });

  it('leads a round trip back, with its motorway at both ends', () => {
    const { days } = daysFromPlans([plan({ roundTrip: true })], context());
    expect(days[0]).toMatchObject({ stops: [METZ], end: { kind: 'start' }, motorwayAt: 'both' });
  });
});

describe('daysFromItinerary', () => {
  it.each([
    ['English', ENGLISH_ANSWER],
    ['German', GERMAN_ANSWER],
  ])('makes a trip of the %s answer', (_, { text, places }) => {
    const { days } = readItinerary(text);
    const names = days.flatMap((day) => day.places);
    const chosen = placeChain(names.map((name) => places[name])).map(({ place }) => place);
    const trip = daysFromItinerary({ days, places: chosen }, context());
    expect(trip.start.name).toBe('Limburg an der Lahn');
    expect(trip.days).toHaveLength(6);
    expect(trip.days.map(({ stops }) => stops.length)).toEqual(
      days.map((day) => Math.max(0, day.places.length - 2)),
    );
    expect(trip.days.at(-1).end).toEqual({ kind: 'start' });
    const rest = days.findIndex(({ isRest }) => isRest);
    expect(trip.days[rest].end).toEqual(trip.days[rest - 1].end);
    expect([trip.ideas, trip.notices]).toEqual([[], []]);
  });

  it('goes on without a place the rider left out', () => {
    const days = [
      { title: 'One', places: ['a', 'b', 'c'], isRest: false },
      { title: '', places: ['c'], isRest: true },
    ];
    const read = daysFromItinerary({ days, places: [TRIER, undefined, METZ, METZ] }, context());
    expect(read.days).toMatchObject([
      { title: 'One', stops: [], end: { kind: 'place', ...METZ } },
      { stops: [], end: { kind: 'place', ...METZ } },
    ]);
  });
});

describe('days from tracks', () => {
  const trackAlong = (count, name = 'Day') => ({
    name,
    points: Array.from({ length: count }, (_, index) => [
      48 + index * 1e-3,
      8 + Math.sin(index / 5) * 0.1,
    ]),
    heights: Array.from({ length: count }, (_, index) => index % 1000),
    times: [],
  });

  it('calculates a movable one anew through at most seven points of it', () => {
    const track = trackAlong(200);
    const { start, days } = movableDaysFromTracks([track], context());
    expect(start).toEqual({ name: '', lat: 48, lon: 8 });
    expect(days[0].stops).toHaveLength(7);
    for (const { lat, lon, name, through } of days[0].stops) {
      expect(track.points).toContainEqual([lat, lon]);
      expect([name, through]).toEqual(['', true]);
    }
    const [lat, lon] = track.points.at(-1);
    expect(days[0]).toMatchObject({ title: 'Day', end: { kind: 'place', name: '', lat, lon } });
    expect(days[0]).not.toHaveProperty('lineId');
  });

  it('has room for a start that lies elsewhere', () => {
    const joined = { start: TRIER, reached: { place: TRIER, end: { kind: 'start' } } };
    const { days, ideas, notices } = movableDaysFromTracks([trackAlong(200)], context(joined));
    expect(days[0].stops).toHaveLength(8);
    expect(ideas).toEqual([]);
    expect(notices).toMatchObject([{ kind: 'startsElsewhere' }]);
  });

  it('keeps a line exactly', () => {
    const [track, flat] = [trackAlong(200, 'One'), { ...trackAlong(3, 'Two'), heights: [] }];
    const { days, lines, notices } = lineDaysFromTracks([track, flat], context());
    expect(lines).toEqual([
      { lineId: days[0].lineId, points: track.points, heights: track.heights },
      { lineId: days[1].lineId, points: flat.points, heights: [] },
    ]);
    expect(days[0].lineId).not.toBe(days[1].lineId);
    const [lat, lon] = track.points.at(-1);
    expect(days[0]).toMatchObject({ title: 'One', stops: [], end: { kind: 'place', lat, lon } });
    expect(notices).toMatchObject([{ kind: 'startsElsewhere', dayId: days[1].id }]);
  });

  it('keeps the shape of a line too long to be stored, and says so', () => {
    const track = trackAlong(5001);
    const { days, lines, notices } = lineDaysFromTracks([track], context());
    expect(lines[0].points).toHaveLength(5000);
    expect(lines[0].heights).toHaveLength(5000);
    const heightAt = new Map(track.points.map((point, index) => [point, track.heights[index]]));
    expect(lines[0].heights).toEqual(lines[0].points.map((point) => heightAt.get(point)));
    expect(notices).toEqual([{ kind: 'pointsLeftOut', dayId: days[0].id, kept: 5000, of: 5001 }]);
  });

  it('refuses more tracks than a trip has days with a route', () => {
    const tracks = Array(29).fill(trackAlong(3));
    expect(lineDaysFromTracks(tracks, context())).toEqual({ refused: 'tooManyDays' });
    expect(movableDaysFromTracks(tracks, context())).toEqual({ refused: 'tooManyDays' });
  });

  it('reads a file from its text to its days', () => {
    const points = ['49.757" lon="6.641', '49.5" lon="6.4', '49.12" lon="6.177'];
    const text = `<gpx><trk><name>A</name><trkseg>${points.map((point) => `<trkpt lat="${point}"/>`).join('')}</trkseg></trk></gpx>`;
    const { tracks } = readGpx(text);
    expect(movableDaysFromTracks(tracks, context()).days[0].stops).toHaveLength(1);
  });
});
