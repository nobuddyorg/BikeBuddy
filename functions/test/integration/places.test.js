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

let rider;

beforeAll(async () => {
  rider = (await connectHarness()).newUser();
});

const lookUp = (body) => rider.api.sendJson('/places/lookup', { method: 'POST', body });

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

  it('answers 503 with Retry-After while the place service is down', async () => {
    const response = await lookUp({ text: OUTAGE_TEXT, language: 'de' });

    expect(response.status).toBe(503);
    expect(response.headers.get('retry-after')).toBe('30');
    expect(await response.json()).toEqual({ error: 'errors.placesUnavailable' });
  });
});
