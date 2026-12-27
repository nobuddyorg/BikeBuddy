// The rain on the map through a whole day of a trip, with the rider where they are at that time.
// rainMapEntry.js opens and closes it; rainLayer.js draws, rainLoading.js fetches the pictures.
import { FRESH_MS } from '../lib/forecastKeeper.js';
import { formatClock } from '../lib/format.js';
import { rainFromPictures } from '../lib/rainPixels.js';
import {
  inLoadingOrder,
  minuteOfDay,
  picturesOfDay,
  pictureUrl,
  STEP_MINUTES,
  summedUp,
} from '../lib/rainPictures.js';
import { firstMinute, isRiding, lastMinute, placeNear, riderAt, spanOf } from '../lib/rainRide.js';
import { isInside, sectionFor, stillShows } from '../lib/rainSection.js';
import * as i18n from './i18n.js';
import { hideElement, showElement } from './dom.js';
import { map, mapBoundsPlain, plainBounds, whenCameraFree } from './map.js';
import * as dom from './rainDom.js';
import { clearRain, hidePicture, showPicture, showRider } from './rainLayer.js';
import { loadPictures } from './rainLoading.js';
import { weatherWords } from './tripSentences.js';

const t = i18n.t;
const L = window.L;

const AFTER_MOVING_MS = 600;
const PLAY_STEP_MS = 250;
/** Around the line: the map's buttons above, and room for its markers. */
const PADDING_PX = { top: 60, side: 32, bottom: 16 };
const LEAST_HEIGHT_PX = 60;

/**
 * @typedef {{
 *   date: string, utcOffsetMinutes: number, route: import('../lib/tripRoutes.js').Route,
 *   schedule: import('../lib/rainRide.js').Schedule, places: import('../lib/tripDays.js').Place[],
 * }} Ride `places` are those the day leads over
 * @typedef {import('../lib/weatherHours.js').RainAt} RainAt
 * @typedef {{
 *   rainAt: RainAt, pictureAt: import('../lib/rainPictures.js').PictureAt,
 *   spanAt: (minute: number) => import('../lib/rainPictures.js').Span,
 * }} Seen
 * @typedef {{ ride: Ride, onClose: () => void, onSeen: (seen: Seen) => void, rainBefore: RainAt }} Opened
 *   `onSeen` hears where it rains on the whole line, as soon as every picture of the day is there or could
 *   not be had; `rainBefore` answers it again, also while the map shows another section
 */

/** @type {Opened | undefined} */
let opened;
let minute = 0;

/** What is loaded for the section of the map; `levels` by the id of a picture, undefined for one that is missing. */
const NOTHING_LOADED = {
  askedAtMs: Infinity,
  section: undefined,
  pictureAt: () => undefined,
  levels: new Map(),
  progress: { state: 'done', done: 0, total: 0 },
  stop: () => {},
};
let loaded = NOTHING_LOADED;
/** The picture on the map; that of the last section stays until there is a new one of the same time. */
let painted = { levels: undefined, timeMs: 0 };

let playing;
let moving;

const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

function sayHere(picture) {
  const { ride } = opened;
  const rider = riderAt(ride, minute);
  const shown = rainFromPictures(loaded)(rider, minute);
  const rain = shown === 'unknown' ? opened.rainBefore(rider, minute) : shown;
  const isStanding = rain === true && !isRiding(ride.schedule, minute);
  const here = isStanding
    ? t('rain.wetHere')
    : weatherWords().rainHere({ rain, place: placeNear(ride.places, rider) });
  const { hours } = picture;
  return hours > 1 ? `${here} ${t('rain.coarse', { hours })}` : here;
}

/** All that the picture says; '' while it is on its way. */
function sentence() {
  const { levels, pictureAt, progress } = loaded;
  if (progress.state === 'down') return '';
  const picture = pictureAt(minute);
  if (picture && !levels.has(picture.id)) return '';
  return picture && levels.get(picture.id)
    ? sayHere(picture)
    : t('rain.noPicture', { time: formatClock(minute) });
}

