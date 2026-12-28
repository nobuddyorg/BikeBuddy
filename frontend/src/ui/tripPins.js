// The places of the open trip as markers on top of its lines: start, hotels, ideas, and of the open day
// its stops and closed roads; and where the way is a ferry or costs a toll. The list has all of them for the keyboard.
import { crowdedSpots } from '../lib/lineDiscs.js';
import { roadMarks } from '../lib/roadMarks.js';
import { dayColours, nightsAt, readDays } from '../lib/tripDays.js';
import * as i18n from './i18n.js';
import { createIcon, createTextSpan } from './dom.js';
import { fuelPins } from './fuelLine.js';
import { pxPerWorldUnit, worldPoints } from './linePicker.js';
import { keepNumbersFrom, numberPlaces } from './lineSelection.js';
import { map, positionOf } from './map.js';
import { clearRoadBands, createRoadSign, drawRoadBands, roadSignName } from './roadBands.js';
import { selectedInTrip } from './tripSelection.js';
import { routes, trip } from './tripStore.js';

const t = i18n.t;
const L = window.L;

// Above the numbers of the lines; the selected line's number is at 1000.
const ABOVE_NUMBERS = 500;
const ABOVE_ALL = 2000;
// Closer to a number or to each other, hotels are only dots until the map is, and signs not there.
const PIN_ROOM_PX = 30;

const pins = L.layerGroup();

/**
 * @typedef {{ dayId: string, place: import('../lib/tripDays.js').Position }} Move
 * @typedef {{
 *   onHotel: (hotel: { stayId: string, dayIds: string[] }) => void,
 *   onStop: (stop: { stopId: string, dayId: string }) => void,
 *   onIdea: (idea: { ideaId: string }) => void,
 *   onHotelMoved: (move: Move) => Promise<unknown> | unknown,
 *   onStopMoved: (move: Move & { stopId: string }) => unknown,
 * }} Listeners a tap on a marker, or where it was dragged to
 */

/** @type {Listeners} */
let listeners;
let isDragging = false;
/** @type {{ place: import('../lib/tripDays.js').Position, face: HTMLElement, canShrink: boolean }[]} */
let drawn = [];

function createFace({ kind, content = [], isSelected, isDimmed, colour }) {
  const face = document.createElement('span');
  face.className = `trip-pin trip-pin-${kind}`;
  face.dataset.testid = `trip-pin-${kind}`;
  face.dataset.selected = String(isSelected);
  face.classList.toggle('dimmed', isDimmed);
  if (colour) face.style.setProperty('--line-colour', colour);
  face.append(...content);
  return face;
}

/**
 * @param {{ kind: string, name: string, place: import('../lib/tripDays.js').Position,
 *   content?: Node[], isSelected?: boolean, isDimmed?: boolean, colour?: string, canShrink?: boolean,
 *   onTap?: () => void, onMoved?: (place: import('../lib/tripDays.js').Position) => unknown }} pin
 */
function addPin({ name, place, onTap, onMoved, isSelected = false, isDimmed = false, ...pin }) {
  const { canShrink = false, ...look } = pin;
  const face = createFace({ ...look, isSelected, isDimmed });
  drawn.push({ place, face, canShrink });
  const marker = L.marker([place.lat, place.lon], {
    icon: L.divIcon({
      className: 'trip-pin-marker',
      html: face,
      iconSize: [0, 0],
    }),
    keyboard: false,
    title: name,
    interactive: Boolean(onTap),
    draggable: Boolean(onMoved),
    zIndexOffset: isSelected ? ABOVE_ALL : ABOVE_NUMBERS,
  });
  if (onTap) marker.on('click', onTap);
  if (isSelected && name) face.append(createTextSpan('trip-pin-label', name));
  if (onMoved) {
    marker.on('dragstart', () => {
      isDragging = true;
    });
    marker.on('dragend', async () => {
      isDragging = false;
      await onMoved(positionOf(marker.getLatLng()));
      // Refused, or closed without an answer, it goes back to where it was.
      drawTripPins(listeners);
    });
  }
  marker.addTo(pins);
}

/** The hotels slept at, each once, with all its nights. */
function hotels() {
  const byStay = new Map();
  for (const { stayId, dayIds } of nightsAt(trip())) {
    byStay.set(stayId, [...(byStay.get(stayId) ?? []), ...dayIds]);
  }
  return [...byStay].map(([stayId, dayIds]) => ({
    stay: trip().stays.find(({ id }) => id === stayId),
    dayIds,
  }));
}

function createBadge(nights) {
  const badge = createTextSpan('trip-pin-nights', String(nights));
  badge.dataset.testid = 'trip-pin-nights';
  return badge;
}

