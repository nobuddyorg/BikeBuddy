'use strict';

const {
  PLACE_KINDS,
  toHits,
  toSearchHits,
  lacksSettlement,
  atTownHall,
  toPlaces,
} = require('./nominatimPlaces');
const {
  MILTENBERG_SEARCH,
  RUEDESHEIM_AM_RHEIN_SEARCH,
  RUEDESHEIM_AM_RHEIN_TOWN_HALL,
  RUEDESHEIM_SEARCH,
  FELDBERG_SEARCH,
  STREET_SEARCH,
  KOENIGSBOURG_SEARCH,
  AM_THORWENGERT,
  NOTHING_THERE,
} = require('../../test/fixtures/nominatimAnswers');

const placesFrom = (answer) => toPlaces(toHits(answer));
const placesFound = (answer) => toPlaces(toSearchHits(answer));

const boxAround = (lat, lon) => [lat - 0.1, lat + 0.1, lon - 0.1, lon + 0.1].map(String);

/** Each in a county of its own, so that no two read alike. */
const hitAt = (lat, lon, details = {}) => ({
  name: 'Neustadt',
  category: 'place',
  lat: String(lat),
  lon: String(lon),
  boundingbox: boxAround(lat, lon),
  address: { county: `County ${lat} ${lon}` },
  ...details,
});
const boundaryAt = (lat, lon, details = {}) =>
  hitAt(lat, lon, { category: 'boundary', addresstype: 'municipality', ...details });
/** A boundary that has the position of the town, village... it is linked to. */
const linkedAt = (lat, lon, linkedPlace, details = {}) =>
  boundaryAt(lat, lon, { extratags: { linked_place: linkedPlace }, ...details });

const positionsOf = (hits) => placesFrom(hits).map(({ lat, lon }) => [lat, lon]);
const nameOf = (hit) => placesFrom([hitAt(50, 8, hit)])[0].name;
const detailOf = (address, details = {}) =>
  placesFrom([hitAt(50, 8, { address, ...details })])[0].detail;
const kindOf = (hit) => placesFrom([hitAt(50, 8, hit)])[0].kind;

describe('a recorded kind of answer', () => {
  it('gives Miltenberg once, at the town rather than in the woods, before its county', () => {
    expect(placesFrom(MILTENBERG_SEARCH)).toStrictEqual([
      {
        name: 'Miltenberg',
        detail: 'Landkreis Miltenberg, Bayern, Deutschland',
        lat: 49.7017584,
        lon: 9.2559718,
      },
      { name: 'Landkreis Miltenberg', detail: 'Bayern, Deutschland', lat: 49.747, lon: 9.215 },
    ]);
  });

  it('gives each Rüdesheim once and tells them apart by their detail', () => {
    expect(placesFrom(RUEDESHEIM_SEARCH)).toStrictEqual([
      {
        name: 'Rüdesheim',
        detail: 'Landkreis Bad Kreuznach, Rheinland-Pfalz, Deutschland',
        lat: 49.848,
        lon: 7.808,
      },
      {
        name: 'Rüdesheim, Euskirchen',
        detail: 'Kreis Euskirchen, Nordrhein-Westfalen, Deutschland',
        lat: 50.64,
        lon: 6.8,
      },
    ]);
  });

  it('keeps a mountain beside the municipality of the same name', () => {
    expect(positionsOf(FELDBERG_SEARCH)).toEqual([
      [47.874, 8.004],
      [47.859, 8.037],
    ]);
  });

  it('keeps two streets of one name, each with its town', () => {
    expect(placesFrom(STREET_SEARCH).map(({ name, detail }) => [name, detail])).toEqual([
      ['Rheingauer Straße, Eltville am Rhein', 'Rheingau-Taunus-Kreis, Hessen, Deutschland'],
      ['Rheingauer Straße, Wiesbaden', 'Rheingauviertel, Hessen, Deutschland'],
    ]);
  });

  it('says that the Hohkönigsburg is a castle and what it is called on the spot', () => {
    expect(placesFound(KOENIGSBOURG_SEARCH)).toStrictEqual([
      {
        name: 'Hohkönigsburg, Orschweiler',
        detail: 'Château du Haut-Kœnigsbourg, Unterelsass, Groß-Osten, Frankreich',
        kind: 'castle',
        lat: 48.249382,
        lon: 7.3439412,
      },
      {
        name: 'Rue du Haut-Kœnigsbourg, Colmar',
        detail: 'Oberelsass, Groß-Osten, Frankreich',
        lat: 48.0866224,
        lon: 7.3615707,
      },
      {
        name: 'Route du Haut-Kœnigsbourg, Schlettstadt',
        detail: 'Unterelsass, Groß-Osten, Frankreich',
        lat: 48.2523115,
        lon: 7.431258,
      },
    ]);
  });

  it('names a position by its street and town', () => {
    expect(placesFrom([AM_THORWENGERT])).toStrictEqual([
      {
        name: 'Am Thorwengert, Miltenberg',
        detail: 'Miltenberg-Nord, Landkreis Miltenberg, Bayern, Deutschland',
        lat: 49.7033541,
        lon: 9.2646379,
        countryCode: 'DE',
      },
    ]);
  });

  it('is empty where nothing was found', () => {
    expect(placesFrom([])).toEqual([]);
    expect(placesFrom([NOTHING_THERE])).toEqual([]);
  });
});

