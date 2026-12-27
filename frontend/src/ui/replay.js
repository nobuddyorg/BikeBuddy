// The rides of a look back one after the other on the map there is, with a bar at its lower edge. On a phone
// the map is enlarged for it; Back, Escape and its button close both. replayMap.js draws.
import { riddenParts } from '../lib/lookBack.js';
import { lookBackWords } from '../lib/lookBackWords.js';
import { replayAt, replayTimeline } from '../lib/replayTimeline.js';
import * as i18n from './i18n.js';
import { hideElement, mapExpandButton, setVisible, showElement } from './dom.js';
import { everyFrame } from './everyFrame.js';
import { LOOK_BACK_LEFT, whenAnnounced } from './events.js';
import { liftLine, selectedLine } from './lineSelection.js';
import * as dom from './lookBackDom.js';
import { isMobileLayout, map, rememberCamera } from './map.js';
import { collapseMap, isPhoneMapOpen } from './mapExpand.js';
import { closeReplayMap, drawMoment, lookAtRide, openReplayMap } from './replayMap.js';
import { readInTurn, withNewestLinks } from './rideFiles.js';
import { openLayers, pushLayer, releaseLayer, whenLayersChange } from './router.js';

/** @typedef {import('../lib/lookBack.js').LookBack} LookBack */
/** @typedef {import('../lib/lookBack.js').Photo} Photo */

const t = i18n.t;

/** Short rides follow each other faster than anybody could listen to. */
const SECONDS_BETWEEN_WORDS = 4;
const SLIDER_STEP = 0.1;
const KEY_SECONDS = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 };
const KEY_RIDES = { PageUp: 1, PageDown: -1 };

const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

/**
 * @typedef {{
 *   lookBack: LookBack, timeline: import('../lib/replayTimeline.js').Timeline,
 *   images: Map<Photo, HTMLImageElement>, below: (() => void)[], hasEnlarged: boolean,
 *   goBack: () => void, reading: AbortController, selected: string,
 *   markPart: (partId: string) => void,
 * }} Played `images`: those that are loaded; `below`: what was open before it; `selected`: the part that
 *   was selected on the map
 */

/** @type {Played | undefined} */
let played;
let second = 0;
const NOTHING_SHOWN = { index: -1, isOver: false };
let shown = NOTHING_SHOWN;
let said = { text: '', atSecond: 0 };
/** Ends the playing, while it plays. @type {(() => void) | undefined} */
let stopPlaying;

const isOver = () => second >= played.timeline.seconds;

/** "Day 3 of 8 · Colmar – Triberg · 212 km", and at the end what it was in all. */
function textAt(index) {
  const { lookBack } = played;
  const words = lookBackWords({ t, locale: i18n.intlLocale() });
  if (isOver() && !reducedMotion.matches) return words.replayEnd(lookBack);
  return words.replayed(lookBack, riddenParts(lookBack)[index]);
}

/** Each ride once, and only while it goes on by itself: the slider says where it is moved to. */
function announce(text) {
  const isTooSoon = second - said.atSecond < SECONDS_BETWEEN_WORDS && said.text && !isOver();
  if (!stopPlaying || text === said.text || isTooSoon) return;
  said = { text, atSecond: second };
  dom.replayStatus.textContent = text;
}

/** Where on the way in minutes and seconds, or else the rides alone. */
function describeSlider() {
  const text = dom.replayText.textContent;
  const [minutes, seconds] = [Math.floor(second / 60), Math.floor(second % 60)];
  const time = `${minutes}:${String(seconds).padStart(2, '0')}`;
  dom.replayPlace.setAttribute(
    'aria-valuetext',
    reducedMotion.matches ? text : `${time} · ${text}`,
  );
}

/** @param {import('../lib/replayTimeline.js').Stop[]} stops @returns {import('./replayMap.js').Shown[]} those whose picture is loaded */
const loadedOf = (stops) =>
  stops.flatMap(({ photo, share }) => {
    const image = played.images.get(photo);
    return image ? [{ image, share }] : [];
  });

/** On the map the picture it stands still for; without movement those of the whole ride in the bar. */
function draw({ index, share, held }) {
  const { stops } = played.timeline.spans[index];
  if (!reducedMotion.matches) {
    drawMoment({ index, share, shown: loadedOf(stops.filter(({ photo }) => photo === held)) });
    return;
  }
  drawMoment({ index, share: 1, shown: [] });
  dom.replayPictures.replaceChildren(...loadedOf(stops).map(({ image }) => image));
}

/** Another ride has begun, or it was the last one. */
function showRide(index) {
  shown = { index, isOver: isOver() };
  const { partId } = played.timeline.spans[index];
  map.getContainer().dataset.replayed = partId;
  played.markPart(partId);
  dom.replayText.textContent = textAt(index);
  describeSlider();
  lookAtRide(index);
}

function show() {
  const now = replayAt(played.timeline, second);
  const { index } = now;
  draw(now);
  if (index !== shown.index || isOver() !== shown.isOver) showRide(index);
  dom.replayPlace.value = String(reducedMotion.matches ? index : second);
  announce(dom.replayText.textContent);
}

function showButton() {
  const isPlaying = stopPlaying !== undefined;
  const label = t(isPlaying ? 'replay.pause' : 'replay.open');
  dom.replayPlayIcon.setAttribute('href', `icons.svg#${isPlaying ? 'pause' : 'play'}`);
  dom.playReplayButton.setAttribute('aria-label', label);
  dom.playReplayButton.title = label;
}

