'use strict';

const { PlacesUnavailableError, createNominatimClient, placesSwitchedOff } = require('./nominatim');
const {
  MILTENBERG_SEARCH,
  RUEDESHEIM_AM_RHEIN_SEARCH,
  RUEDESHEIM_AM_RHEIN_TOWN_HALL,
  KOENIGSBOURG_SEARCH,
  AM_THORWENGERT,
  HOTELS_AROUND_MILTENBERG,
  NOTHING_THERE,
} = require('../../test/fixtures/nominatimAnswers');
const VILLAGE = require('../../test/fixtures/services/nominatim-town-village.json');
const COUNTY = require('../../test/fixtures/services/nominatim-town-county.json');
const WHOLE_COUNTRY = require('../../test/fixtures/services/nominatim-town-whole-country.json');
const AT_SEA = require('../../test/fixtures/services/nominatim-town-at-sea.json');

const URL_OF_SERVER = 'http://127.0.0.1:8003';
const USER_AGENT = 'BikeBuddy (+https://bikebuddy.example.org/)';
const T0 = Date.parse('2026-09-26T10:00:00Z');
const SEARCH = { text: 'Miltenberg', language: 'de' };
const TAPPED = { lat: 49.70312, lon: 9.26418 };
const LOOKUP = { at: TAPPED, language: 'de' };

const answering = (body, init) => async () => Response.json(body, init);
const searchFor = (index) => ({ ...SEARCH, text: `Neustadt ${index}` });

/** A clock that stands still but for `advance`; waits are recorded and over at once. */
function stoppedClock() {
  let time = T0;
  const waits = [];
  return {
    waits,
    advance: (milliseconds) => (time += milliseconds),
    now: () => time,
    wait: async (milliseconds) => {
      waits.push(milliseconds);
    },
  };
}

function setUp({ respond = answering(MILTENBERG_SEARCH) } = {}) {
  const fetchPlaces = vi.fn(respond);
  const clock = stoppedClock();
  const { now, wait } = clock;
  const warn = vi.fn();
  const client = createNominatimClient({
    url: URL_OF_SERVER,
    userAgent: USER_AGENT,
    fetchPlaces,
    now,
    wait,
    warn,
  });
  const sent = () => {
    const [address, init] = fetchPlaces.mock.lastCall;
    const url = new URL(address);
    return {
      endpoint: `${url.origin}${url.pathname}`,
      parameters: Object.fromEntries(url.searchParams),
      ...init,
    };
  };
  return { ...client, fetchPlaces, clock, sent, warn };
}

describe('the request to Nominatim', () => {
  it('searches for the text in the language of the rider', async () => {
    const { findPlaces, sent } = setUp();

    await findPlaces(SEARCH);

    expect(sent().endpoint).toBe('http://127.0.0.1:8003/search');
    expect(sent().parameters).toStrictEqual({
      format: 'jsonv2',
      addressdetails: '1',
      q: 'Miltenberg',
      limit: '10',
      extratags: '1',
      namedetails: '1',
      'accept-language': 'de',
    });
  });

  it('prefers the rough map area, longitude first', async () => {
    const { findPlaces, sent } = setUp();

    await findPlaces({ ...SEARCH, near: { lat: 49.7039, lon: 9.2644 } });

    expect(sent().parameters.viewbox).toBe('8.3,49.0,10.3,50.4');
    expect(sent().parameters).not.toHaveProperty('bounded');
  });

  it('asks for the street at a position, to about ten metres', async () => {
    const { findPlaces, sent } = setUp({ respond: answering(AM_THORWENGERT) });

    await findPlaces(LOOKUP);

    expect(sent().endpoint).toBe('http://127.0.0.1:8003/reverse');
    expect(sent().parameters).toStrictEqual({
      format: 'jsonv2',
      addressdetails: '1',
      lat: '49.7031',
      lon: '9.2642',
      zoom: '16',
      'accept-language': 'de',
    });
  });

  it('names the app and follows no redirect, which would send the search to another host', async () => {
    const { findPlaces, sent } = setUp();

    await findPlaces(SEARCH);

    expect(sent().headers).toStrictEqual({ 'User-Agent': USER_AGENT });
    expect(sent().redirect).toBe('error');
  });
});