describe('a town that comes as its area and as a settlement', () => {
  // Recorded names and positions.
  it.each([
    ['Eltville am Rhein', [50.0220051, 8.1044149], 'Eltville', [50.0274688, 8.1189627], 'town'],
    ['Gersfeld (Rhön)', [50.4497667, 9.8943709], 'Gersfeld', [50.4505588, 9.9194269], 'village'],
    ['Lindenfels', [49.7051422, 8.7743264], 'Lindenfels', [49.6840535, 8.7805949], 'town'],
    ['Michelstadt', [49.68841, 9.05647], 'Michelstadt', [49.6786842, 9.0040963], 'town'],
    ['Lorch', [50.0827, 7.8524], 'Lorch (Rhein)', [50.0437716, 7.8041041], 'town'],
  ])('gives %s once, at its settlement', (name, centre, settlementName, position, linkedPlace) => {
    const boundary = boundaryAt(...centre, {
      name,
      address: { county: 'The county' },
      extratags: { linked_place: 'municipality' },
    });
    const settlement = linkedAt(...position, linkedPlace, { name: settlementName });

    const [lat, lon] = position;
    expect(placesFrom([boundary, settlement])).toEqual([{ name, detail: 'The county', lat, lon }]);
  });

  it.each(['city', 'town', 'village', 'suburb', 'hamlet'])(
    'takes the position of a boundary linked to a %s',
    (linkedPlace) => {
      expect(positionsOf([boundaryAt(50, 8), linkedAt(50.05, 8.05, linkedPlace)])).toEqual([
        [50.05, 8.05],
      ]);
    },
  );

  it.each([
    ['a municipality', { linked_place: 'municipality' }],
    ['nothing', {}],
  ])('does not take that of a boundary linked to %s', (_label, extratags) => {
    expect(positionsOf([boundaryAt(50, 8), boundaryAt(50.05, 8.05, { extratags })])).toEqual([
      [50, 8],
    ]);
  });

  it('leaves a boundary linked to a town where it is', () => {
    expect(positionsOf([linkedAt(50, 8, 'town'), hitAt(50.05, 8.05)])).toEqual([[50, 8]]);
    expect(positionsOf([linkedAt(50, 8, 'town'), linkedAt(50.05, 8.05, 'suburb')])).toEqual([
      [50, 8],
    ]);
  });

  it('takes the best of two settlements and keeps the other', () => {
    expect(positionsOf([boundaryAt(50, 8), hitAt(50.05, 8.05), hitAt(50.02, 8.02)])).toEqual([
      [50.05, 8.05],
      [50.02, 8.02],
    ]);
  });

  it('prefers the area with a settlement to an overlapping one without, at the better rank', () => {
    const suburb = boundaryAt(50.15, 8);
    const elsewhere = hitAt(60, 20, { name: 'Elsewhere' });

    expect(positionsOf([suburb, elsewhere, boundaryAt(50, 8), hitAt(49.95, 8)])).toEqual([
      [49.95, 8],
      [60, 20],
    ]);
  });
});

