// The button "Rain map" of the selected day. The map itself, rainMap.js, and its styles load on a tap.
import { FRESH_MS } from '../lib/forecastKeeper.js';
import { minuteOfDay, picturesOfDay, WORLD } from '../lib/rainPictures.js';
import { roughness, spanOf } from '../lib/rainRide.js';
import { endPlace, startPlaces } from '../lib/tripNames.js';
import { utcOffsetAt } from '../lib/weatherHours.js';
import { hideElement, setVisible } from './dom.js';
import { announce, WEATHER_CHANGED } from './events.js';
import { localToday, utcOffsetOn } from './localToday.js';
import { freeMapHeight, keepMapTall } from './mapGrip.js';
import * as dom from './rainDom.js';
import { pushLayer, releaseLayer } from './router.js';
import { lazily, openOnTap } from './screens.js';
import { loadStyles } from './styles.js';
import { tripTitle } from './tripDom.js';
import { selectedInTrip } from './tripSelection.js';

/** @typedef {import('./rainMap.js').Ride & { dayId: string }} Ride */

const loadScreen = lazily(async () => {
  const [screen] = await Promise.all([import('./rainMap.js'), loadStyles('rain')]);
  return screen;
});

/** The selected day, if it has a picture. @type {Ride | undefined} */
let offered;
/** The day whose rain is on the map. @type {{ dayId: string, date: string, screen: typeof import('./rainMap.js') } | undefined} */
let shown;
/** @type {{ dayId: string, date: string, atMs: number } & import('./rainMap.js').Seen | undefined} */
let seen;

/** Where it rains on the day whose pictures the rider looked at, once they were all there: what they saw counts until they leave the day, or as long as a forecast does. */
export const rainSeen = () => (seen && Date.now() - seen.atMs < FRESH_MS ? seen : undefined);

/** The selected day as soon as its date and its route are known. @param {import('./tripKnown.js').Known} known @returns {Ride | undefined} */
function selectedRide({ trip, readings, dates, schedules, routes, weather }) {
  const { dayId } = selectedInTrip();
  const [reading, date, schedule] = [readings, dates, schedules].map((byDay) => byDay.get(dayId));
  if (!reading || !date || !schedule) return undefined;
  const { day } = reading;
  const start = startPlaces(trip).get(dayId);
  return {
    ...{ dayId, date, schedule },
    route: routes.get(dayId).route,
    places: [start, ...day.stops, endPlace(trip, day.end)],
    utcOffsetMinutes:
      utcOffsetAt({ forecast: weather.forecast, place: start, date }) ?? utcOffsetOn(date),
  };
}

/** Whether a picture reaches the hour the rider leaves at; what is over belongs to the look back. */
function hasPicture({ date, utcOffsetMinutes, schedule }) {
  const pictureAt = picturesOfDay({
    ...{ date, utcOffsetMinutes },
    ...{ nowMs: Date.now(), frame: WORLD },
  });
  return date >= localToday() && pictureAt(spanOf(schedule).fromMinute) !== undefined;
}

function close() {
  if (!shown) return;
  shown.screen.closeRainMap();
  shown = undefined;
  releaseLayer(closeByHand);
  freeMapHeight();
  dom.rainMapButton.setAttribute('aria-pressed', 'false');
}

/** For the rider, who stays with the day. */
function closeByHand() {
  close();
  dom.rainMapButton.focus({ preventScroll: true });
}

/** The day is gone from under it. */
function closeBehind() {
  const hadFocus = dom.rainMap.contains(document.activeElement);
  close();
  if (hadFocus) tripTitle.focus({ preventScroll: true });
}

function seenOf({ dayId, date }) {
  const fresh = rainSeen();
  return fresh?.dayId === dayId && fresh.date === date ? fresh : undefined;
}

/** Further out the pictures are rougher: then what was read before still counts. @param {Ride} ride @param {import('./rainMap.js').Seen} found */
function keepSeen(ride, found) {
  const { dayId, date, schedule } = ride;
  const left = { ride: spanOf(schedule), nowMinute: minuteOfDay(ride, Date.now()) };
  const before = seenOf(ride);
  if (before && roughness(found.pictureAt, left) > roughness(before.pictureAt, left)) return;
  seen = { dayId, date, atMs: Date.now(), ...found };
  announce(WEATHER_CHANGED);
}

function open(screen) {
  // Another day may have been selected while it loaded.
  if (!offered) return;
  const ride = offered;
  const { dayId, date } = ride;
  shown = { dayId, date, screen };
  dom.rainMapButton.setAttribute('aria-pressed', 'true');
  pushLayer(closeByHand);
  keepMapTall();
  screen.openRainMap({
    ride,
    onClose: closeByHand,
    onSeen: (found) => keepSeen(ride, found),
    rainBefore: (place, minute) => seenOf(ride)?.rainAt(place, minute) ?? 'unknown',
  });
}

/** Shows the button where there is a picture for the selected day; another day ends the rain map. @param {import('./tripKnown.js').Known} known */
export function offerRainMap(known) {
  const { dayId } = selectedInTrip();
  const ride = selectedRide(known);
  offered = ride && hasPicture(ride) ? ride : undefined;
  if (seen?.dayId !== dayId) seen = undefined;
  const isSameDay = shown?.dayId === dayId && known.dates.get(dayId) === shown?.date;
  // While its route is calculated anew, the one before stays on the map.
  const isStill = Boolean(shown) && isSameDay && known.routes.has(dayId);
  if (shown && !isStill) closeBehind();
  if (shown && ride) shown.screen.updateRide(ride);
  setVisible(dom.rainMapButton, isStill || offered !== undefined);
}

/** Ends the rain map and frees its pictures. */
export function leaveRainMap() {
  offered = undefined;
  seen = undefined;
  closeBehind();
  hideElement(dom.rainMapButton);
}

dom.rainMapButton.addEventListener('click', () => {
  if (shown) closeByHand();
  else openOnTap({ name: 'rainMap', load: loadScreen, open });
});
