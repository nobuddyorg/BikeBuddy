import { describe, expect, it } from 'vitest';
import { holidayOn, holidaysOfDay } from '../src/lib/holidays.js';
import { HOLIDAY_TABLE } from '../src/lib/holidayTable.js';
import { DAY_IDS, STAY_IDS, TRIP_BODY } from './trips.js';

const TABLE = {
  reviewed: '2026-12-26',
  from: '1900-01-01',
  until: '2499-12-31',
  countries: {
    DE: { days: '01-01 E+1 05-01' },
    ES: { days: '05-01', regionsUntil: '2027-12-31', regions: { 'ES-AN': '02-28' } },
    FR: { days: '05-01', regions: { 'FR-67': '~E-2 12-26', 'FR-68': 'E-2 2027-07-05' } },
    XE: { days: 'E+0' },
  },
};
const on = (date, country, regions = []) => holidayOn({ date, country, regions }, TABLE);

describe('a public holiday', () => {
  it.each([
    ...['1900-04-15', '1954-04-18', '1981-04-19', '2000-04-23', '2008-03-23', '2011-04-24'],
    ...['2021-04-04', '2025-04-20', '2045-04-09', '2065-03-29'],
    ...['2027-03-28', '2028-04-16', '2029-04-01', '2038-04-25', '2049-04-18', '2076-04-19'],
    ...['2100-03-28', '2199-04-14', '2285-03-22', '2300-04-08', '2499-03-29'],
  ])('counts from Easter Sunday %s', (easter) => {
    expect(on(easter, 'XE')).toEqual({ kind: 'country' });
  });

  it('is on the same date each year, some days from Easter, or once', () => {
    expect(on('2028-05-01', 'DE')).toEqual({ kind: 'country' });
    expect(on('2028-05-02', 'DE')).toEqual({ kind: 'none' });
    expect(on('2028-04-17', 'DE')).toEqual({ kind: 'country' });
    expect(on('2028-04-14', 'FR', ['FR-68'])).toEqual({ kind: 'region', region: 'FR-68' });
    expect(on('2027-07-05', 'FR', ['FR-68'])).toEqual({ kind: 'region', region: 'FR-68' });
    expect(on('2028-07-05', 'FR', ['FR-68'])).toEqual({ kind: 'none' });
  });

  it('may be one of a region, or only of parts of it', () => {
    expect(on('2027-12-26', 'FR', ['FR-IDF', 'FR-67'])).toEqual({
      kind: 'region',
      region: 'FR-67',
    });
    expect(on('2027-03-26', 'FR', ['FR-67'])).toEqual({ kind: 'partly', region: 'FR-67' });
    expect(on('2027-12-26', 'FR')).toEqual({ kind: 'none' });
    expect(on('2027-12-26', 'DE', ['DE-BY'])).toEqual({ kind: 'none' });
    expect(holidayOn({ date: '2027-12-26', country: 'FR' }, TABLE)).toEqual({ kind: 'none' });
    // Everywhere counts more than in the region.
    expect(on('2027-05-01', 'FR', ['FR-67'])).toEqual({ kind: 'country' });
  });

  it('is unknown in a country or a year the table does not have', () => {
    expect(on('2027-06-17', 'IS')).toEqual({ kind: 'unknown' });
    const short = { ...TABLE, from: '2027-01-01', until: '2028-01-01' };
    const kindOn = (date) => holidayOn({ date, country: 'DE', regions: [] }, short).kind;
    expect(['2026-12-31', '2027-01-01', '2028-01-01', '2028-05-01'].map(kindOn)).toEqual([
      ...['unknown', 'country', 'country', 'unknown'],
    ]);
  });

  it('is unknown in a region whose days are not published yet, but not in its country', () => {
    expect(on('2027-02-28', 'ES', ['ES-AN'])).toEqual({ kind: 'region', region: 'ES-AN' });
    expect(on('2027-12-31', 'ES', ['ES-AN'])).toEqual({ kind: 'none' });
    expect(on('2028-02-28', 'ES', ['ES-AN'])).toEqual({ kind: 'unknown' });
    expect(on('2028-05-01', 'ES', ['ES-AN'])).toEqual({ kind: 'country' });
  });

  it('is looked up in the table of the app', () => {
    const inColmar = { country: 'FR', regions: ['FR-IDF', 'FR-68'] };
    const kindOn = (date) => holidayOn({ date, ...inColmar }, HOLIDAY_TABLE).kind;
    expect(['2027-03-26', '2027-03-29', '2027-07-14', '2027-12-26'].map(kindOn)).toEqual([
      ...['partly', 'country', 'country', 'region'],
    ]);
  });
});

const { d1, d2, d3, d4, d5, d6 } = DAY_IDS;
const area = (countryCode, ...regionCodes) => ({ countryCode, regionCodes });
const ALSACE = area('FR', 'FR-67');
const COLMAR = area('FR', 'FR-68');

