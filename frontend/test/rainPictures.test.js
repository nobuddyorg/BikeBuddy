import fc from 'fast-check';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  inLoadingOrder,
  minuteOfDay,
  pictureFor,
  picturesOfDay,
  pictureUrl,
  summedUp,
  WORLD,
} from '../src/lib/rainPictures.js';
import { sectionFor } from '../src/lib/rainSection.js';

const HOUR_MS = 3_600_000;
const RADAR = 'dwd:Niederschlagsradar';
const HOURLY = 'dwd:Icon-eu_reg00625_fd_sl_TOTPREC01H';
const THREE_HOURS = 'dwd:Icon-eu_reg00625_fd_sl_TOTPREC03H';
const GLOBAL = 'dwd:Icon_reg025_fd_sl_TOTPREC03H';

/** Too far west for the radar. */
const BRITTANY = { south: 47, west: -5, north: 49, east: -2 };
const ALSACE = { south: 47.5, west: 6, north: 49, east: 9 };

const ms = (text) => Date.parse(`${text}Z`);
const NOW = ms('2026-12-26T02:30');
const short = (utcMs) => new Date(utcMs).toISOString().slice(5, 16);
const pictureAt = (time, { frame = BRITTANY, now = NOW } = {}) => {
  const picture = pictureFor({ utcMs: ms(time), nowMs: now, frame });
  return picture && { ...picture, time: short(picture.timeMs), run: short(picture.runMs ?? 0) };
};

describe('the picture of the forecast', () => {
  it('is the one of the next full hour, of a run that is nine hours old', () => {
    const picture = { layer: HOURLY, scale: 'hour', hours: 1, time: '12-26T12:00' };
    expect(pictureAt('2026-12-26T11:00')).toMatchObject({ ...picture, run: '12-25T12:00' });
    expect(pictureAt('2026-12-26T11:59')).toMatchObject(picture);
    expect(pictureAt('2026-12-26T12:00').time).toBe('12-26T13:00');
    const at9 = { now: ms('2026-12-26T09:00') };
    const before9 = { now: ms('2026-12-26T08:59') };
    expect(pictureAt('2026-12-26T11:00', at9).run).toBe('12-26T00:00');
    expect(pictureAt('2026-12-26T11:00', before9).run).toBe('12-25T18:00');
  });

  it('of an hour that is over comes from a run before it', () => {
    const now = { now: ms('2026-12-26T21:00') };
    expect(pictureAt('2026-12-26T04:30', now)).toMatchObject({
      time: '12-26T05:00',
      run: '12-26T00:00',
    });
    expect(pictureAt('2026-12-26T00:00', now).run).toBe('12-26T00:00');
    expect(pictureAt('2026-12-25T23:59', now).run).toBe('12-25T18:00');
  });

  it('gets coarser with the days, up to where there is none', () => {
    // The run of 12:00 on the 25th: 78, 120 and 180 hours.
    const layersAt = (times) => times.map((time) => pictureAt(time)?.layer);
    expect(layersAt(['2026-12-28T17:59', '2026-12-28T18:00'])).toEqual([HOURLY, THREE_HOURS]);
    expect(layersAt(['2026-12-30T11:59', '2026-12-30T12:00'])).toEqual([THREE_HOURS, GLOBAL]);
    expect(layersAt(['2027-01-01T23:59', '2027-01-02T00:00'])).toEqual([GLOBAL, undefined]);
    expect(pictureAt('2026-12-28T18:00')).toMatchObject({
      ...{ scale: 'threeHours', hours: 3, time: '12-28T21:00', run: '12-25T12:00' },
    });
  });

  it('of the whole world takes only every other run', () => {
    const now = ms('2026-12-26T04:00');
    expect(pictureAt('2026-12-26T06:30', { now, frame: WORLD })).toMatchObject({
      ...{ layer: GLOBAL, scale: 'threeHours', time: '12-26T09:00', run: '12-25T12:00' },
    });
    expect(pictureAt('2026-12-26T06:30', { now }).run).toBe('12-25T18:00');
  });

  it.each([
    ['north', { north: 70.6 }],
    ['south', { south: 29.4 }],
    ['west', { west: -23.6 }],
    ['east', { east: 62.6 }],
  ])('is global where the map goes further %s than Europe', (_, beyond) => {
    const europe = { south: 29.5, west: -23.5, north: 70.5, east: 62.5 };
    expect(pictureAt('2026-12-26T11:00', { frame: europe }).layer).toBe(HOURLY);
    expect(pictureAt('2026-12-26T11:00', { frame: { ...europe, ...beyond } }).layer).toBe(GLOBAL);
  });
});

