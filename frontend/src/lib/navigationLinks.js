// @ts-check

import { inheritedSettings } from './tripDays.js';

/** @typedef {import('./tripDays.js').Position} Position */
/** @typedef {{ href: string, taken: number }} NavigationLink `taken` is how many of the places fit into it */

/**
 * What a browser on a phone takes before the destination; an app or a computer would take nine
 * (https://developers.google.com/maps/documentation/urls/get-started#directions-action).
 */
const GOOGLE_WAYPOINTS = 3;

/** Five decimals are a metre; more would only make the link longer. */
const DECIMALS = 5;

/** As both services and the emergency services read it, in any language. @param {Position} position */
export const coordinatesText = ({ lat, lon }) =>
  `${lat.toFixed(DECIMALS)},${lon.toFixed(DECIMALS)}`;

/** @param {string} address @param {[string, string][]} parameters */
const linkTo = (address, parameters) => `${address}?${new URLSearchParams(parameters)}`;

/** From where the phone is: no start is named. @param {{ ahead: Position[], avoidsMotorways: boolean }} way @returns {NavigationLink} */
function googleLink({ ahead, avoidsMotorways }) {
  const places = ahead.slice(0, GOOGLE_WAYPOINTS + 1).map(coordinatesText);
  const waypoints = places.slice(0, -1);
  return {
    href: linkTo('https://www.google.com/maps/dir/', [
      ['api', '1'],
      ['destination', places[places.length - 1]],
      ...(waypoints.length > 0
        ? [/** @type {[string, string]} */ (['waypoints', waypoints.join('|')])]
        : []),
      ['travelmode', 'driving'],
      ...(avoidsMotorways ? [/** @type {[string, string]} */ (['avoid', 'highways'])] : []),
      ['dir_action', 'navigate'],
    ]),
    taken: places.length,
  };
}

/** Its documentation names no limit for the waypoints (https://developer.apple.com/documentation/mapkit/unified-map-urls). @param {{ ahead: Position[], avoidsMotorways: boolean }} way @returns {NavigationLink} */
function appleLink({ ahead, avoidsMotorways }) {
  const places = ahead.map(coordinatesText);
  return {
    href: linkTo('https://maps.apple.com/directions', [
      ['destination', places[places.length - 1]],
      ...places.slice(0, -1).map((place) => /** @type {[string, string]} */ (['waypoint', place])),
      ['mode', 'driving'],
      ...(avoidsMotorways ? [/** @type {[string, string]} */ (['avoid', 'highways'])] : []),
    ]),
    taken: places.length,
  };
}

/**
 * The addresses that open a way in another app, made of numbers only: the places that are still ahead, at
 * least one, the last of them where the day ends.
 *
 * @param {{ ahead: Position[], avoidsMotorways: boolean }} way
 * @returns {{ google: NavigationLink, apple: NavigationLink }}
 */
export const navigationLinks = (way) => ({ google: googleLink(way), apple: appleLink(way) });

/** Both apps know only all motorways or none: a day that may use some is not kept off them. @param {import('./tripDays.js').Trip} trip @param {string} dayId */
export function avoidsMotorways(trip, dayId) {
  const day = trip.days.find(({ id }) => id === dayId);
  const { transfer, motorwayKm } = { ...inheritedSettings(trip, dayId), ...day };
  return !transfer && !motorwayKm;
}

/** Only there is Apple Maps an app; an iPad calls itself a Mac. @param {string} userAgent */
export const isAppleDevice = (userAgent) => /iPhone|iPad|iPod|Macintosh/.test(userAgent);

/** A place on the map for somebody without this app (https://wiki.openstreetmap.org/wiki/Browsing). @param {Position} position */
export function positionLink(position) {
  const [lat, lon] = coordinatesText(position).split(',');
  const address = linkTo('https://www.openstreetmap.org/', [
    ['mlat', lat],
    ['mlon', lon],
  ]);
  return `${address}#map=15/${lat}/${lon}`;
}

const PHONE_NUMBER = /^[+\d\s\-/()]+$/;
const FEWEST_DIGITS = 3;

/** '' for a text that is no phone number. @param {string} text */
export function phoneLink(text) {
  const number = text.trim();
  if (!PHONE_NUMBER.test(number)) return '';
  // "+49 (0)89": the zero is only for calls from inside the country.
  const digits = number.replace(/\+([^(+]*)\(0\)/, '$1').replaceAll(/\D/g, '');
  if (digits.length < FEWEST_DIGITS) return '';
  return `tel:${number.startsWith('+') ? '+' : ''}${digits}`;
}
