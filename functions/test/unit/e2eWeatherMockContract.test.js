'use strict';

// The weather, rain pictures and closed roads of the static e2e suite against what the real services
// answered on 26 December 2026 (docs/reference/testing.md, "Weather") and what the API writes.

const { readFileSync } = require('node:fs');
const { resolve } = require('node:path');
const sharp = require('sharp');
const { checkDayClosures } = require('../../src/CheckClosures');
const { NOT_CHECKED, closureAnswer } = require('../../src/lib/closureAnswer');
const { newDayRouteDocument } = require('../../src/lib/dayRoute');
const { createRiderSlots } = require('../../src/lib/riderSlots');
const { dayRoutesOf } = require('../../src/lib/routeFingerprint');
const {
  fakeCollectionsContainer,
  fakeCollectionRoutesContainer,
} = require('../fakes/cosmosContainer');
const { signedInAs, fixedClock } = require('../fakes/collaborators');
const { jsonRequest } = require('../fakes/jsonRequest');
const { riderStores } = require('../fakes/riderStores');
const { stretchBetween } = require('../fixtures/stretches');
const { DAY_ROUTE } = require('../fixtures/trips');

const ANSWERS = resolve(__dirname, '../../../frontend/test/weatherAnswers');
const answered = (name) => readFileSync(resolve(ANSWERS, name));
const answeredJson = (name) => JSON.parse(answered(name));

const TODAY = '2090-06-01';
/** 08:00 in Paris. */
const NOW_MS = Date.parse('2090-06-01T06:00:00Z');
const HOURLY =
  'temperature_2m,apparent_temperature,precipitation,precipitation_probability,weather_code,' +
  'wind_gusts_10m,visibility,is_day';

let weather;
let rain;
let closures;
let trips;
beforeAll(async () => {
  weather = await import('../../../e2e/fixtures/weather-api.ts');
  rain = await import('../../../e2e/fixtures/rain-pictures.ts');
  closures = await import('../../../e2e/fixtures/closure-api.ts');
  trips = await import('../../../e2e/fixtures/trips.ts');
});

const forecastUrl = (changes = {}) =>
  `https://api.open-meteo.com/v1/forecast?${new URLSearchParams({
    ...{ latitude: '48.08', longitude: '7.36', timezone: 'auto' },
    ...{ forecast_days: '16', hourly: HOURLY, ...changes },
  })}`;
const forecast = (changes, wanted) => {
  const api = weather.createForecastApi({ today: TODAY });
  if (wanted) api.show(wanted);
  return api.answer(forecastUrl(changes));
};

/** Names and types, the values of a list all together. */
function shapeOf(value) {
  if (Array.isArray(value)) return [...new Set(value.map((one) => typeof one))].sort();
  if (value === null || typeof value !== 'object') return typeof value;
  return Object.fromEntries(Object.entries(value).map(([name, inner]) => [name, shapeOf(inner)]));
}
const missingOf = ({ hourly }) =>
  Object.entries(hourly).map(([field, values]) => [
    field,
    values.length,
    values.indexOf(null),
    values.filter((value) => value === null).length,
  ]);

