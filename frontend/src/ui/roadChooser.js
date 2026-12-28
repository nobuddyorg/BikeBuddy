// Other roads for a part of a day: all on the map with a letter, and in a list to choose from.
import { legOf } from '../lib/dayLine.js';
import { formatChange, formatDistance, formatDuration } from '../lib/format.js';
import { otherRoads } from '../lib/otherRoads.js';
import { avoidedOn } from '../lib/tripDays.js';
import { insertStop } from '../lib/tripChanges.js';
import * as i18n from './i18n.js';
import * as dom from './tripDom.js';
import { createTextSpan, hideElement, isHidden, mapContainer, showElement } from './dom.js';
import { createLineDisc } from './lineDisc.js';
import { selectLine } from './lineSelection.js';
import { map, whenCameraFree } from './map.js';
import { createMapSheet } from './menuSheet.js';
import { ALL_TOURS_PADDING_PX } from './routes.js';
import { requestRoads } from './tripRequests.js';
import { routes, trip } from './tripStore.js';
import { applyChange, say, sayRefusal } from './tripTalk.js';

const t = i18n.t;
const L = window.L;

/** Dark, as no day is. */
const ROAD_COLOUR = '#111827';
const ROAD_WEIGHT = 5;
const MARKED_WEIGHT = 8;
const CASING_PX = 2;

const drawn = L.layerGroup();

/** @typedef {{ dayId: string, routeId: string }} About whose road is looked for, as it was then */

/** @type {About | undefined} */
let about;

const letterOf = (index) => String.fromCharCode('A'.charCodeAt(0) + index);

/** Closes it without a choice, if it is open. */
export function closeRoadChooser() {
  if (!about) return;
  const { dayId } = about;
  const hadFocus = dom.roadChooser.contains(document.activeElement);
  about = undefined;
  drawn.clearLayers();
  drawn.remove();
  hideElement(dom.roadChooser);
  sheet.leave();
  if (!hadFocus) return;
  const head = dom.tripDays.querySelector(`[data-action="select-day"][data-day-id="${dayId}"]`);
  (head ?? dom.tripTitle).focus({ preventScroll: true });
}

/** Closes it as soon as another day is open or its route is another one. @param {string} openDayId */
export function checkRoadChooser(openDayId) {
  if (!about) return;
  const { dayId, routeId } = about;
  if (dayId !== openDayId || routes().get(dayId)?.routeId !== routeId) closeRoadChooser();
}

/** Closes it, and shows the whole day again. */
function goBack() {
  const { dayId } = about;
  closeRoadChooser();
  selectLine(dayId);
}

const sheet = createMapSheet({ close: goBack });

function choose({ via, dayId, leg }) {
  const operation = insertStop(trip(), {
    dayId,
    stop: { id: crypto.randomUUID(), name: '', ...via, through: true },
    index: leg,
  });
  const label = t('trip.did.otherRoad');
  goBack();
  if (applyChange(operation, { label })) say(label);
}

/** Its line and its letter; answers how to mark it. */
function drawRoad({ points, via, index, onTap }) {
  const casing = L.polyline(points, { color: '#fff', interactive: false }).addTo(drawn);
  const stroke = L.polyline(points, { color: ROAD_COLOUR }).addTo(drawn);
  const disc = L.marker([via.lat, via.lon], {
    icon: L.divIcon({
      className: 'line-disc-marker',
      html: createLineDisc({ number: letterOf(index), colour: ROAD_COLOUR }),
      iconSize: [0, 0],
    }),
    keyboard: false,
    zIndexOffset: 3000,
  }).addTo(drawn);
  for (const layer of [stroke, disc]) {
    layer.on('click', (event) => {
      // Not a tap on the map beside or below it as well.
      L.DomEvent.stopPropagation(event);
      onTap();
    });
  }
  const mark = (isMarked) => {
    const weight = isMarked ? MARKED_WEIGHT : ROAD_WEIGHT;
    casing.setStyle({ weight: weight + 2 * CASING_PX });
    stroke.setStyle({ weight });
    // Closing the list takes the focus from its row, when the letter is gone already.
    disc.getElement()?.classList.toggle('selected', isMarked);
    if (!isMarked) return;
    casing.bringToFront();
    stroke.bringToFront();
  };
  mark(false);
  return mark;
}