describe('merging a boundary with its settlement', () => {
  const BOUNDARY = boundaryAt(50, 8);
  const OTHER = hitAt(60, 20, { name: 'Elsewhere' });

  it('gives the settlement the better rank of the two', () => {
    const settlement = hitAt(50.05, 8.05);

    expect(positionsOf([BOUNDARY, OTHER, settlement])).toEqual([
      [50.05, 8.05],
      [60, 20],
    ]);
    expect(positionsOf([settlement, OTHER, BOUNDARY])).toEqual([
      [50.05, 8.05],
      [60, 20],
    ]);
  });

  it.each([
    ['south', 49.9, 8],
    ['north', 50.1, 8],
    ['west', 50, 7.9],
    ['east', 50, 8.1],
  ])('takes a settlement on the %s edge of the box as inside', (_side, lat, lon) => {
    const boundary = boundaryAt(50, 8, { boundingbox: ['49.9', '50.1', '7.9', '8.1'] });

    expect(positionsOf([boundary, hitAt(lat, lon)])).toEqual([[lat, lon]]);
  });

  it.each([
    ['south', 49.8, 8],
    ['north', 50.2, 8],
    ['west', 50, 7.8],
    ['east', 50, 8.2],
  ])('keeps both when the settlement lies %s of the box', (_side, lat, lon) => {
    expect(positionsOf([BOUNDARY, hitAt(lat, lon)])).toEqual([
      [50, 8],
      [lat, lon],
    ]);
  });

  it.each([
    ['Altstadt', 'Neustadt'],
    ['Neustadt', 'Neustadt-Glewe'],
    ['Neustadt Nord', 'Neustadt'],
    ['Neustadt', 'Bad Neustadt'],
  ])('keeps %s beside the area of %s', (settlementName, boundaryName) => {
    const boundary = boundaryAt(50, 8, { name: boundaryName });

    expect(placesFrom([boundary, hitAt(50, 8, { name: settlementName })])).toHaveLength(2);
  });

  it.each([
    ['York', 'York County'],
    ['Lorch (Rhein)', 'Lorch'],
  ])('keeps %s beside %s when that is no town', (settlementName, boundaryName) => {
    const county = boundaryAt(50, 8, { name: boundaryName, addresstype: 'county' });
    const answer = [linkedAt(50.05, 8.05, 'city', { name: settlementName }), county];

    expect(placesFrom(answer).map(({ name }) => name)).toEqual([settlementName, boundaryName]);
  });

  it('merges an area of another kind with the settlement of the same name', () => {
    expect(positionsOf([boundaryAt(50, 8, { addresstype: 'suburb' }), hitAt(50.05, 8.05)])).toEqual(
      [[50.05, 8.05]],
    );
  });

  it('keeps two settlements of one name side by side', () => {
    expect(placesFrom([hitAt(50, 8), hitAt(50.05, 8.05)])).toHaveLength(2);
  });
});

