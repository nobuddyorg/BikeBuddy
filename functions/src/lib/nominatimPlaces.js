// @ts-check
'use strict';

/**
 * @typedef {{ name: string, detail: string, lat: number, lon: number }} Place
 * @typedef {{ lat: number, lon: number }} Position
 * @typedef {{ south: number, north: number, west: number, east: number }} Box
 * @typedef {Record<string, string | undefined>} Address
 * @typedef {{ name: string, category: string, addressType: string, isSettled: boolean,
 *   lat: number, lon: number, box: Box, address: Address }} Hit `isSettled` says that the position
 *   is a settlement's own, not the centre of an area, which can lie in the woods
 */

const MAX_PLACES = 5;
// The longest name a stop may carry in a saved plan.
const TEXT_MAX_LENGTH = 200;

// A boundary linked to one of these has its position; one linked to a municipality has its centre.
const SETTLEMENTS = new Set(['city', 'town', 'village', 'suburb', 'hamlet']);
const TOWN_TYPES = new Set(['municipality', 'city', 'town', 'village']);

/**
 * A house has no name of its own in Nominatim, only its street and number.
 *
 * @param {Address} address
 */
const houseName = ({ road, house_number: houseNumber }) =>
  road && houseNumber ? `${road} ${houseNumber}` : '';

const ownName = ({ name, address }) => name || houseName(address ?? {});

/** @returns {Position} */
const positionOf = ({ lat, lon }) => ({ lat: Number.parseFloat(lat), lon: Number.parseFloat(lon) });

const isUsable = (answered) =>
  ownName(answered) && Object.values(positionOf(answered)).every(Number.isFinite);

/** @returns {Hit} */
function toHit({ name, category, addresstype, lat, lon, boundingbox, address, extratags }) {
  const [south, north, west, east] = boundingbox.map(Number);
  return {
    name: ownName({ name, address }),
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

/** @param {Hit} hit @returns {Place} */
function toPlace({ name, lat, lon, address }) {
  const locality = localityOf(address);
  const { suburb, county, state, country } = address;
  const surroundings = [suburb, county, state, country].filter(
    (part) => part !== name && part !== locality,
  );
  return { name: joined([name, locality]), detail: joined(surroundings), lat, lon };
}

/**
 * The places in an answer, each town once.
 *
 * @param {object[]} answer Nominatim's `jsonv2` hits with address details and extra tags, best first
 */
const toHits = (answer) => mergeBoundaries(answer.filter(isUsable).map(toHit)).slice(0, MAX_PLACES);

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

module.exports = { toHits, lacksSettlement, atTownHall, toPlaces };