describe('the radar', () => {
  const at = (time, now = '2026-12-26T02:38') => pictureAt(time, { frame: ALSACE, now: ms(now) });

  it('is taken from now on for an hour and three quarters, every quarter of an hour', () => {
    expect(at('2026-12-26T02:29').layer).toBe(HOURLY);
    expect(at('2026-12-26T02:30')).toEqual({
      id: `${RADAR} ${ms('2026-12-26T02:30')}`,
      ...{ layer: RADAR, scale: 'radar', hours: 0, timeMs: ms('2026-12-26T02:30') },
      ...{ time: '12-26T02:30', run: '01-01T00:00' },
    });
    expect(at('2026-12-26T02:44').time).toBe('12-26T02:30');
    expect(at('2026-12-26T04:29').layer).toBe(RADAR);
    expect(at('2026-12-26T04:30').layer).toBe(HOURLY);
    expect(at('2026-12-26T04:30', '2026-12-26T02:45').layer).toBe(RADAR);
  });

  it.each([
    ['north', { north: 55.9 }],
    ['south', { south: 45.9 }],
    ['west', { west: 3.9 }],
    ['east', { east: 16.7 }],
  ])('is not where the map goes further %s', (_, beyond) => {
    const covered = { south: 46, west: 4, north: 55.8, east: 16.6 };
    expect(pictureAt('2026-12-26T03:00', { frame: covered }).layer).toBe(RADAR);
    expect(pictureAt('2026-12-26T03:00', { frame: { ...covered, ...beyond } }).layer).toBe(HOURLY);
  });
});

describe('the pictures of a day', () => {
  const day = { date: '2026-12-27', utcOffsetMinutes: 60 };
  let byMinute;
  beforeEach(() => {
    byMinute = picturesOfDay({ ...day, nowMs: NOW, frame: BRITTANY });
  });

  it('are found by the clock of the place', () => {
    expect(short(byMinute(0).timeMs)).toBe('12-27T00:00');
    expect(short(byMinute(690).timeMs)).toBe('12-27T11:00');
    expect(short(byMinute(1440).timeMs)).toBe('12-28T00:00');
  });

  it('tell the minute it is now', () => {
    expect(minuteOfDay(day, ms('2026-12-27T10:30'))).toBe(690);
    expect(minuteOfDay(day, NOW)).toBe(210 - 1440);
  });

  it('are loaded each once, from the ride outwards', () => {
    const order = inLoadingOrder({
      pictureAt: byMinute,
      lastMinute: 1425,
      ride: { fromMinute: 600, toMinute: 700 },
    });
    const hours = order.map(({ timeMs }) => minuteOfDay(day, timeMs) / 60);
    expect(hours).toHaveLength(24);
    expect(hours.slice(0, 8)).toEqual([11, 12, 10, 13, 9, 14, 8, 15]);
    expect(hours.toSorted((one, other) => one - other)).toEqual(
      Array.from({ length: 24 }, (_, index) => index + 1),
    );
  });

  it('go on for a ride in the night', () => {
    const ride = { fromMinute: 1200, toMinute: 1430 };
    const order = inLoadingOrder({ pictureAt: byMinute, lastMinute: 1440, ride });
    expect(order).toHaveLength(25);
  });

  it('leave out what no picture reaches', () => {
    const late = { ...day, date: '2027-01-02' };
    const order = inLoadingOrder({
      pictureAt: picturesOfDay({ ...late, nowMs: NOW, frame: BRITTANY }),
      ...{ lastMinute: 1425, ride: { fromMinute: 600, toMinute: 700 } },
    });
    // Midnight there is 23:00 UTC, the run ends at 00:00.
    expect(order.map(({ timeMs }) => short(timeMs))).toEqual(['01-02T00:00']);
  });
});