describe('merging boundaries of one name', () => {
  const FIRST = boundaryAt(50, 8);

  it.each([
    ['inside each other', 50.02, 8.02],
    ['overlapping to the south-west', 49.85, 7.85],
    ['overlapping to the north-east', 50.15, 8.15],
  ])('keeps the first of two %s', (_label, lat, lon) => {
    expect(positionsOf([FIRST, boundaryAt(lat, lon)])).toEqual([[50, 8]]);
  });

  it.each([
    ['south', '49.8', '49.9', '7.9', '8.1'],
    ['north', '50.1', '50.2', '7.9', '8.1'],
    ['west', '49.9', '50.1', '7.8', '7.9'],
    ['east', '49.9', '50.1', '8.1', '8.2'],
  ])('takes two that touch in the %s as overlapping', (_side, ...boundingbox) => {
    const first = boundaryAt(50, 8, { boundingbox: ['49.9', '50.1', '7.9', '8.1'] });

    expect(placesFrom([first, boundaryAt(40, 0, { boundingbox })])).toHaveLength(1);
  });

  it.each([
    ['south', 49.7, 8],
    ['north', 50.3, 8],
    ['west', 50, 7.7],
    ['east', 50, 8.3],
  ])('keeps one that lies further %s', (_side, lat, lon) => {
    expect(placesFrom([FIRST, boundaryAt(lat, lon)])).toHaveLength(2);
  });

  it('keeps overlapping boundaries of different names', () => {
    expect(placesFrom([FIRST, boundaryAt(50, 8, { name: 'Landkreis Neustadt' })])).toHaveLength(2);
  });

  it('compares with the boundaries kept, not with those dropped', () => {
    const dropped = boundaryAt(50.15, 8);
    const beyond = boundaryAt(50.3, 8);

    expect(positionsOf([FIRST, dropped, beyond])).toEqual([
      [50, 8],
      [50.3, 8],
    ]);
  });
});

describe('the text of a place', () => {
  it.each([
    ['the city', { city: 'Mainz', town: 'Worms', village: 'Bodenheim', municipality: 'Alzey' }],
    ['else the town', { town: 'Mainz', village: 'Bodenheim', municipality: 'Alzey' }],
    ['else the village', { village: 'Mainz', municipality: 'Alzey' }],
    ['else the municipality', { municipality: 'Mainz' }],
  ])('names %s after its own name', (_label, address) => {
    expect(nameOf({ name: 'Am Markt', address })).toBe('Am Markt, Mainz');
  });

  it('is the own name alone without a locality', () => {
    expect(nameOf({ name: 'Zugspitze' })).toBe('Zugspitze');
  });

  it('names a house, which has no name, by its street and number', () => {
    const address = { road: 'Hauptstraße', house_number: '5', town: 'Miltenberg' };

    expect(nameOf({ name: '', address })).toBe('Hauptstraße 5, Miltenberg');
  });

  it('lists suburb, county, state and country without what the name says or a repeat', () => {
    expect(
      detailOf({ suburb: 'Mitte', city: 'Berlin', state: 'Berlin', country: 'Deutschland' }),
    ).toBe('Mitte, Deutschland');
    expect(detailOf({ suburb: 'Neustadt', county: 'Hessen', state: 'Hessen' })).toBe('Hessen');
    expect(detailOf({})).toBe('');
  });

  it('cuts both to 200 characters', () => {
    const [place] = placesFrom([
      hitAt(50, 8, { name: 'n'.repeat(201), address: { county: 'c'.repeat(201) } }),
    ]);

    expect(place.name).toBe('n'.repeat(200));
    expect(place.detail).toBe('c'.repeat(200));
  });
});

describe('the street in the detail', () => {
  const HOUSE = { road: 'Hauptstraße', house_number: '5', suburb: 'Mitte' };

  it('comes before the suburb, with the number where there is one', () => {
    expect(detailOf(HOUSE)).toBe('Hauptstraße 5, Mitte');
    expect(detailOf({ ...HOUSE, house_number: undefined })).toBe('Hauptstraße, Mitte');
  });

  it('is left out where it is the name shown', () => {
    expect(detailOf(HOUSE, { name: '' })).toBe('Mitte');
    expect(detailOf({ ...HOUSE, house_number: undefined }, { name: 'Hauptstraße' })).toBe('Mitte');
  });
});