function createChoice({ road, index, mark, onTap }) {
  const locale = i18n.intlLocale();
  const { distanceKm, durationSeconds, moreKm, moreSeconds } = road;
  const kilometres = (km) => formatDistance(km, locale);
  const duration = (seconds) => formatDuration(seconds, locale);
  const changes = [formatChange(moreKm, kilometres), formatChange(moreSeconds, duration)];
  const texts = document.createElement('span');
  texts.className = 'line-choice-texts';
  texts.append(
    createTextSpan('line-choice-name', changes.join(' · ')),
    createTextSpan(
      'line-choice-meta',
      [kilometres(distanceKm), duration(durationSeconds)].join(' · '),
    ),
  );
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'line-choice';
  button.dataset.testid = 'road-choice';
  button.append(createLineDisc({ number: letterOf(index), colour: ROAD_COLOUR }), texts);
  button.addEventListener('click', onTap);
  for (const event of ['pointerenter', 'focus']) button.addEventListener(event, () => mark(true));
  for (const event of ['pointerleave', 'blur']) button.addEventListener(event, () => mark(false));
  const item = document.createElement('li');
  item.append(button);
  return item;
}

/** In the lower left corner of the map, but on a phone, where it stands at the lower edge. */
function placeList() {
  const { left, bottom } = mapContainer.getBoundingClientRect();
  dom.roadChooser.style.left = `${left + 12}px`;
  dom.roadChooser.style.top = 'auto';
  dom.roadChooser.style.bottom = `${window.innerHeight - bottom + 32}px`;
}

/** Moves the map so that the list covers none of these points. */
function showBeside(points) {
  const mapBox = map.getContainer().getBoundingClientRect();
  const listBox = dom.roadChooser.getBoundingClientRect();
  const isNarrow = listBox.width < mapBox.width / 2;
  const left = isNarrow ? listBox.right - mapBox.left : 0;
  const bottom = isNarrow ? 0 : Math.max(0, mapBox.bottom - listBox.top);
  whenCameraFree((moveOptions) =>
    map.fitBounds(L.latLngBounds(points), {
      paddingTopLeft: [left + ALL_TOURS_PADDING_PX, ALL_TOURS_PADDING_PX],
      paddingBottomRight: [ALL_TOURS_PADDING_PX, bottom + ALL_TOURS_PADDING_PX],
      ...moveOptions,
    }),
  );
}

function showRoads({ roads, dayId, leg }) {
  drawn.addTo(map);
  const items = roads.map((road, index) => {
    const onTap = () => choose({ via: road.via, dayId, leg });
    const mark = drawRoad({ ...road, index, onTap });
    return createChoice({ road, index, mark, onTap });
  });
  const hadFocus = dom.roadChooser.contains(document.activeElement);
  dom.roadChooserList.replaceChildren(...items);
  if (hadFocus) items[0].querySelector('button').focus({ preventScroll: true });
  showBeside(roads.flatMap(({ points }) => points));
}

/**
 * Looks for other roads between the two places of the day around a spot, and shows them.
 *
 * @param {import('./tripLineMenu.js').Spot} spot
 */
export async function openRoadChooser({ dayId, place, leg }) {
  const { routeId, route } = routes().get(dayId);
  // Before the rider waits for roads that no stop could lead over.
  const stop = { id: crypto.randomUUID(), name: '', ...place };
  const possible = insertStop(trip(), { dayId, stop, index: leg });
  if ('refused' in possible) {
    sayRefusal(possible.refused);
    return;
  }
  const present = legOf(route, leg);
  const [from, to] = [present.points[0], present.points.at(-1)].map(([lat, lon]) => ({ lat, lon }));
  const opened = { dayId, routeId };
  about = opened;
  dom.roadChooserList.replaceChildren();
  dom.roadChooserStatus.textContent = t('trip.roadsSearching');
  showElement(dom.roadChooser);
  placeList();
  sheet.enter();
  dom.closeRoadsButton.focus({ preventScroll: true });

  const { transfer } = trip().days.find(({ id }) => id === dayId);
  const roadsWanted = { motorways: Boolean(transfer), ...avoidedOn(trip(), dayId) };
  const { answer, problem } = await requestRoads({ from, to, ...roadsWanted });
  if (about !== opened) return;
  const roads = answer ? otherRoads({ roads: answer.alternatives, present }) : [];
  dom.roadChooserStatus.textContent = problem ?? (roads.length === 0 ? t('trip.noOtherRoad') : '');
  if (roads.length > 0) showRoads({ roads, dayId, leg });
}

dom.closeRoadsButton.addEventListener('click', goBack);
// Capture phase, as in ui/popover.js: the day behind it stays open.
document.addEventListener(
  'keydown',
  (event) => {
    if (event.key !== 'Escape' || isHidden(dom.roadChooser)) return;
    event.preventDefault();
    goBack();
  },
  { capture: true },
);
