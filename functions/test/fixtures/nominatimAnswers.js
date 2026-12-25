'use strict';

// Nominatim answers in `jsonv2` with address details, extra tags and name details, shortened to the
// fields BikeBuddy reads. AM_THORWENGERT, Rüdesheim am Rhein and KOENIGSBOURG_SEARCH are recorded,
// as are the positions in the town of Miltenberg; the others follow their shape, with rounded
// positions and boxes.
// Data © OpenStreetMap contributors, ODbL 1.0.

const BAVARIA = { state: 'Bayern', country: 'Deutschland' };
const HESSE = { state: 'Hessen', country: 'Deutschland' };
const RHINELAND_PALATINATE = { state: 'Rheinland-Pfalz', country: 'Deutschland' };

const MILTENBERG_ADDRESS = { town: 'Miltenberg', county: 'Landkreis Miltenberg', ...BAVARIA };

const MILTENBERG_BOUNDARY = {
  name: 'Miltenberg',
  category: 'boundary',
  type: 'administrative',
  addresstype: 'city',
  lat: '49.6903244',
  lon: '9.2462204',
  boundingbox: ['49.6420000', '49.7290000', '9.1710000', '9.3130000'],
  address: MILTENBERG_ADDRESS,
  extratags: { admin_level: '8' },
};
const MILTENBERG_SUBURB = {
  ...MILTENBERG_BOUNDARY,
  addresstype: 'suburb',
  lat: '49.6958889',
  lon: '9.2754416',
  boundingbox: ['49.6650000', '49.7200000', '9.2300000', '9.3130000'],
  extratags: { admin_level: '9' },
};
const MILTENBERG_TOWN = {
  name: 'Miltenberg',
  category: 'place',
  type: 'town',
  addresstype: 'town',
  lat: '49.7017584',
  lon: '9.2559718',
  boundingbox: ['49.6617584', '49.7417584', '9.2159718', '9.2959718'],
  address: MILTENBERG_ADDRESS,
  extratags: null,
};
const MILTENBERG_COUNTY = {
  name: 'Landkreis Miltenberg',
  category: 'boundary',
  type: 'administrative',
  addresstype: 'county',
  lat: '49.7470000',
  lon: '9.2150000',
  boundingbox: ['49.5800000', '49.9500000', '8.9900000', '9.4600000'],
  address: { county: 'Landkreis Miltenberg', ...BAVARIA },
  extratags: { admin_level: '6' },
};
/** The town's boundary comes first, centred in the woods, then the town itself and its suburb. */
const MILTENBERG_SEARCH = [
  MILTENBERG_BOUNDARY,
  MILTENBERG_COUNTY,
  MILTENBERG_TOWN,
  MILTENBERG_SUBURB,
];

/** The boundary alone, centred in a forest 5 km from the town. */
const RUEDESHEIM_AM_RHEIN_SEARCH = [
  {
    name: 'Rüdesheim am Rhein',
    category: 'boundary',
    type: 'administrative',
    addresstype: 'municipality',
    lat: '50.0293000',
    lon: '7.8902000',
    boundingbox: ['49.9718445', '50.0859749', '7.8383205', '7.9478314'],
    address: { town: 'Rüdesheim am Rhein', county: 'Rheingau-Taunus-Kreis', ...HESSE },
    extratags: { linked_place: 'municipality', admin_level: '8' },
  },
];
const RUEDESHEIM_AM_RHEIN_TOWN_HALL = [
  { category: 'amenity', type: 'townhall', lat: '49.9789452', lon: '7.9238056' },
];

const RUEDESHEIM_BOUNDARY = {
  name: 'Rüdesheim',
  category: 'boundary',
  type: 'administrative',
  lat: '49.8480000',
  lon: '7.8080000',
  boundingbox: ['49.8330000', '49.8640000', '7.7860000', '7.8290000'],
  address: { village: 'Rüdesheim', county: 'Landkreis Bad Kreuznach', ...RHINELAND_PALATINATE },
};
const RUEDESHEIM_COLLECTIVE_MUNICIPALITY = {
  ...RUEDESHEIM_BOUNDARY,
  lat: '49.8300000',
  lon: '7.7300000',
  boundingbox: ['49.7600000', '49.9100000', '7.5700000', '7.8400000'],
  address: {
    municipality: 'Rüdesheim',
    county: 'Landkreis Bad Kreuznach',
    ...RHINELAND_PALATINATE,
  },
};
const RUEDESHEIM_NEAR_EUSKIRCHEN = {
  name: 'Rüdesheim',
  category: 'place',
  type: 'village',
  lat: '50.6400000',
  lon: '6.8000000',
  boundingbox: ['50.6200000', '50.6600000', '6.7800000', '6.8200000'],
  address: {
    suburb: 'Rüdesheim',
    town: 'Euskirchen',
    county: 'Kreis Euskirchen',
    state: 'Nordrhein-Westfalen',
    country: 'Deutschland',
  },
};
/** No settlement hit for the first village, and its collective municipality of the same name. */
const RUEDESHEIM_SEARCH = [
  RUEDESHEIM_BOUNDARY,
  RUEDESHEIM_COLLECTIVE_MUNICIPALITY,
  RUEDESHEIM_NEAR_EUSKIRCHEN,
];