describe('the local name in the detail', () => {
  const localNameIn = (namedetails, hit = {}) =>
    detailOf({ state: 'Bayern' }, { namedetails, ...hit });

  it('comes first', () => {
    expect(localNameIn({ name: 'Bad Neustadt' })).toBe('Bad Neustadt, Bayern');
  });

  it.each([
    ['is the name shown', { name: 'Neustadt' }],
    ['has no Latin letter', { name: '富士山' }],
    ['is missing beside a road number', { ref: 'B 3' }],
    ['is missing', null],
  ])('is left out when it %s', (_label, namedetails) => {
    expect(localNameIn(namedetails)).toBe('Bayern');
  });

  it('is left out for a house, which has none', () => {
    const address = { road: 'Hauptstraße', house_number: '5', state: 'Bayern' };

    expect(detailOf(address, { name: '', namedetails: {} })).toBe('Bayern');
  });

  it('is left out when the locality after the name says it', () => {
    expect(detailOf({ town: 'Sélestat' }, { namedetails: { name: 'Sélestat' } })).toBe('');
  });

  it('is kept in full where the detail is cut', () => {
    const detail = detailOf({ county: 'c'.repeat(200) }, { namedetails: { name: 'Fuji-san' } });

    expect(detail).toBe(`Fuji-san, ${'c'.repeat(190)}`);
  });

  it('stays with a town that is merged with its settlement', () => {
    const boundary = boundaryAt(50, 8, { address: {}, namedetails: { name: 'Neustadt (Hessen)' } });

    expect(placesFrom([boundary, hitAt(50.05, 8.05)])).toStrictEqual([
      { name: 'Neustadt', detail: 'Neustadt (Hessen)', lat: 50.05, lon: 8.05 },
    ]);
  });
});

describe('the kind of a place', () => {
  // Pairs the public server answers with.
  it.each([
    ['historic', 'castle', 'castle'],
    ['natural', 'peak', 'mountain'],
    ['natural', 'volcano', 'mountain'],
    ['mountain_pass', 'yes', 'pass'],
    ['tourism', 'viewpoint', 'viewpoint'],
  ])('of %s=%s is %s', (category, type, kind) => {
    expect(kindOf({ category, type })).toBe(kind);
  });

  it('is a castle too where only an extra tag says so', () => {
    const extratags = { historic: 'castle' };

    expect(kindOf({ category: 'tourism', type: 'attraction', extratags })).toBe('castle');
    expect(kindOf({ category: 'tourism', type: 'viewpoint', extratags })).toBe('viewpoint');
  });

  it.each([
    ['a town', { category: 'place', type: 'town', extratags: null }],
    ['a street', { category: 'highway', type: 'primary', extratags: { lanes: '2' } }],
    ['a ruin', { category: 'historic', type: 'ruins', extratags: { historic: 'ruins' } }],
  ])('is absent for %s', (_label, hit) => {
    expect(placesFrom([hitAt(50, 8, hit)])[0]).not.toHaveProperty('kind');
  });

  it('is one of four', () => {
    expect(PLACE_KINDS).toEqual(['castle', 'mountain', 'pass', 'viewpoint']);
  });
});

describe('hits that read alike', () => {
  const HERE = { address: { county: 'The county' } };

  it('appear once, at the better rank', () => {
    const answer = [hitAt(50, 8, HERE), hitAt(60, 20), hitAt(51, 9, HERE)];

    expect(positionsOf(answer)).toEqual([
      [50, 8],
      [60, 20],
    ]);
  });

  it.each([
    ['name', { name: 'Altstadt' }],
    ['detail', { address: { county: 'Another county' } }],
    ['kind', { category: 'natural', type: 'peak' }],
  ])('all stay when their %s differs', (_label, difference) => {
    expect(placesFrom([hitAt(50, 8, HERE), hitAt(51, 9, { ...HERE, ...difference })])).toHaveLength(
      2,
    );
  });

  it('leave room for later ones among the best five', () => {
    const repeats = [1, 2, 3, 4].map((step) => hitAt(50 + step, 8, HERE));
    const others = [60, 61, 62, 63].map((lat) => hitAt(lat, 20));

    expect(placesFrom([hitAt(50, 8, HERE), ...repeats, ...others])).toHaveLength(5);
  });
});