describe('the answer from Nominatim', () => {
  it('is the places found', async () => {
    const { findPlaces } = setUp();

    const places = await findPlaces(SEARCH);

    expect(places.map(({ name }) => name)).toEqual(['Miltenberg', 'Landkreis Miltenberg']);
  });

  it('names a position but leaves it where the rider put it', async () => {
    const { findPlaces } = setUp({ respond: answering(AM_THORWENGERT) });

    expect(await findPlaces(LOOKUP)).toStrictEqual([
      {
        name: 'Am Thorwengert, Miltenberg',
        detail: 'Miltenberg-Nord, Landkreis Miltenberg, Bayern, Deutschland',
        ...TAPPED,
        countryCode: 'DE',
      },
    ]);
  });

  it('names a tapped castle without what only a search tells of it', async () => {
    const [castle] = KOENIGSBOURG_SEARCH;
    const reversed = { ...castle, namedetails: undefined };
    const { findPlaces } = setUp({ respond: answering(reversed) });

    expect(await findPlaces(LOOKUP)).toStrictEqual([
      {
        name: 'Hohkönigsburg, Orschweiler',
        detail: 'Unterelsass, Groß-Osten, Frankreich',
        ...TAPPED,
      },
    ]);
  });

  it('leaves out the area of a church, but not where it is all there is at a position', async () => {
    const [, parishes] = KOENIGSBOURG_SEARCH;

    expect(await setUp({ respond: answering([parishes]) }).findPlaces(SEARCH)).toEqual([]);
    expect(await setUp({ respond: answering(parishes) }).findPlaces(LOOKUP)).toMatchObject([
      { name: 'Communauté de paroisses du Haut-Kœnigsbourg, Kinzheim' },
    ]);
  });

  it('is empty when nothing is found', async () => {
    expect(await setUp({ respond: answering([]) }).findPlaces(SEARCH)).toEqual([]);
    expect(await setUp({ respond: answering(NOTHING_THERE) }).findPlaces(LOOKUP)).toEqual([]);
  });
});