const FELDBERG_ADDRESS = {
  village: 'Feldberg',
  county: 'Landkreis Breisgau-Hochschwarzwald',
  state: 'Baden-Württemberg',
  country: 'Deutschland',
};
const FELDBERG_BOUNDARY = {
  name: 'Feldberg',
  category: 'boundary',
  type: 'administrative',
  lat: '47.8590000',
  lon: '8.0370000',
  boundingbox: ['47.8270000', '47.9040000', '7.9950000', '8.1300000'],
  address: FELDBERG_ADDRESS,
};
const FELDBERG_PEAK = {
  name: 'Feldberg',
  category: 'natural',
  type: 'peak',
  lat: '47.8740000',
  lon: '8.0040000',
  boundingbox: ['47.8739000', '47.8741000', '8.0039000', '8.0041000'],
  address: FELDBERG_ADDRESS,
};
/** A mountain inside the municipality of the same name. */
const FELDBERG_SEARCH = [FELDBERG_PEAK, FELDBERG_BOUNDARY];

const RHEINGAUER_STRASSE_IN_ELTVILLE = {
  name: 'Rheingauer Straße',
  category: 'highway',
  type: 'secondary',
  lat: '50.0280000',
  lon: '8.1200000',
  boundingbox: ['50.0270000', '50.0290000', '8.1170000', '8.1230000'],
  address: {
    road: 'Rheingauer Straße',
    town: 'Eltville am Rhein',
    county: 'Rheingau-Taunus-Kreis',
    ...HESSE,
  },
};
const RHEINGAUER_STRASSE_IN_WIESBADEN = {
  ...RHEINGAUER_STRASSE_IN_ELTVILLE,
  type: 'residential',
  lat: '50.0750000',
  lon: '8.2250000',
  boundingbox: ['50.0740000', '50.0760000', '8.2240000', '8.2260000'],
  address: {
    road: 'Rheingauer Straße',
    suburb: 'Rheingauviertel',
    city: 'Wiesbaden',
    ...HESSE,
  },
};
const STREET_SEARCH = [RHEINGAUER_STRASSE_IN_ELTVILLE, RHEINGAUER_STRASSE_IN_WIESBADEN];

