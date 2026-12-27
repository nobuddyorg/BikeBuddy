// @ts-check
'use strict';

/**
 * @typedef {'castle' | 'mountain' | 'pass' | 'viewpoint'} PlaceKind
 * @typedef {{ countryCode?: string, regionCodes?: string[] }} Area by ISO 3166, as a trip can store it
 * @typedef {Area & { name: string, detail: string, kind?: PlaceKind, lat: number, lon: number }} Place
 * @typedef {{ lat: number, lon: number }} Position
 * @typedef {{ south: number, north: number, west: number, east: number }} Box
 * @typedef {Record<string, string | undefined>} Address
 * @typedef {{ name: string, localName: string, kind?: PlaceKind, category: string,
 *   addressType: string, isSettled: boolean, lat: number, lon: number, box: Box,
 *   address: Address }} Hit `localName` is the name on the spot, in the language spoken there;
 *   `isSettled` says that the position is a settlement's own, not the centre of an area, which can
 *   lie in the woods
 */

const MAX_PLACES = 5;
// The longest name a stop may carry in a saved plan.
const TEXT_MAX_LENGTH = 200;

// A boundary linked to one of these has its position; one linked to a municipality has its centre.
const SETTLEMENTS = new Set(['city', 'town', 'village', 'suburb', 'hamlet']);
const TOWN_TYPES = new Set(['municipality', 'city', 'town', 'village']);

/** @type {Map<string, PlaceKind>} what riders aim for, by OpenStreetMap's main tag */
const KINDS = new Map([
  ['historic=castle', 'castle'],
  ['natural=peak', 'mountain'],
  ['natural=volcano', 'mountain'],
  ['mountain_pass=yes', 'pass'],
  ['tourism=viewpoint', 'viewpoint'],
]);
const PLACE_KINDS = [...new Set(KINDS.values())];

/** Neuschwanstein is a `tourism=attraction` first; that it is a castle is an extra tag. */
const kindOf = ({ category, type, extratags }) =>
  KINDS.get(`${category}=${type}`) ?? KINDS.get(`historic=${extratags?.historic}`);

/** All our languages use Latin letters: a name without any would tell the rider nothing. */
function localNameOf({ namedetails }) {
  const localName = namedetails?.name ?? '';
  return /\p{Script=Latin}/u.test(localName) ? localName : '';
}

/**
 * A house has no name of its own in Nominatim, only its street and number.
 *
 * @param {Address} address
 */
const houseName = ({ road, house_number: houseNumber }) =>
  road && houseNumber ? `${road} ${houseNumber}` : '';

/** @param {Address} address */
const streetOf = (address) => houseName(address) || address.road;

const ownName = ({ name, address }) => name || houseName(address ?? {});

/** @returns {Position} */
const positionOf = ({ lat, lon }) => ({ lat: Number.parseFloat(lat), lon: Number.parseFloat(lon) });

const isUsable = (answered) =>
  ownName(answered) && Object.values(positionOf(answered)).every(Number.isFinite);

/** @returns {Hit} */
function toHit(answered) {
  const { name, category, addresstype, lat, lon, boundingbox, address, extratags } = answered;
  const [south, north, west, east] = boundingbox.map(Number);
  return {
    name: ownName({ name, address }),
    localName: localNameOf(answered),
    kind: kindOf(answered),
    category,
    addressType: addresstype,
    isSettled: category === 'place' || SETTLEMENTS.has(extratags?.linked_place),
    ...positionOf({ lat, lon }),
    box: { south, north, west, east },
    address: address ?? {},
  };
}

const isBoundary = ({ category }) => category === 'boundary';

const contains = ({ south, north, west, east }, { lat, lon }) =>
  south <= lat && lat <= north && west <= lon && lon <= east;

const overlap = (one, other) =>
  one.south <= other.north &&
  other.south <= one.north &&
  one.west <= other.east &&
  other.west <= one.east;

/** Eltville names Eltville am Rhein, and Lorch (Rhein) names Lorch; York does not name York County. */
const isNameOf = (boundary, { name }) =>
  name === boundary.name ||
  (TOWN_TYPES.has(boundary.addressType) &&
    (boundary.name.startsWith(`${name} `) || name.startsWith(`${boundary.name} (`)));

const isSettlementOf = (boundary, hit) =>
  isBoundary(boundary) &&
  hit.isSettled &&
  !(boundary.isSettled && isBoundary(hit)) &&
  isNameOf(boundary, hit) &&
  contains(boundary.box, hit);

/**
 * @param {Hit} hit
 * @param {Position} position
 * @returns {Hit}
 */
const settledAt = (hit, { lat, lon }) => ({ ...hit, lat, lon, isSettled: true });