describe('the forecast', () => {
  it('of one place is an object as the real one, with the same hours missing', () => {
    const real = answeredJson('one-place.json');
    const { status, body } = forecast();

    expect(status).toBe(200);
    expect(shapeOf(body)).toEqual(shapeOf(real));
    expect(body.hourly_units).toEqual(real.hourly_units);
    expect(missingOf(body)).toEqual(missingOf(real));
    expect(body.hourly.time[0]).toBe(`${TODAY}T00:00`);
    expect(real.hourly.time[0]).toBe('2026-12-26T00:00');
  });

  it('of several is a list, numbered from the second on', () => {
    const { body } = forecast({ latitude: '48.08,47.9', longitude: '7.36,7.1' });
    const namesOf = (answer) => Object.keys(answer).sort();

    expect(body.map(namesOf)).toEqual(answeredJson('two-places.json').map(namesOf));
    expect(body[1].location_id).toBe(answeredJson('two-places.json')[1].location_id);
  });

  it('refuses in the same words, and what the app must not send', () => {
    const { status, body } = forecast({ latitude: '48.0794' });

    expect(status).toBe(400);
    expect(shapeOf(body)).toEqual(shapeOf(answeredJson('refused.json')));
    expect(body.reason).toContain('two decimals');
    expect(forecast({ name: 'Vosges weekend' }).body.reason).toContain('too much');
    expect(forecast({ forecast_days: '7' }).status).toBe(400);
    expect(forecast({ timezone: 'UTC' }).status).toBe(400);
    expect(forecast({ hourly: 'rain' }).status).toBe(400);
  });

  it('has the weather that is wanted, by the hour before each entry', () => {
    const { hourly } = forecast(
      {},
      weather.rainBetween({ from: 11, to: 12, date: '2090-06-02' }),
    ).body;
    const wetHours = hourly.time.filter((_, index) => hourly.precipitation[index] > 0);
    const storm = forecast({}, weather.STORM).body.hourly;
    const frost = forecast({}, weather.FROST).body.hourly;
    const missing = forecast({}, weather.missingFrom('2090-06-03')).body.hourly;

    expect(wetHours).toEqual(['2090-06-02T12:00']);
    expect([Math.max(...storm.wind_gusts_10m), storm.weather_code[16]]).toEqual([78, 95]);
    expect([frost.temperature_2m[10], frost.weather_code[9]]).toEqual([-1, 73]);
    // Midnight ends the last hour of the day before.
    expect(missing.temperature_2m.slice(47, 50)).toEqual([
      expect.any(Number),
      expect.any(Number),
      null,
    ]);
  });

  it('breaks down and comes back', () => {
    const api = weather.createForecastApi({ today: TODAY });
    api.breakDown(429);
    expect(api.answer(forecastUrl()).status).toBe(429);
    api.repair();
    expect(api.answer(forecastUrl()).status).toBe(200);
    expect(api.asked()).toEqual([[{ lat: 48.08, lon: 7.36 }], [{ lat: 48.08, lon: 7.36 }]]);
  });
});

describe('the rain pictures', () => {
  const HOURLY_LAYER = 'dwd:Icon-eu_reg00625_fd_sl_TOTPREC01H';
  const pictureUrl = (changes = {}) =>
    `https://maps.dwd.de/geoserver/dwd/wms?${new URLSearchParams({
      ...{ service: 'WMS', version: '1.3.0', request: 'GetMap', layers: HOURLY_LAYER, styles: '' },
      ...{ crs: 'EPSG:3857', bbox: '667917,6026906,1057538,6524000', width: '40', height: '50' },
      ...{ format: 'image/png', transparent: 'true', time: '2090-06-02T10:00:00.000Z' },
      ...changes,
    })}`;
  /** Rain from 11:00 to 12:00 in Paris, which is the picture of 10:00 UTC. */
  const picture = (changes) => {
    const api = rain.createRainApi({ nowMs: () => NOW_MS });
    api.show(weather.rainBetween({ from: 11, to: 12 }));
    return api.answer(pictureUrl(changes));
  };
  async function coloursOf(png) {
    const pixels = await sharp(png).ensureAlpha().raw().toBuffer();
    const colours = Array.from({ length: pixels.length / 4 }, (_, index) =>
      pixels.subarray(index * 4, index * 4 + 4).join(','),
    );
    return new Set(colours);
  }

  it('have the colours of the real ones for rain, for none and for no data', async () => {
    const wet = await coloursOf(picture().body);
    const dry = await coloursOf(picture({ time: '2090-06-02T11:00:00.000Z' }).body);
    const radar = { layers: 'dwd:Niederschlagsradar', time: '2090-06-01T07:00:00.000Z' };
    const outside = await coloursOf(
      picture({ ...radar, bbox: '222639,6026906,333958,6524000' }).body,
    );

    expect([...wet]).toEqual(['192,192,192,255']);
    expect(await coloursOf(answered('icon-rain.png'))).toEqual(new Set([...wet, ...dry]));
    expect(dry).toEqual(await coloursOf(answered('icon-dry.png')));
    expect([...outside]).toEqual(['126,126,126,77']);
    expect(await coloursOf(answered('radar-edge.png'))).toContain('126,126,126,77');
  });

  it('show the rain in the section where it falls', async () => {
    const api = rain.createRainApi({ nowMs: () => NOW_MS });
    api.show(({ place }) => (place.lon < 7.75 ? { precipitation: 1 } : {}));
    const { data } = await sharp(api.answer(pictureUrl()).body)
      .raw()
      .toBuffer({ resolveWithObject: true });
    const alphaAt = (x) => data[x * 4 + 3];

    expect([alphaAt(0), alphaAt(15), alphaAt(24), alphaAt(39)]).toEqual([255, 255, 0, 0]);
  });

  it.each([
    ['a time between two steps', { time: '2090-06-02T10:30:00.000Z' }],
    ['a time past the newest run', { time: '2090-06-05T12:00:00.000Z' }],
    ['a run that is not there yet', { dim_reference_time: '2090-06-01T00:00:00.000Z' }],
    ['a layer that is not known', { layers: 'dwd:Something' }],
    ['a run by the wrong name', { reference_time: '2090-05-31T18:00:00.000Z' }],
    ['a picture that is too large', { width: '1024' }],
  ])('are XML for %s, as the real one', (_what, changes) => {
    const { contentType, body } = picture(changes);

    expect(contentType).toBe('text/xml');
    expect(body.toString()).toContain('<ServiceException code="InvalidDimensionValue"');
    expect(answered('no-picture.xml').toString()).toContain(
      '<ServiceException code="InvalidDimensionValue"',
    );
  });

  it('reach further with a run of noon, and back with an earlier one', () => {
    const typeOf = (changes) => picture(changes).contentType;
    const layers = 'dwd:Icon_reg025_fd_sl_TOTPREC03H';
    const late = { layers, time: '2090-06-06T12:00:00.000Z' };
    const early = { time: '2090-05-31T16:00:00.000Z' };

    expect(typeOf(late)).toBe('text/xml');
    expect(typeOf({ ...late, dim_reference_time: '2090-05-31T12:00:00.000Z' })).toBe('image/png');
    expect(typeOf(early)).toBe('text/xml');
    expect(typeOf({ ...early, dim_reference_time: '2090-05-31T12:00:00.000Z' })).toBe('image/png');
  });
});