describe('a town known only by the centre of its area', () => {
  const FOREST = { lat: 50.0293, lon: 7.8902 };
  const TOWN_HALL = { lat: 49.9789452, lon: 7.9238056 };
  const TOWN_SEARCH = { text: 'Rüdesheim am Rhein', language: 'de' };

  /** The town's area for its search, and what `respond` gives for its town hall. */
  function setUpTown(respond = answering(RUEDESHEIM_AM_RHEIN_TOWN_HALL)) {
    const client = setUp({ respond });
    client.fetchPlaces.mockImplementationOnce(answering(RUEDESHEIM_AM_RHEIN_SEARCH));
    return client;
  }

  it('is answered at its town hall, a second later', async () => {
    const { findPlaces, fetchPlaces, sent, clock } = setUpTown();

    expect(await findPlaces(TOWN_SEARCH)).toMatchObject([
      { name: 'Rüdesheim am Rhein', ...TOWN_HALL },
    ]);
    expect(sent().endpoint).toBe('http://127.0.0.1:8003/search');
    expect(sent().parameters).toStrictEqual({
      format: 'jsonv2',
      addressdetails: '1',
      q: '[amenity=townhall] Rüdesheim am Rhein',
      limit: '1',
    });
    expect(fetchPlaces).toHaveBeenCalledTimes(2);
    expect(clock.waits).toEqual([1000]);
  });

  it.each([
    ['at its town hall', RUEDESHEIM_AM_RHEIN_TOWN_HALL, TOWN_HALL],
    ['at its centre when it has none', [], FOREST],
  ])('is kept %s', async (_label, townHalls, position) => {
    const { findPlaces, fetchPlaces, warn } = setUpTown(answering(townHalls));

    await findPlaces(TOWN_SEARCH);

    expect(await findPlaces(TOWN_SEARCH)).toMatchObject([position]);
    expect(fetchPlaces).toHaveBeenCalledTimes(2);
    expect(warn).not.toHaveBeenCalled();
  });

  it.each([
    ['answered 502', async () => new Response('Rüdesheim', { status: 502 })],
    ['did not answer', async () => new Response('Rüdesheim is <not> JSON')],
    ['gave an unreadable answer', answering([null])],
  ])('stays at its centre, for now, when the service %s', async (reason, respond) => {
    const { findPlaces, fetchPlaces, warn } = setUpTown(respond);

    expect(await findPlaces(TOWN_SEARCH)).toMatchObject([FOREST]);
    expect(warn.mock.calls).toEqual([[`town hall not found: the place service ${reason}`]]);

    fetchPlaces.mockImplementationOnce(answering(RUEDESHEIM_AM_RHEIN_SEARCH));
    fetchPlaces.mockImplementationOnce(answering(RUEDESHEIM_AM_RHEIN_TOWN_HALL));
    expect(await findPlaces(TOWN_SEARCH)).toMatchObject([TOWN_HALL]);
    expect(fetchPlaces).toHaveBeenCalledTimes(4);
  });

  it('stays at its centre when the town hall would wait over five seconds', async () => {
    const { findPlaces, fetchPlaces, warn } = setUpTown(answering([]));

    const [places] = await Promise.all([
      findPlaces(TOWN_SEARCH),
      ...[1, 2, 3, 4, 5].map((index) => findPlaces(searchFor(index))),
    ]);

    expect(places).toMatchObject([FOREST]);
    expect(warn.mock.calls).toEqual([['town hall not found: too many lookups are waiting']]);
    expect(fetchPlaces).toHaveBeenCalledTimes(6);
  });

  it('hides no failure that is not the service itself', async () => {
    const broken = new TypeError('a bug');
    const { findPlaces } = createNominatimClient({
      url: URL_OF_SERVER,
      userAgent: USER_AGENT,
      fetchPlaces: answering(RUEDESHEIM_AM_RHEIN_SEARCH),
      now: () => T0,
      wait: async () => {
        throw broken;
      },
    });

    await expect(findPlaces(TOWN_SEARCH)).rejects.toBe(broken);
  });

  it('asks for no town hall to name a position', async () => {
    const { findPlaces, fetchPlaces } = setUpTown();

    expect(await findPlaces(LOOKUP)).toMatchObject([{ name: 'Rüdesheim am Rhein', ...TAPPED }]);
    expect(fetchPlaces).toHaveBeenCalledTimes(1);
  });

  it('warns on the console unless told otherwise', async () => {
    const consoleWarn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      const { findPlaces } = createNominatimClient({
        url: URL_OF_SERVER,
        userAgent: USER_AGENT,
        fetchPlaces: vi
          .fn(answering([null]))
          .mockImplementationOnce(answering(RUEDESHEIM_AM_RHEIN_SEARCH)),
        wait: async () => {},
      });
      await findPlaces(TOWN_SEARCH);
      expect(consoleWarn).toHaveBeenCalledTimes(1);
    } finally {
      consoleWarn.mockRestore();
    }
  });
});

describe('hotels nearby', () => {
  const STAYS = { ...LOOKUP, stays: true };
  const setUpHotels = (hotels = HOTELS_AROUND_MILTENBERG) => setUp({ respond: answering(hotels) });

  it('asks once, for hotels alone and only within about 10 km', async () => {
    const { findPlaces, fetchPlaces, sent } = setUpHotels();

    await findPlaces(STAYS);

    expect(fetchPlaces).toHaveBeenCalledTimes(1);
    expect(sent().endpoint).toBe('http://127.0.0.1:8003/search');
    expect(sent().parameters).toStrictEqual({
      format: 'jsonv2',
      addressdetails: '1',
      q: '[tourism=hotel]',
      limit: '40',
      extratags: '1',
      namedetails: '1',
      'accept-language': 'de',
      viewbox: '9.11,49.60,9.41,49.80',
      bounded: '1',
    });
  });

  it('answers the nearest first', async () => {
    const places = await setUpHotels().findPlaces(STAYS);

    expect(places.map(({ name }) => name)).toEqual([
      'Hotel at the Bridge, Miltenberg',
      'Hotel on the Hill, Miltenberg',
    ]);
    expect(places[0].phone).toBe('+49 000 000000');
  });

  it('asks once within a kilometre, and sorts what it kept for each rider anew', async () => {
    const [far, near] = HOTELS_AROUND_MILTENBERG;
    const { findPlaces, fetchPlaces } = setUpHotels([
      { ...near, name: 'South', lat: '49.695' },
      { ...far, name: 'North', lat: '49.705', lon: near.lon },
    ]);
    const nearestTo = async (lat) =>
      (await findPlaces({ ...STAYS, at: { lat, lon: 9.265 } }))[0].name;

    expect(await nearestTo(49.696)).toBe('South, Miltenberg');
    expect(await nearestTo(49.704)).toBe('North, Miltenberg');
    expect(fetchPlaces).toHaveBeenCalledTimes(1);
    await nearestTo(49.72);
    expect(fetchPlaces).toHaveBeenCalledTimes(2);
  });

  it('is empty where there are none', async () => {
    expect(await setUpHotels([]).findPlaces(STAYS)).toEqual([]);
  });
});