const isSameArea = (one, other) =>
  isBoundary(one) && isBoundary(other) && one.name === other.name && overlap(one.box, other.box);

/**
 * One hit per town: its boundary, at its settlement and at the better rank of the two. Two streets
 * or two villages that share a name all stay.
 *
 * @param {Hit[]} hits best first
 */
function mergeBoundaries(hits) {
  const settlementOf = (boundary) => hits.find((hit) => isSettlementOf(boundary, hit));
  const boundaryOf = (settlement) => hits.find((hit) => settlementOf(hit) === settlement);
  const kept = [];
  for (const hit of new Set(hits.map((each) => boundaryOf(each) ?? each))) {
    const settlement = settlementOf(hit);
    const town = hit.isSettled || !settlement ? hit : settledAt(hit, settlement);
    const rank = kept.findIndex((other) => isSameArea(other, town));
    if (rank === -1) kept.push(town);
    else if (town.isSettled && !kept[rank].isSettled) kept[rank] = town;
  }
  return kept;
}

/** @param {Address} address */
const localityOf = ({ city, town, village, municipality }) =>
  city ?? town ?? village ?? municipality;

const joined = (parts) => [...new Set(parts)].filter(Boolean).join(', ').slice(0, TEXT_MAX_LENGTH);

const COUNTRY_CODE = /^[A-Z]{2}$/;
const REGION_CODE = /^[A-Z]{2}-[A-Z0-9]{1,3}$/;
const MAX_REGIONS = 6;

/** Its country, and the regions with a code from the country down. @param {Address} address @returns {Area} */
function areaOf(address) {
  const countryCode = address.country_code?.toUpperCase() ?? '';
  const regionCodes = Object.entries(address).flatMap(([field, code = '']) =>
    field.startsWith('ISO3166-2-') && REGION_CODE.test(code) ? [code] : [],
  );
  return {
    ...(COUNTRY_CODE.test(countryCode) && { countryCode }),
    ...(regionCodes.length > 0 && {
      regionCodes: [...new Set(regionCodes)].slice(0, MAX_REGIONS),
    }),
  };
}

/** @param {Hit} hit @returns {Place} */
function toPlace({ name, localName, kind, lat, lon, address }) {
  const locality = localityOf(address);
  const { suburb, county, state, country } = address;
  const details = [localName, streetOf(address), suburb, county, state, country].filter(
    (part) => part !== name && part !== locality,
  );
  return {
    name: joined([name, locality]),
    detail: joined(details),
    ...(kind && { kind }),
    lat,
    lon,
    ...areaOf(address),
  };
}

/** @param {Hit} hit */
function textOf(hit) {
  const { name, detail, kind } = toPlace(hit);
  return JSON.stringify([name, detail, kind]);
}

/**
 * Without the hits that read like a better one, such as further stretches of a street.
 *
 * @param {Hit[]} hits
 */
function withoutRepeats(hits) {
  const texts = hits.map(textOf);
  return hits.filter((_hit, rank) => texts.indexOf(texts[rank]) === rank);
}

/**
 * The places in an answer, each town once and no two that read alike.
 *
 * @param {object[]} answer Nominatim's `jsonv2` hits with address details and extra tags, best first
 */
const toHits = (answer) =>
  withoutRepeats(mergeBoundaries(answer.filter(isUsable).map(toHit))).slice(0, MAX_PLACES);

/** A parish or diocese, whose centre is nowhere to ride to. */
const isChurchDistrict = ({ category, type }) =>
  category === 'boundary' && type === 'religious_administration';

/**
 * The places in the answer to a search.
 *
 * @param {object[]} answer as for `toHits`, with name details as well
 */
const toSearchHits = (answer) => toHits(answer.filter((hit) => !isChurchDistrict(hit)));

/**
 * Whether the best hit is a town known only by the centre of its area.
 *
 * @param {Hit[]} hits
 */
const lacksSettlement = ([best]) =>
  best !== undefined && isBoundary(best) && !best.isSettled && TOWN_TYPES.has(best.addressType);

/**
 * The hits with the best one at its town hall, if that lies in its area.
 *
 * @param {Hit[]} hits
 * @param {object[]} townHalls Nominatim's answer
 */
function atTownHall([best, ...others], townHalls) {
  const townHall = townHalls.map(positionOf).find((position) => contains(best.box, position));
  return [townHall ? settledAt(best, townHall) : best, ...others];
}

/**
 * What the rider chooses from.
 *
 * @param {Hit[]} hits
 */
const toPlaces = (hits) => hits.map(toPlace);

module.exports = { PLACE_KINDS, toHits, toSearchHits, lacksSettlement, atTownHall, toPlaces };