describe('closed roads', () => {
  const always = { distanceKm: 47, durationSeconds: 4352 };
  const at = { lat: 46.5286, lon: 10.4531 };

  it('are answered in the words of the API', () => {
    const then = { distanceKm: 97.8, durationSeconds: 10_844 };

    expect(closures.PASS_CLOSED).toEqual(closureAnswer({ always, then, at }));
    expect(closures.NO_WAY_ROUND).toEqual(closureAnswer({ always, at }));
    expect(closures.NOT_CHECKED).toEqual(NOT_CHECKED);
  });

  /** The API's answer for a day of one of these trips, each with its routes, over a road that is open. */
  function handlerFor(stored) {
    const road = { ...stretchBetween({ fromKm: 5700, toKm: 5710 }), timeRestricted: true };
    const route = { ...DAY_ROUTE, hasTimeRestrictions: true, points: road.points };
    const owned = { userId: 'u1', schemaVersion: 3 };
    const collections = fakeCollectionsContainer(stored.map((trip) => ({ ...trip, ...owned })));
    const routes = fakeCollectionRoutesContainer(
      stored.flatMap((trip) =>
        dayRoutesOf(trip).map(({ routeId: fingerprint }) => {
          const key = { userId: 'u1', collectionId: trip.id, fingerprint };
          return newDayRouteDocument({ ...key, route, createdAt: fixedClock() });
        }),
      ),
    );
    return (collectionId, body) =>
      checkDayClosures(
        jsonRequest(async () => body, { params: { collectionId } }),
        {
          ...riderStores({}).collaborators,
          authenticate: signedInAs('u1'),
          collectionsContainer: () => collections,
          collectionRoutesContainer: () => routes,
          rateLimiter: { take: () => ({ allowed: true }) },
          planSlots: createRiderSlots(1),
          routing: { findRoutes: async () => [[{ stretches: [road] }]] },
          now: fixedClock,
        },
      );
  }

  it('are asked for as of the API, and refused as there', async () => {
    const { WEEKEND, TWELVE_DAYS, OVER_A_PASS } = trips;
    const stored = [WEEKEND, TWELVE_DAYS, OVER_A_PASS];
    const elsewhere = '99999999-9999-4999-8999-999999999999';
    const ask = handlerFor(stored);
    const mock = closures.createClosureApi({ trips: () => stored });

    const statuses = [];
    for (const [tripId, dayId] of [
      [OVER_A_PASS.id, OVER_A_PASS.days[0].id],
      [WEEKEND.id, WEEKEND.days[0].id],
      [elsewhere, WEEKEND.days[0].id],
      [TWELVE_DAYS.id, WEEKEND.days[0].id],
      [TWELVE_DAYS.id, TWELVE_DAYS.days[0].id],
    ]) {
      const { status, jsonBody } = await ask(tripId, { dayId });
      expect(mock.answer(tripId, { dayId })).toEqual({ status, body: jsonBody });
      statuses.push(status);
    }
    expect(statuses).toEqual([200, 200, 404, 404, 400]);
  });
});