function pause() {
  stopPlaying?.();
  stopPlaying = undefined;
  showButton();
}

function playOn(seconds) {
  second = Math.min(second + seconds, played.timeline.seconds);
  show();
  if (isOver()) pause();
}

function play() {
  if (isOver()) second = 0;
  said = { text: '', atSecond: 0 };
  stopPlaying = everyFrame(playOn);
  showButton();
}

function goTo(next) {
  pause();
  second = Math.min(Math.max(0, next), played.timeline.seconds);
  show();
  describeSlider();
}

const startOf = (index) => played.timeline.spans[index].fromSecond;

/** Without movement the slider goes from ride to ride, else through the time it takes. */
function setScale() {
  const { spans, seconds } = played.timeline;
  const isByRide = reducedMotion.matches;
  setVisible(dom.playReplayButton, !isByRide);
  dom.replayPictures.replaceChildren();
  const hasPictures = spans.some(({ stops }) => stops.length > 0);
  setVisible(dom.replayPictures, isByRide && hasPictures);
  dom.replayPlace.max = String(isByRide ? spans.length - 1 : seconds);
  dom.replayPlace.step = String(isByRide ? 1 : SLIDER_STEP);
}

function moveByKey(event) {
  if (reducedMotion.matches) return;
  const { spans } = played.timeline;
  const rides = KEY_RIDES[event.key];
  const seconds = KEY_SECONDS[event.key];
  if (!rides && !seconds) return;
  event.preventDefault();
  if (seconds) {
    goTo(second + seconds);
    return;
  }
  const { index } = replayAt(played.timeline, second);
  // Forward from the last one there is only the end.
  const next = Math.max(0, index + rides);
  goTo(next < spans.length ? startOf(next) : played.timeline.seconds);
}

/** A picture of its own for the map: it moves into it. */
async function loadThumbnail({ url, thumbUrl }) {
  const image = new Image();
  image.alt = '';
  image.src = thumbUrl ?? url;
  try {
    await image.decode();
  } catch {
    // Photos older than thumbnails have a signed thumbUrl to a missing blob.
    image.src = url;
    await image.decode();
  }
  return image;
}

async function readPictures({ timeline, images, reading: { signal } }) {
  await readInTurn({
    sources: timeline.spans.flatMap(({ stops }) => stops.map(({ photo }) => photo)),
    signal,
    read: async (photo) => {
      const image = await loadThumbnail(withNewestLinks(photo));
      if (signal.aborted) return;
      images.set(photo, image);
      if (!stopPlaying) show();
    },
  });
}

function closeReplay() {
  if (!played) return;
  pause();
  const { goBack, hasEnlarged, markPart, reading } = played;
  // Another one may have been selected in the list beside it.
  const selected = selectedLine() || played.selected;
  played = undefined;
  reading.abort();
  closeReplayMap();
  delete map.getContainer().dataset.replayed;
  hideElement(dom.replay);
  releaseLayer(closeReplay);
  if (hasEnlarged) collapseMap();
  goBack();
  liftLine(selected);
  markPart(selected);
  dom.replayButton.focus();
}

/**
 * Begins with the part that is selected.
 *
 * @param {{ lookBack: LookBack, markPart?: (partId: string) => void }} shown one with a ridden part
 */
export function openReplay({ lookBack, markPart = () => {} }) {
  closeReplay();
  const goBack = rememberCamera();
  const hasEnlarged = isMobileLayout() && !isPhoneMapOpen();
  if (hasEnlarged) mapExpandButton.click();
  const parts = riddenParts(lookBack);
  const timeline = replayTimeline(parts);
  played = {
    lookBack,
    markPart,
    timeline,
    goBack,
    hasEnlarged,
    images: new Map(),
    below: openLayers(),
    reading: new AbortController(),
    selected: selectedLine(),
  };
  second = timeline.spans.find(({ partId }) => partId === played.selected)?.fromSecond ?? 0;
  shown = NOTHING_SHOWN;
  dom.replayStatus.textContent = '';
  // One line lifted would lie over the others that wait.
  liftLine('');
  showElement(dom.replay);
  setScale();
  pushLayer(closeReplay);
  openReplayMap({
    spans: timeline.spans.map((span, index) => ({ ...parts[index], ...span })),
    controls: dom.replay,
  });
  show();
  readPictures(played);
  if (reducedMotion.matches) {
    dom.replayPlace.focus();
    return;
  }
  play();
  dom.playReplayButton.focus();
}

/** The panel behind it was closed, or the map made small again. */
function closeWithWhatIsBelow() {
  if (played?.below.some((layer) => !openLayers().includes(layer))) closeReplay();
}

export function setup() {
  dom.playReplayButton.addEventListener('click', () => (stopPlaying ? pause() : play()));
  dom.replayPlace.addEventListener('input', () => {
    const value = Number(dom.replayPlace.value);
    goTo(reducedMotion.matches ? startOf(value) : value);
  });
  dom.replayPlace.addEventListener('keydown', moveByKey);
  dom.closeReplayButton.addEventListener('click', closeReplay);
  dom.replay.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape') return;
    // What is behind it stays open.
    event.preventDefault();
    closeReplay();
  });
  reducedMotion.addEventListener('change', () => {
    if (!played) return;
    setScale();
    goTo(second);
  });
  whenLayersChange(closeWithWhatIsBelow);
  whenAnnounced(LOOK_BACK_LEFT, closeReplay);
}