describe('the town at a position', () => {
  const near = (hit, latDegrees = 0) => ({
    at: { lat: Number(hit.lat) + latDegrees, lon: Number(hit.lon) },
    language: 'de',
    town: true,
  });

  it('asks for a town, without its streets', async () => {
    const { findPlaces, sent } = setUp({ respond: answering(VILLAGE) });

    await findPlaces({ town: true, at: { lat: 47.95, lon: 7.02 }, language: 'de' });

    expect(sent().endpoint).toBe('http://127.0.0.1:8003/reverse');
    expect(sent().parameters).toMatchObject({ lat: '47.95', lon: '7.02', zoom: '10' });
  });

  it.each([
    ['a village', VILLAGE, 'Odern', ['FR-68']],
    ['a town that is its own district', COUNTY, 'Baden-Baden', ['DE-BW']],
  ])('is %s where it lies itself, with its regions', async (_title, hit, name, regionCodes) => {
    const { findPlaces } = setUp({ respond: answering(hit) });

    const [town, ...others] = await findPlaces(near(hit, 0.05));

    expect(others).toEqual([]);
    expect(town).toStrictEqual({
      name,
      detail: expect.any(String),
      lat: Number(hit.lat),
      lon: Number(hit.lon),
      countryCode: hit.address.country_code.toUpperCase(),
      regionCodes,
    });
  });

  it('has up to six regions, each once, by their own fields only', async () => {
    const numbered = (count) =>
      Object.fromEntries(
        Array.from({ length: count }, (_, index) => [`ISO3166-2-lvl${index}`, `FR-1${index}`]),
      );
    const codesOf = async (fields) => {
      const address = { village: 'Odern', country_code: 'fr', postcode: 'FR-99', ...fields };
      const { findPlaces } = setUp({ respond: answering({ ...VILLAGE, address }) });
      const [town] = await findPlaces(near(VILLAGE));
      return town.regionCodes;
    };

    expect(await codesOf({ 'ISO3166-2-lvl4': 'FR-IDF', 'ISO3166-2-lvl6': 'FR-75C' })).toEqual([
      'FR-IDF',
      'FR-75C',
    ]);
    expect(await codesOf({ 'ISO3166-2-lvl4': 'FR-75', 'ISO3166-2-lvl6': 'FR-75' })).toEqual([
      'FR-75',
    ]);
    expect(await codesOf({ 'ISO3166-2-lvl4': 'France' })).toBeUndefined();
    expect(await codesOf(numbered(7))).toEqual(Object.values(numbered(6)));
  });

  it('is none further away than 10 km', async () => {
    const { findPlaces } = setUp({ respond: answering(VILLAGE) });

    expect(await findPlaces(near(VILLAGE, 0.0898))).toHaveLength(1);
    expect(await findPlaces(near(VILLAGE, 0.09))).toEqual([]);
  });

  it.each([
    ['a whole country', WHOLE_COUNTRY],
    ['the coast behind the sea', AT_SEA],
    ['no name at all', NOTHING_THERE],
  ])('is none where the answer is %s', async (_title, answer) => {
    const { findPlaces } = setUp({ respond: answering(answer) });

    expect(await findPlaces({ town: true, at: { lat: 43, lon: 6 }, language: 'de' })).toEqual([]);
  });

  it('is no street of the same position, which is kept apart', async () => {
    const { findPlaces, fetchPlaces } = setUp({ respond: answering(VILLAGE) });

    await findPlaces(near(VILLAGE));
    await findPlaces({ at: near(VILLAGE).at, language: 'de' });
    await findPlaces(near(VILLAGE));

    expect(fetchPlaces).toHaveBeenCalledTimes(2);
  });
});

