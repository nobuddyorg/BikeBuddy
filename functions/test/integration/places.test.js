'use strict';

const { connectHarness } = require('./harness');
const {
  FINDABLE_TEXT,
  FOREST_CENTRED_TEXT,
  UNKNOWN_TEXT,
  OUTAGE_TEXT,
  NAMED_POSITION,
  UNNAMED_POSITION,
} = require('./geocodingStub');
const { IN_THE_ALPS, TOO_BUSY_AT } = require('./overpassStub');

let rider;
let hurriedRider;

beforeAll(async () => {
  const harness = await connectHarness();
  rider = harness.newUser();
  hurriedRider = harness.newUser();
});

afterAll(async () => {
  await Promise.all([rider?.api.deleteAccount(), hurriedRider?.api.deleteAccount()]);
});

const lookUp = (body, { as = rider } = {}) =>
  as.api.sendJson('/places/lookup', { method: 'POST', body });

describe('POST /api/places/lookup', () => {
  it('finds a town once, at its settlement', async () => {
    const near = { lat: 50, lon: 9 };
    const response = await lookUp({ text: FINDABLE_TEXT, near, language: 'de' });

    expect(response.status).toBe(200);
    const { places } = await response.json();
    expect(places[0]).toEqual({
      name: 'Miltenberg',
      detail: 'Landkreis Miltenberg, Bayern, Deutschland',
      lat: 49.7017584,
      lon: 9.2559718,
    });
    expect(places.map(({ name }) => name)).toEqual(['Miltenberg', 'Landkreis Miltenberg']);
  });

  it('finds a town known only by its area at its town hall', async () => {
    const response = await lookUp({ text: FOREST_CENTRED_TEXT, language: 'de' });

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      places: [
        {
          name: 'Rüdesheim am Rhein',
          detail: 'Rheingau-Taunus-Kreis, Hessen, Deutschland',
          lat: 49.9789452,
          lon: 7.9238056,
        },
      ],
    });
  });

  it('names a tapped position and leaves it in place', async () => {
    const response = await lookUp({ at: NAMED_POSITION, language: 'de' });

    expect(response.status).toBe(200);
    expect((await response.json()).places).toMatchObject([
      { name: 'Am Thorwengert, Miltenberg', ...NAMED_POSITION },
    ]);
  });

  it('finds the hotels nearby, the nearest first, with what is known of them', async () => {
    const response = await lookUp({ stays: true, at: NAMED_POSITION, language: 'de' });

    expect(response.status).toBe(200);
    const { places } = await response.json();
    expect(places.map(({ name }) => name)).toEqual([
      'Hotel at the Bridge, Miltenberg',
      'Hotel on the Hill, Miltenberg',
    ]);
    expect(places[0]).toMatchObject({
      phone: '+49 000 000000',
      website: 'https://bridge.example/',
      checkInFromMinute: 900,
      checkInUntilMinute: 1230,
      checkOutUntilMinute: 660,
    });
  });

  it('names no town far from any', async () => {
    const response = await lookUp({ town: true, at: UNNAMED_POSITION, language: 'de' });

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ places: [] });
  });

  it('finds petrol stations, without a word on who asks', async () => {
    const response = await lookUp({ kind: 'fuel', at: IN_THE_ALPS });

    expect(response.status).toBe(200);
    const { places, isCut } = await response.json();
    expect(places).toHaveLength(4);
    expect(places[0]).toMatchObject({ kind: 'fuel', name: 'Hubrol', hours: '24/7' });
    expect(isCut).toBe(false);
  });

  it('answers 503 where the server ran out of time, and not that nothing is there', async () => {
    const response = await lookUp({ kind: 'fuel', at: TOO_BUSY_AT });

    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ error: 'errors.placesUnavailable' });
  });

  it.each([
    ['a text nobody knows', { text: UNKNOWN_TEXT, language: 'de' }],
    ['a position without a name', { at: UNNAMED_POSITION, language: 'de' }],
  ])('answers 200 with no places for %s', async (_label, body) => {
    const response = await lookUp(body);

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ places: [] });
  });

  it('answers 400 for a text of one character', async () => {
    const response = await lookUp({ text: ' M ', language: 'de' });

    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ error: 'errors.placeInvalid' });
  });

  // The host asks the place service once a second, so all but the first lookup have to wait.
  it('answers 429 for a lookup of a rider who already has two waiting', async () => {
    const texts = Array.from({ length: 5 }, (_, index) => `${UNKNOWN_TEXT} ${index}`);

    const responses = await Promise.all(
      texts.map((text) => lookUp({ text, language: 'de' }, { as: hurriedRider })),
    );

    const refused = responses.filter(({ status }) => status === 429);
    expect(refused.length).toBeGreaterThanOrEqual(2);
    for (const response of refused) {
      expect(response.headers.get('retry-after')).toBe('5');
      expect(await response.json()).toEqual({ error: 'errors.placeRateLimited' });
    }
    expect(responses.filter(({ status }) => status === 200).length).toBeGreaterThanOrEqual(2);
  });

  it('answers 503 with Retry-After while the place service is down', async () => {
    const response = await lookUp({ text: OUTAGE_TEXT, language: 'de' });

    expect(response.status).toBe(503);
    expect(response.headers.get('retry-after')).toBe('30');
    expect(await response.json()).toEqual({ error: 'errors.placesUnavailable' });
  });
});