/** The example with codes on its start, its stops and its hotels. */
function tripWith({ start, stops = {}, stays = {} }) {
  return {
    ...TRIP_BODY,
    start: { ...TRIP_BODY.start, ...start },
    days: TRIP_BODY.days.map((day) => ({
      ...day,
      stops: day.stops.map((stop, index) => ({ ...stop, ...stops[day.id]?.[index] })),
    })),
    stays: TRIP_BODY.stays.map((stay) => ({ ...stay, ...stays[stay.id] })),
  };
}
const foundOn = (trip, dayId, date) => holidaysOfDay({ trip, dayId, date }, TABLE);
const GOOD_FRIDAY = '2027-03-26';

describe('the holidays of a day', () => {
  it('are none where no place says in which country it is', () => {
    expect(foundOn(TRIP_BODY, d1, '2027-05-01')).toEqual([]);
  });

  it('are those of the start, the stops and the night', () => {
    const germany = { kind: 'country', country: 'DE', town: 'Frankfurt am Main' };
    expect(foundOn(tripWith({ start: area('DE') }), d1, '2027-05-01')).toEqual([germany]);
    expect(foundOn(tripWith({ start: area('DE') }), d6, '2027-05-01')).toEqual([germany]);
    expect(foundOn(tripWith({ start: area('DE') }), d2, '2027-05-01')).toEqual([]);

    const inTheMorning = tripWith({ stays: { [STAY_IDS.W]: ALSACE } });
    const atTheGate = { kind: 'partly', country: 'FR', town: 'Hotel at the Gate' };
    expect(foundOn(inTheMorning, d1, GOOD_FRIDAY)).toEqual([atTheGate]);
    expect(foundOn(inTheMorning, d2, GOOD_FRIDAY)).toEqual([atTheGate]);
    expect(foundOn(inTheMorning, d3, GOOD_FRIDAY)).toEqual([]);
  });

  it('are said once for each country, by the place where the most is closed', () => {
    const trip = tripWith({
      start: area('DE'),
      stops: { [d2]: [ALSACE, COLMAR], [d1]: [area('DE')] },
      stays: { [STAY_IDS.W]: ALSACE, [STAY_IDS.C]: COLMAR },
    });
    expect(foundOn(trip, d2, GOOD_FRIDAY)).toEqual([
      { kind: 'region', country: 'FR', town: 'Mont Sainte-Odile' },
    ]);
    expect(foundOn(trip, d3, GOOD_FRIDAY)).toEqual([
      { kind: 'region', country: 'FR', town: 'Hotel on the Canal' },
    ]);
    expect(foundOn(trip, d1, '2027-05-01')).toEqual([
      { kind: 'country', country: 'DE', town: 'Bad Dürkheim' },
      { kind: 'country', country: 'FR', town: 'Hotel at the Gate' },
    ]);
  });

  it('are said by the town of the night rather than by a road that is only ridden through', () => {
    const onTheWay = { ...ALSACE, name: 'D 319, Unterdorf', through: true };
    const night = tripWith({ stops: { [d2]: [onTheWay] }, stays: { [STAY_IDS.W]: ALSACE } });
    const nowhereElse = tripWith({ stops: { [d2]: [onTheWay] } });

    const townOf = (trip) => foundOn(trip, d2, GOOD_FRIDAY).map(({ town }) => town);
    expect(townOf(night)).toEqual(['Hotel at the Gate']);
    expect(townOf(nowhereElse)).toEqual(['D 319, Unterdorf']);
  });

  it('need a place with a name only where they are those of a region', () => {
    const nameless = (codes) => tripWith({ stops: { [d4]: [{ name: '', ...codes }] } });
    expect(foundOn(nameless(COLMAR), d4, GOOD_FRIDAY)).toEqual([]);
    expect(foundOn(nameless(COLMAR), d4, '2027-05-01')).toEqual([
      { kind: 'country', country: 'FR', town: '' },
    ]);
  });

  it('are looked for where the rider wakes up after a night ferry', () => {
    const wakeUpAt = { name: 'Harbour', lat: 43.1, lon: 5.9, ...area('DE') };
    const trip = tripWith({ stays: { [STAY_IDS.C]: { ...COLMAR, wakeUpAt } } });
    expect(foundOn(trip, d5, '2027-05-01')).toEqual([
      { kind: 'country', country: 'DE', town: 'Harbour' },
    ]);
  });

  it('are those of the place where a day ends without a hotel, and none of an open night', () => {
    const endingAt = (end) => ({
      ...TRIP_BODY,
      days: TRIP_BODY.days.map((day) => (day.id === d1 ? { ...day, end } : day)),
    });
    const inAlsace = { kind: 'place', name: 'Odern', lat: 47.9, lon: 7, ...COLMAR };
    const odern = { kind: 'region', country: 'FR', town: 'Odern' };
    expect(foundOn(endingAt(inAlsace), d1, GOOD_FRIDAY)).toEqual([odern]);
    expect(foundOn(endingAt(inAlsace), d2, GOOD_FRIDAY)).toEqual([odern]);
    expect(foundOn(endingAt({ kind: 'open' }), d1, GOOD_FRIDAY)).toEqual([]);
  });

  it('leave out where a skipped day would have led', () => {
    const trip = tripWith({ stays: { [STAY_IDS.W]: ALSACE } });
    const days = trip.days.map((day) => (day.id === d1 ? { ...day, skipped: true } : day));
    expect(foundOn({ ...trip, days }, d2, GOOD_FRIDAY)).toEqual([]);
  });
});