describe('a failure of Nominatim', () => {
  const SECRET_SEARCH = { text: 'Home of Ada', near: TAPPED, language: 'de' };
  const failureOf = async (respond, lookup = SECRET_SEARCH) => {
    const failure = await setUp({ respond })
      .findPlaces(lookup)
      .catch((error) => error);
    expect(failure).toBeInstanceOf(PlacesUnavailableError);
    // Logs must not hold what a rider searched for, and a cause could quote it.
    expect(failure).not.toHaveProperty('cause');
    return failure.message;
  };

  it.each([400, 403, 429, 502])('says only that it answered %i', async (status) => {
    const quoting = async (url) => new Response(`<html>${url}</html>`, { status });

    expect(await failureOf(quoting)).toBe(`the place service answered ${status}`);
  });

  it.each([
    [
      'nothing listens there',
      async (url) => {
        throw new TypeError(`fetch failed: ${url}`);
      },
    ],
    ['the answer is not JSON', async () => new Response('Home of Ada is <not> JSON')],
  ])('says only that it did not answer when %s', async (_label, respond) => {
    expect(await failureOf(respond)).toBe('the place service did not answer');
    expect(await failureOf(respond, LOOKUP)).toBe('the place service did not answer');
  });

  it.each([
    ['a JSON null', null],
    ['a list without hits in it', [null]],
    ['a hit without its box', [{ ...AM_THORWENGERT, boundingbox: undefined }]],
  ])('says only that the answer was unreadable for %s', async (_label, body) => {
    const unreadable = 'the place service gave an unreadable answer';

    expect(await failureOf(answering(body))).toBe(unreadable);
    expect(await failureOf(answering(body), LOOKUP)).toBe(unreadable);
  });

  it('gives up after five seconds', async () => {
    const deadline = new AbortController();
    const timeout = vi.spyOn(AbortSignal, 'timeout').mockReturnValue(deadline.signal);
    try {
      const respond = (_url, { signal }) =>
        new Promise((_resolve, reject) => {
          signal.addEventListener('abort', () => reject(signal.reason));
          deadline.abort(new DOMException('timed out', 'TimeoutError'));
        });

      expect(await failureOf(respond)).toBe('the place service did not answer');
      expect(timeout).toHaveBeenCalledWith(5000);
    } finally {
      timeout.mockRestore();
    }
  });
});

describe('the answers kept', () => {
  it('asks once for the same search, however it is typed and whoever asks', async () => {
    const { findPlaces, fetchPlaces, clock } = setUp();

    const first = await findPlaces({ ...SEARCH, text: 'Rheingauer  Straße\tÖstrich' });
    const again = await findPlaces({ ...SEARCH, text: 'rheingauer straße östrich' });

    expect(again).toEqual(first);
    expect(fetchPlaces).toHaveBeenCalledTimes(1);
    expect(clock.waits).toEqual([]);
  });

  it('sends the text as it was typed', async () => {
    const { findPlaces, sent } = setUp();

    await findPlaces({ ...SEARCH, text: 'Rheingauer  Straße\tÖstrich' });

    expect(sent().parameters.q).toBe('Rheingauer Straße Östrich');
  });

  it('asks again for a word that is the same in capitals only', async () => {
    const { findPlaces, fetchPlaces } = setUp();

    await findPlaces({ ...SEARCH, text: 'Maße' });
    await findPlaces({ ...SEARCH, text: 'Masse' });

    expect(fetchPlaces).toHaveBeenCalledTimes(2);
  });

  it('asks once within the same rough map area and again in another', async () => {
    const { findPlaces, fetchPlaces } = setUp();

    await findPlaces({ ...SEARCH, near: { lat: 49.71, lon: 9.31 } });
    await findPlaces({ ...SEARCH, near: { lat: 49.74, lon: 9.29 } });
    expect(fetchPlaces).toHaveBeenCalledTimes(1);

    await findPlaces({ ...SEARCH, near: { lat: 49.8, lon: 9.3 } });
    await findPlaces(SEARCH);
    expect(fetchPlaces).toHaveBeenCalledTimes(3);
  });

  it('asks again in another language', async () => {
    const { findPlaces, fetchPlaces } = setUp();

    await findPlaces(SEARCH);
    await findPlaces({ ...SEARCH, language: 'en' });

    expect(fetchPlaces).toHaveBeenCalledTimes(2);
  });

  it('asks once for positions a few metres apart, each answered at its own', async () => {
    const { findPlaces, fetchPlaces } = setUp({ respond: answering(AM_THORWENGERT) });
    const beside = { lat: 49.70314, lon: 9.26421 };

    await findPlaces(LOOKUP);
    const [place] = await findPlaces({ ...LOOKUP, at: beside });

    expect(place).toMatchObject({ name: 'Am Thorwengert, Miltenberg', ...beside });
    expect(fetchPlaces).toHaveBeenCalledTimes(1);
    await findPlaces({ ...LOOKUP, at: { lat: 49.7033, lon: 9.2642 } });
    expect(fetchPlaces).toHaveBeenCalledTimes(2);
  });

  it('keeps an empty answer but no failure', async () => {
    const { findPlaces, fetchPlaces } = setUp({ respond: answering([]) });
    fetchPlaces.mockResolvedValueOnce(new Response('', { status: 502 }));

    await findPlaces(SEARCH).catch(() => {});
    await findPlaces(SEARCH);
    await findPlaces(SEARCH);

    expect(fetchPlaces).toHaveBeenCalledTimes(2);
  });

  it('forgets the answer unused for longest after 500', async () => {
    const { findPlaces, fetchPlaces, clock } = setUp();
    const search = async (index) => {
      clock.advance(1000);
      await findPlaces(searchFor(index));
    };
    for (let index = 0; index < 500; index++) await search(index);
    await search(0);
    expect(fetchPlaces).toHaveBeenCalledTimes(500);

    await search(500);
    await search(0);
    expect(fetchPlaces).toHaveBeenCalledTimes(501);

    await search(1);
    expect(fetchPlaces).toHaveBeenCalledTimes(502);
  });
});