/** @param {{ opened: any, morningOf: string }} selected `morningOf` is the day before, which ends where this one starts */
function addHotels({ opened, morningOf }) {
  const { stayId: selectedId } = selectedInTrip();
  for (const { stay, dayIds } of hotels()) {
    const nights = dayIds.length;
    const name = stay.name || t('stay.unnamed');
    const dayId = [opened?.day.id, morningOf].find((id) => dayIds.includes(id));
    addPin({
      kind: 'hotel',
      name: nights > 1 ? `${name}, ${t('stay.nights', { count: nights })}` : name,
      place: stay,
      content: [createIcon('bed'), ...(nights > 1 ? [createBadge(nights)] : [])],
      isSelected: stay.id === selectedId,
      isDimmed: Boolean(opened) && !dayId,
      canShrink: !dayId && stay.id !== selectedId,
      onTap: () => listeners.onHotel({ stayId: stay.id, dayIds }),
      ...(dayId && { onMoved: (place) => listeners.onHotelMoved({ dayId, place }) }),
    });
  }
}

function addStops(day) {
  const { stopId: selectedId } = selectedInTrip();
  const colour = dayColours(trip()).get(day.id)?.colour;
  for (const stop of day.stops) {
    addPin({
      kind: stop.through ? 'through' : 'stop',
      name: stop.name,
      place: stop,
      colour,
      isSelected: stop.id === selectedId,
      onTap: () => listeners.onStop({ stopId: stop.id, dayId: day.id }),
      onMoved: (place) => listeners.onStopMoved({ stopId: stop.id, dayId: day.id, place }),
    });
  }
  for (const place of day.avoid ?? []) {
    addPin({ kind: 'closure', name: t('trip.closedHere'), place });
  }
  fuelPins(day).forEach(addPin);
}

// How much room there is depends on the zoom, and on where the numbers went.
function shrinkCrowded() {
  const spotsOf = (some) => worldPoints(some.map(({ place: { lat, lon } }) => [lat, lon]));
  const shrinking = drawn.filter(({ canShrink }) => canShrink);
  const crowded = crowdedSpots({
    spots: spotsOf(shrinking),
    taken: [...numberPlaces(), ...spotsOf(drawn.filter(({ canShrink }) => !canShrink))],
    room: PIN_ROOM_PX / pxPerWorldUnit(),
  });
  shrinking.forEach(({ face }, index) => face.classList.toggle('small', crowded[index]));
}
map.on('zoomend', shrinkCrowded);

/** Where a day starts or ends without a hotel. */
function addEnds() {
  const { start, days } = trip();
  addPin({ kind: 'end', name: start.name, place: start });
  for (const { end } of days) {
    if (end.kind === 'place') addPin({ kind: 'end', name: end.name, place: end });
  }
}

function addIdeas() {
  for (const { id, name, ...place } of trip().ideas) {
    if (place.lat === undefined) continue;
    addPin({
      kind: 'idea',
      name,
      place,
      content: [createIcon('star')],
      onTap: () => listeners.onIdea({ ideaId: id }),
    });
  }
}

/** The ferries and toll roads of every day, faint beside an open one. */
function addRoadMarks(opened) {
  const marks = [...routes()].flatMap(([dayId, { route }]) => {
    const isDimmed = Boolean(opened) && dayId !== opened.day.id;
    return route ? roadMarks(route).map((mark) => ({ ...mark, isDimmed })) : [];
  });
  drawRoadBands(marks);
  for (const { kind, middle, isDimmed } of marks) {
    addPin({
      kind,
      name: roadSignName(kind),
      place: middle,
      content: [createRoadSign(kind)],
      isDimmed,
      canShrink: true,
    });
  }
}

/**
 * Draws them all, as many times as something changes: they are few. Only the places of the open day
 * can be dragged, so that a finger that moves the map moves no hotel.
 *
 * @param {Listeners} listening
 */
export function drawTripPins(listening) {
  listeners = listening;
  // The one under the finger would be gone.
  if (isDragging || !trip()) return;
  pins.clearLayers();
  drawn = [];
  pins.addTo(map);
  const days = readDays(trip());
  const index = days.findIndex(({ day }) => day.id === selectedInTrip().dayId);
  const opened = days[index];
  addEnds();
  addIdeas();
  addHotels({ opened, morningOf: days[index - 1]?.day.id });
  if (opened) addStops(opened.day);
  addRoadMarks(opened);
  keepNumbersFrom(drawn.map(({ place: { lat, lon } }) => [lat, lon]));
  shrinkCrowded();
}

export function clearTripPins() {
  isDragging = false;
  drawn = [];
  pins.clearLayers();
  pins.remove();
  clearRoadBands();
}