describe('the area of a church', () => {
  const parish = (lat, lon) => boundaryAt(lat, lon, { type: 'religious_administration' });

  it('is no answer to a search and leaves room for a later hit', () => {
    const others = [51, 52, 53, 54, 55].map((lat) => hitAt(lat, 8));

    expect(placesFound([parish(50, 8), ...others]).map(({ lat }) => lat)).toEqual([
      51, 52, 53, 54, 55,
    ]);
  });

  it('does not take the place of the town of its name', () => {
    expect(placesFound([parish(50, 8), hitAt(50.05, 8.05)])).toMatchObject([
      { lat: 50.05, lon: 8.05 },
    ]);
  });

  it.each([
    ['another boundary', { category: 'boundary', type: 'administrative' }],
    ['a church', { category: 'amenity', type: 'place_of_worship' }],
    ['anything else of that type', { category: 'office', type: 'religious_administration' }],
  ])('is not taken for %s', (_label, hit) => {
    expect(placesFound([hitAt(50, 8, hit)])).toHaveLength(1);
  });

  it('still names a tapped position', () => {
    expect(placesFrom([parish(50, 8)])).toHaveLength(1);
  });
});

describe('which hits count', () => {
  it.each([
    ['no name', { name: '' }],
    ['a street but no number', { name: '', address: { road: 'Hauptstraße' } }],
    ['neither name nor address', { name: '', address: null }],
    ['a number but no street', { name: '', address: { house_number: '5' } }],
    ['no latitude', { lat: undefined }],
    ['no longitude', { lon: null }],
    ['a latitude that is no number', { lat: 'north' }],
  ])('drops one with %s', (_label, details) => {
    expect(placesFrom([hitAt(50, 8, details), hitAt(51, 9)])).toHaveLength(1);
  });

  it.each([undefined, null])('takes one with the address %s', (address) => {
    expect(placesFrom([hitAt(50, 8, { address })])).toEqual([
      { name: 'Neustadt', detail: '', lat: 50, lon: 8 },
    ]);
  });

  it('gives the best five, counted after merging', () => {
    const villages = [1, 2, 3, 4, 5].map((step) => hitAt(50 + step, 8));

    expect(positionsOf([boundaryAt(50, 8), hitAt(50, 8), ...villages])).toEqual(
      [50, 51, 52, 53, 54].map((lat) => [lat, 8]),
    );
  });
});

describe('the town hall of a town without a settlement', () => {
  const FOREST_CENTRED = toHits(RUEDESHEIM_AM_RHEIN_SEARCH);

  it.each(['municipality', 'city', 'town', 'village'])('is wanted for a %s', (addresstype) => {
    expect(lacksSettlement(toHits([boundaryAt(50, 8, { addresstype })]))).toBe(true);
  });

  it.each([
    ['no hit', []],
    ['a county', [boundaryAt(50, 8, { addresstype: 'county' })]],
    ['a place', [hitAt(50, 8, { addresstype: 'town' })]],
    ['a hit that is no boundary', [hitAt(50, 8, { category: 'landuse', addresstype: 'town' })]],
    ['a boundary linked to a town', [linkedAt(50, 8, 'town', { addresstype: 'town' })]],
    ['a boundary at its settlement', [boundaryAt(50, 8), hitAt(50.05, 8.05)]],
    ['a boundary that is not the best hit', [hitAt(60, 20), boundaryAt(50, 8)]],
  ])('is not wanted for %s', (_label, answer) => {
    expect(lacksSettlement(toHits(answer))).toBe(false);
  });

  it('gives its position to the best hit alone', () => {
    const hits = [...FOREST_CENTRED, ...toHits([hitAt(60, 20, { address: {} })])];

    expect(toPlaces(atTownHall(hits, RUEDESHEIM_AM_RHEIN_TOWN_HALL))).toStrictEqual([
      {
        name: 'Rüdesheim am Rhein',
        detail: 'Rheingau-Taunus-Kreis, Hessen, Deutschland',
        lat: 49.9789452,
        lon: 7.9238056,
      },
      { name: 'Neustadt', detail: '', lat: 60, lon: 20 },
    ]);
  });

  it.each([
    ['none is found', []],
    ['it lies outside the area', [{ lat: '49.848', lon: '7.808' }]],
    ['it has no position', [{}]],
  ])('changes nothing when %s', (_label, townHalls) => {
    expect(atTownHall(FOREST_CENTRED, townHalls)).toEqual(FOREST_CENTRED);
  });
});