describe('the pace of requests', () => {
  const searchesAtOnce = ({ findPlaces }, count) =>
    Promise.allSettled(Array.from({ length: count }, (_, index) => findPlaces(searchFor(index))));

  it('starts one request a second, searches and positions together', async () => {
    const { findPlaces, fetchPlaces, clock } = setUp();

    await Promise.all([findPlaces(SEARCH), findPlaces(LOOKUP), findPlaces(searchFor(1))]);

    expect(clock.waits).toEqual([1000, 2000]);
    expect(fetchPlaces).toHaveBeenCalledTimes(3);
  });

  it('waits only for what is left of the second', async () => {
    const { findPlaces, clock } = setUp();

    await findPlaces(searchFor(1));
    clock.advance(400);
    await findPlaces(searchFor(2));
    clock.advance(1600);
    await findPlaces(searchFor(3));

    expect(clock.waits).toEqual([600]);
  });

  it('sends nothing before its wait is over', async () => {
    const waits = [];
    const fetchPlaces = vi.fn(answering([]));
    const { findPlaces } = createNominatimClient({
      url: URL_OF_SERVER,
      userAgent: USER_AGENT,
      fetchPlaces,
      now: () => T0,
      wait: () => new Promise((resolve) => waits.push(resolve)),
    });
    await findPlaces(searchFor(1));

    const second = findPlaces(searchFor(2));
    await vi.waitFor(() => expect(waits).toHaveLength(1));
    expect(fetchPlaces).toHaveBeenCalledTimes(1);

    waits[0]();
    await second;
    expect(fetchPlaces).toHaveBeenCalledTimes(2);
  });

  it('refuses a lookup that would wait over five seconds, without sending it', async () => {
    const client = setUp();

    const outcomes = await searchesAtOnce(client, 7);

    expect(outcomes.slice(0, 6).every(({ status }) => status === 'fulfilled')).toBe(true);
    expect(client.clock.waits.at(-1)).toBe(5000);
    expect(outcomes[6].reason).toBeInstanceOf(PlacesUnavailableError);
    expect(outcomes[6].reason.message).toBe('too many lookups are waiting');
    expect(client.fetchPlaces).toHaveBeenCalledTimes(6);
  });

  it('gives a refused lookup no place in the queue', async () => {
    const client = setUp();
    await searchesAtOnce(client, 9);

    client.clock.advance(1000);
    await client.findPlaces(SEARCH);

    expect(client.clock.waits.at(-1)).toBe(5000);
    expect(client.fetchPlaces).toHaveBeenCalledTimes(7);
  });
});

describe('placesSwitchedOff', () => {
  it('is unavailable for every lookup', async () => {
    const failure = await placesSwitchedOff.findPlaces(SEARCH).catch((error) => error);

    expect(failure).toBeInstanceOf(PlacesUnavailableError);
    expect(failure.message).toBe('place search is switched off');
  });
});
