import { describe, it, expect } from 'vitest';

import { readGpx } from '../src/lib/gpxText.js';
import { readItinerary } from '../src/lib/itineraryText.js';
import { placeChain } from '../src/lib/placeChain.js';
import {
  daysFromItinerary,
  daysFromPlans,
  lineDaysFromTracks,
  movableDaysFromTracks,
  planAsLastDay,
} from '../src/lib/tripImport.js';
import { ENGLISH_ANSWER, GERMAN_ANSWER } from './itineraryAnswers.js';
import { countingIds, IDS, smallTrip } from './smallTrip.js';
import { applied } from './trips.setup.js';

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

  it('takes over what a plan avoids, and leaves the rest to the trip', () => {
    const settingsOf = (changes) => {
      const [day] = daysFromPlans([plan(changes)], context()).days;
      return [day.avoidTolls, day.avoidFerries];
    };

    expect(settingsOf({ avoidTolls: true, avoidFerries: false })).toEqual([true, undefined]);
    expect(settingsOf({ avoidTolls: false, avoidFerries: true })).toEqual([undefined, true]);
  });

  it('leads a round trip back, with its motorway at both ends', () => {
    const { days } = daysFromPlans([plan({ roundTrip: true })], context());
    expect(days[0]).toMatchObject({ stops: [METZ], end: { kind: 'start' }, motorwayAt: 'both' });
  });
});

describe('planAsLastDay', () => {
  const at = (lon) => ({ name: `At ${lon}`, lat: 48.079, lon });
  const plan = (...stops) => ({ id: 'p', name: 'Out', stops, motorwayKm: 0, curvy: false });
  const extended = (trip, added) => {
    const { operations, notices } = planAsLastDay(trip, { plan: added, newId: countingIds() });
    return { trip: operations.reduce(applied, trip), notices };
  };

  it('goes on from where the trip is by then', () => {
    const { trip, notices } = extended(smallTrip(), plan(TRIER, METZ));
    expect(trip.days).toHaveLength(5);
    expect(trip.days[4]).toMatchObject({
      title: 'Out',
      stops: [],
      end: { kind: 'place', ...METZ },
    });
    expect(notices).toEqual([]);
  });

  it('stands behind a skipped day, but starts at the last night that counts', () => {
    const days = smallTrip().days.slice(0, 3);
    const { trip, notices } = extended(smallTrip({ days }), plan(at(7.358), METZ));
    expect(trip.days.map(({ id }) => id).slice(0, 3)).toEqual([
      IDS.RIDE_OUT,
      IDS.REST,
      IDS.SKIPPED,
    ]);
    expect(trip.days[3]).toMatchObject({ stops: [], end: { kind: 'place', ...METZ } });
    expect(notices).toEqual([]);
  });

  it('tells of a gap, and keeps what the day has no room for as ideas', () => {
    const far = plan(at(9), ...Array.from({ length: 30 }, (_, index) => at(9 + index / 10)), METZ);
    const { trip, notices } = extended(smallTrip({ ideas: [] }), far);
    expect(notices.map(({ kind }) => kind)).toEqual(['startsElsewhere', 'stopsToIdeas']);
    expect(trip.ideas).toHaveLength(notices[1].count);
  });

  it('makes a hotel of the place where the trip ended', () => {
    const [first] = smallTrip().days;
    const days = [{ ...first, end: { kind: 'place', ...METZ } }];
    const { trip } = extended(smallTrip({ days, stays: [] }), plan(METZ, at(9)));
    expect(trip.stays).toMatchObject([{ ...METZ, status: 'idea' }]);
    expect(trip.days.map(({ end }) => end.kind)).toEqual(['stay', 'place']);
  });

  it('starts anywhere after an open night', () => {
    const [first] = smallTrip().days;
    const days = [{ ...first, end: { kind: 'open' } }];
    const { trip, notices } = extended(smallTrip({ days }), plan(at(9), METZ));
    expect(notices).toEqual([]);
    expect(trip.days[1].stops.map(({ name }) => name)).toEqual(['At 9']);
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
    expect(notices).toMatchObject([{ kind: 'lineStartsElsewhere', dayId: days[1].id }]);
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