const LOWER_ALSACE = { county: 'Unterelsass', state: 'Groß-Osten', country: 'Frankreich' };
const HAUT_KOENIGSBOURG = {
  name: 'Hohkönigsburg',
  category: 'historic',
  type: 'castle',
  addresstype: 'historic',
  lat: '48.2493820',
  lon: '7.3439412',
  boundingbox: ['48.2490104', '48.2497566', '7.3424818', '7.3461306'],
  address: { village: 'Orschweiler', municipality: 'Schlettstadt-Erstein', ...LOWER_ALSACE },
  extratags: { historic: 'castle', tourism: 'attraction' },
  namedetails: { name: 'Château du Haut-Kœnigsbourg', 'name:de': 'Hohkönigsburg' },
};
const HAUT_KOENIGSBOURG_PARISHES = {
  name: 'Communauté de paroisses du Haut-Kœnigsbourg',
  category: 'boundary',
  type: 'religious_administration',
  addresstype: 'religious_administration',
  lat: '48.2656501',
  lon: '7.3759016',
  boundingbox: ['48.2238004', '48.3072057', '7.2900666', '7.4283318'],
  address: { village: 'Kinzheim', municipality: 'Schlettstadt-Erstein', ...LOWER_ALSACE },
  extratags: { religion: 'christian', denomination: 'catholic' },
  namedetails: { name: 'Communauté de paroisses du Haut-Kœnigsbourg' },
};
const RUE_DU_HAUT_KOENIGSBOURG = {
  name: 'Rue du Haut-Kœnigsbourg',
  category: 'highway',
  type: 'residential',
  addresstype: 'residential',
  lat: '48.0866224',
  lon: '7.3615707',
  boundingbox: ['48.0860669', '48.0871788', '7.3614264', '7.3617115'],
  address: {
    road: 'Rue du Haut-Kœnigsbourg',
    town: 'Colmar',
    municipality: 'Colmar-Rappoltsweiler',
    ...LOWER_ALSACE,
    county: 'Oberelsass',
  },
  extratags: { surface: 'asphalt' },
  namedetails: { name: 'Rue du Haut-Kœnigsbourg' },
};
const ROUTE_DU_HAUT_KOENIGSBOURG = {
  name: 'Route du Haut-Kœnigsbourg',
  category: 'highway',
  type: 'primary',
  addresstype: 'primary',
  lat: '48.2523115',
  lon: '7.4312580',
  boundingbox: ['48.2510573', '48.2534993', '7.4293345', '7.4331397'],
  address: {
    road: 'Route du Haut-Kœnigsbourg',
    town: 'Schlettstadt',
    municipality: 'Schlettstadt-Erstein',
    ...LOWER_ALSACE,
  },
  extratags: { lanes: '2' },
  namedetails: { ref: 'D 424', name: 'Route du Haut-Kœnigsbourg' },
};
/** "koenigsbourg" asked in German: a castle, a church district, a street, and a road in two parts. */
const KOENIGSBOURG_SEARCH = [
  HAUT_KOENIGSBOURG,
  HAUT_KOENIGSBOURG_PARISHES,
  RUE_DU_HAUT_KOENIGSBOURG,
  ROUTE_DU_HAUT_KOENIGSBOURG,
  {
    ...ROUTE_DU_HAUT_KOENIGSBOURG,
    lat: '48.2546733',
    lon: '7.4272484',
    boundingbox: ['48.2543236', '48.2550230', '7.4266145', '7.4278823'],
    extratags: { lanes: '1', oneway: 'yes' },
  },
];

/** Recorded: a position in Miltenberg at zoom 16. */
const AM_THORWENGERT = {
  lat: '49.7033541',
  lon: '9.2646379',
  category: 'highway',
  type: 'residential',
  name: 'Am Thorwengert',
  address: {
    road: 'Am Thorwengert',
    suburb: 'Miltenberg-Nord',
    town: 'Miltenberg',
    city: 'Miltenberg',
    county: 'Landkreis Miltenberg',
    state: 'Bayern',
    postcode: '63897',
    country: 'Deutschland',
    country_code: 'de',
  },
  boundingbox: ['49.7020306', '49.7037174', '9.2638377', '9.2654811'],
};

const hotelAt = (lat, lon, { name, ...tags }) => ({
  name,
  category: 'tourism',
  type: 'hotel',
  addresstype: 'tourism',
  lat: String(lat),
  lon: String(lon),
  boundingbox: [lat - 0.0001, lat + 0.0001, lon - 0.0001, lon + 0.0001].map(String),
  address: { road: 'Hauptstraße', house_number: '5', ...MILTENBERG_ADDRESS },
  extratags: tags,
  namedetails: { name },
});
/** Invented houses around Miltenberg, not the nearest first, as Nominatim gives them. */
const HOTELS_AROUND_MILTENBERG = [
  hotelAt(49.75, 9.3, { name: 'Hotel on the Hill' }),
  hotelAt(49.704, 9.265, {
    name: 'Hotel at the Bridge',
    phone: '+49 000 000000; +49 000 000001',
    website: 'https://bridge.example/',
    check_in: '15:00-20:30',
    check_out: '11:00',
  }),
];

/** A position no OpenStreetMap object covers, answered with a 200. */
const NOTHING_THERE = { error: 'Unable to geocode' };

module.exports = {
  MILTENBERG_SEARCH,
  RUEDESHEIM_AM_RHEIN_SEARCH,
  RUEDESHEIM_AM_RHEIN_TOWN_HALL,
  RUEDESHEIM_SEARCH,
  FELDBERG_SEARCH,
  STREET_SEARCH,
  KOENIGSBOURG_SEARCH,
  AM_THORWENGERT,
  HOTELS_AROUND_MILTENBERG,
  NOTHING_THERE,
};