function drawPicture() {
  const { levels, pictureAt, section } = loaded;
  const picture = pictureAt(minute);
  const found = levels.get(picture?.id);
  if (found) {
    if (found !== painted.levels) showPicture({ levels: found, section });
    painted = { levels: found, timeMs: picture.timeMs };
    return;
  }
  const isComing = picture && !levels.has(picture.id);
  if (isComing && picture.timeMs === painted.timeMs) return;
  hidePicture();
  painted = { levels: undefined, timeMs: 0 };
}

function draw() {
  const time = formatClock(minute);
  drawPicture();
  showRider({ place: riderAt(opened.ride, minute), text: t('rain.you', { time }) });
  const text = sentence();
  dom.clock.textContent = time;
  dom.rainText.textContent = text;
  dom.timeInput.value = String(minute);
  dom.timeInput.setAttribute('aria-valuetext', text ? `${time}, ${text}` : time);
}

function showProgress() {
  const { state, done, total } = loaded.progress;
  const texts = {
    loading: () => t('rain.loading', { done, total }),
    down: () => t('rain.unavailable'),
    done: () => '',
  };
  // Read out once at its end, not for each picture.
  dom.rainStatus.ariaBusy = String(state === 'loading');
  dom.rainStatus.textContent = texts[state]();
}

function showPlayButton({ icon, label }) {
  dom.playIcon.setAttribute('href', `icons.svg#${icon}`);
  dom.playButton.setAttribute('aria-label', label);
  dom.playButton.title = label;
}

function pause() {
  clearInterval(playing);
  playing = undefined;
  showPlayButton({ icon: 'play', label: t('rain.play') });
}

function goTo(next) {
  minute = next;
  draw();
}

/** Waits for a picture that is still to come. */
function playOn() {
  const { levels, pictureAt, progress } = loaded;
  const next = minute + STEP_MINUTES;
  if (next > Number(dom.timeInput.max)) {
    pause();
    return;
  }
  const picture = pictureAt(next);
  if (progress.state === 'loading' && picture && !levels.has(picture.id)) return;
  goTo(next);
}

function play() {
  if (minute >= Number(dom.timeInput.max)) goTo(0);
  playing = setInterval(playOn, PLAY_STEP_MS);
  showPlayButton({ icon: 'pause', label: t('rain.pause') });
}

const lineBounds = ({ points, outline }) => L.latLngBounds(points ?? outline);

/** Only the whole line: of a part, the day would seem to change with each move of the map. */
function tellSeen({ section, pictureAt, levels }) {
  const { ride, onSeen } = opened;
  if (!isInside(plainBounds(lineBounds(ride.route)), section)) return;
  onSeen({
    rainAt: rainFromPictures({ section, pictureAt, levels }),
    pictureAt,
    spanAt: (at) => summedUp(pictureAt(at), ride),
  });
}

/** Asks for all pictures of what the map shows, in place of those before. */
function loadSection() {
  loaded.stop();
  const { ride } = opened;
  const { date, utcOffsetMinutes, schedule } = ride;
  const section = sectionFor(mapBoundsPlain());
  const askedAtMs = Date.now();
  const pictureAt = picturesOfDay({
    date,
    utcOffsetMinutes,
    nowMs: askedAtMs,
    frame: section,
  });
  const pictures = inLoadingOrder({
    pictureAt,
    lastMinute: Number(dom.timeInput.max),
    ride: spanOf(schedule),
  });
  const levels = new Map();
  const progressOf = (state) => ({ state, done: levels.size, total: pictures.length });
  loaded = {
    ...NOTHING_LOADED,
    askedAtMs,
    section,
    pictureAt,
    levels,
    progress: progressOf('loading'),
  };
  loaded.stop = loadPictures({
    pictures,
    size: section,
    urlOf: (picture) => pictureUrl(picture, section),
    // What plays next, which waits for it.
    lookedAt: () =>
      pictureAt(playing && levels.has(pictureAt(minute)?.id) ? minute + STEP_MINUTES : minute)?.id,
    onPicture({ id, levels: read }) {
      levels.set(id, read);
      loaded.progress = progressOf('loading');
      showProgress();
      draw();
    },
    onEnd({ isDown }) {
      loaded.progress = progressOf(isDown ? 'down' : 'done');
      showProgress();
      draw();
      if (!isDown) tellSeen(loaded);
    },
  });
  showProgress();
  draw();
}