describe('what a picture sums up', () => {
  const day = { date: '2027-06-04', utcOffsetMinutes: 120 };
  const until = Date.parse('2027-06-04T12:00:00Z');

  it('is the hours before its time, by the clock of the place', () => {
    expect(summedUp({ timeMs: until, hours: 3 }, day)).toEqual({ fromMinute: 660, toMinute: 840 });
    expect(summedUp({ timeMs: until, hours: 0 }, day)).toEqual({ fromMinute: 840, toMinute: 840 });
  });
});

describe('the rules of the service', () => {
  it('hold at any time, for any hour of the next days', () => {
    const { RUNS, STEPS, REACH } = {
      RUNS: { [HOURLY]: 6, [THREE_HOURS]: 6, [GLOBAL]: 12 },
      STEPS: { [HOURLY]: 1, [THREE_HOURS]: 3, [GLOBAL]: 3 },
      REACH: { [HOURLY]: 78, [THREE_HOURS]: 120, [GLOBAL]: 180 },
    };
    const isMultiple = (value, step) => value % (step * HOUR_MS) === 0;
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 366 * 24 * 60 }),
        fc.integer({ min: -24 * 60, max: 9 * 24 * 60 }),
        fc.constantFrom(ALSACE, BRITTANY, WORLD),
        (nowMinute, aheadMinutes, frame) => {
          const nowMs = NOW + nowMinute * 60_000;
          const utcMs = nowMs + aheadMinutes * 60_000;
          const picture = pictureFor({ utcMs, nowMs, frame });
          if (!picture) {
            expect(aheadMinutes).toBeGreaterThanOrEqual(156 * 60);
            return;
          }
          const { layer, timeMs, runMs } = picture;
          if (layer === RADAR) {
            expect(timeMs % (15 * 60_000)).toBe(0);
            expect(timeMs - nowMs).toBeLessThanOrEqual(105 * 60_000);
            expect(utcMs - timeMs).toBeLessThan(15 * 60_000);
            return;
          }
          const step = STEPS[layer] * HOUR_MS;
          expect(isMultiple(timeMs, STEPS[layer]) && isMultiple(runMs, RUNS[layer])).toBe(true);
          expect(timeMs - utcMs).toBeGreaterThan(0);
          expect(timeMs - utcMs).toBeLessThanOrEqual(step);
          expect(nowMs - runMs).toBeGreaterThanOrEqual(9 * HOUR_MS);
          expect(nowMs - runMs).toBeLessThan(48 * HOUR_MS);
          expect(timeMs - runMs).toBeGreaterThanOrEqual(step);
          expect(timeMs - runMs).toBeLessThanOrEqual(REACH[layer] * HOUR_MS);
        },
      ),
    );
  });
});

describe('the address of a picture', () => {
  let section;
  beforeEach(() => {
    section = sectionFor({ south: 47.5, west: 6, north: 49, east: 9 });
  });
  const queryOf = (picture) => {
    const url = new URL(pictureUrl(picture, section));
    expect(url.origin + url.pathname).toBe('https://maps.dwd.de/geoserver/dwd/wms');
    return Object.fromEntries(url.searchParams);
  };

  it('names the run of a forecast', () => {
    const { metres, width, height } = section;
    expect(queryOf(pictureAt('2026-12-26T11:00'))).toEqual({
      ...{ service: 'WMS', version: '1.3.0', request: 'GetMap', layers: HOURLY, styles: '' },
      ...{ crs: 'EPSG:3857', format: 'image/png', transparent: 'true' },
      bbox: [metres.minX, metres.minY, metres.maxX, metres.maxY].join(','),
      ...{ width: String(width), height: String(height) },
      time: '2026-12-26T12:00:00.000Z',
      dim_reference_time: '2026-12-25T12:00:00.000Z',
    });
  });

  it('names none for the radar', () => {
    const query = queryOf(pictureAt('2026-12-26T03:00', { frame: ALSACE }));
    expect(query).toMatchObject({ layers: RADAR, time: '2026-12-26T03:00:00.000Z' });
    expect(query).not.toHaveProperty('dim_reference_time');
  });
});