function afterMoving() {
  clearTimeout(moving);
  moving = setTimeout(() => {
    const { section, progress } = loaded;
    const isEnough = section && progress.state !== 'down' && stillShows(section, mapBoundsPlain());
    if (!isEnough) loadSection();
  }, AFTER_MOVING_MS);
}

/** Moves the map only if the line would be under the controls or beside the map. */
function showLineAboveControls() {
  // On a phone the map has just become higher for the controls, which Leaflet hears of only later.
  map.invalidateSize({ animate: false });
  const bounds = lineBounds(opened.ride.route);
  const [mapBox, controls] = [map.getContainer(), dom.rainMap].map((element) =>
    element.getBoundingClientRect(),
  );
  const { side } = PADDING_PX;
  const bottom = mapBox.bottom - controls.top + PADDING_PX.bottom;
  const height = mapBox.height - bottom;
  if (height < LEAST_HEIGHT_PX) return;
  // The buttons take only the corners: on a low map the line has to stay clear of the controls first.
  const top = Math.min(PADDING_PX.top, height - LEAST_HEIGHT_PX);
  const free = L.bounds([side, top], [mapBox.width - side, mapBox.height - bottom]);
  const line = L.bounds(
    [bounds.getNorthWest(), bounds.getSouthEast()].map((corner) =>
      map.latLngToContainerPoint(corner),
    ),
  );
  if (free.contains(line)) return;
  map.fitBounds(bounds, {
    paddingTopLeft: [side, top],
    paddingBottomRight: [side, bottom],
    maxZoom: map.getZoom(),
    animate: false,
  });
}

/** Another route or departure of the same day, or the names of its places. @param {Ride} ride */
export function updateRide(ride) {
  const lastBefore = dom.timeInput.max;
  const { utcOffsetMinutes } = opened.ride;
  opened = { ...opened, ride };
  dom.timeInput.max = String(lastMinute(spanOf(ride.schedule)));
  // As after a night with the phone put away.
  const isOld = Date.now() - loaded.askedAtMs >= FRESH_MS;
  const hasOtherPictures =
    isOld || ride.utcOffsetMinutes !== utcOffsetMinutes || dom.timeInput.max !== lastBefore;
  if (hasOtherPictures) loadSection();
  else draw();
}

/** @param {Opened} opening */
export function openRainMap(opening) {
  opened = opening;
  const { ride } = opened;
  const span = spanOf(ride.schedule);
  dom.timeInput.max = String(lastMinute(span));
  minute = firstMinute(span, minuteOfDay(ride, Date.now()));
  pause();
  showElement(dom.rainMap);
  draw();
  dom.timeInput.focus({ preventScroll: true });
  map.on('moveend', afterMoving);
  whenCameraFree(() => {
    // Closed again while the map still moved.
    if (!opened) return;
    showLineAboveControls();
    loadSection();
  });
}

/** Frees all that it holds; closed already, it does nothing. */
export function closeRainMap() {
  if (!opened) return;
  pause();
  clearTimeout(moving);
  map.off('moveend', afterMoving);
  loaded.stop();
  loaded = NOTHING_LOADED;
  painted = { levels: undefined, timeMs: 0 };
  opened = undefined;
  clearRain();
  hideElement(dom.rainMap);
}

dom.playButton.addEventListener('click', () => (playing ? pause() : play()));
dom.timeInput.addEventListener('input', () => {
  pause();
  goTo(Number(dom.timeInput.value));
});
dom.closeButton.addEventListener('click', () => opened.onClose());
dom.rainMap.addEventListener('keydown', (event) => {
  if (event.key !== 'Escape') return;
  // The day behind it stays open.
  event.preventDefault();
  opened.onClose();
});
reducedMotion.addEventListener('change', pause);
