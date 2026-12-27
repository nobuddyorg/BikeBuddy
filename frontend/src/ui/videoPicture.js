// Each picture of the video of a replay, drawn as the picture to share is: photos on top, below them the
// lines as far as they are ridden, and no map.
import { photoKey } from '../lib/collectionView.js';
import { formatDistance } from '../lib/format.js';
import { lengthKm } from '../lib/hideHome.js';
import { lookBackWords } from '../lib/lookBackWords.js';
import { replayAt, stopsUntil } from '../lib/replayTimeline.js';
import { wayUntil } from '../lib/riddenWay.js';
import { brightColour, GROUND } from '../lib/shareColours.js';
import { cutShort, photoCrop, shareLayout } from '../lib/shareLayout.js';
import { secondOfReplay } from '../lib/videoPlan.js';
import * as i18n from './i18n.js';
import {
  drawLine,
  drawPhoto,
  drawText,
  FIGURE_COLOUR,
  LINE_WIDTH,
  measureWith,
  QUIET_COLOUR,
  TITLE_COLOUR,
} from './sharePicture.js';

/** @typedef {import('../lib/lookBack.js').LookBack} LookBack */
/** @typedef {import('../lib/lookBack.js').Part} Part */
/** @typedef {import('../lib/lookBack.js').Photo} Photo */

const t = i18n.t;

const ALL_PHOTO = { width: 4, height: 3 };
/** What is still to come. */
const WAITING_OPACITY = 0.3;
const RIDER_RADIUS = 21;
const RIDER_EDGE = 6;
const FADE_SECONDS = 0.4;
/** Its place is kept; what stands there changes. */
const SOME_TEXT = '–';

const asPairs = (parts) => parts.map((part) => part.map(({ x, y }) => [x, y]));
const asPoints = (lines) => lines.map((line) => line.map(([x, y]) => ({ x, y })));

/** What the video says of its rides. */
function textsOf({ lookBack, parts }) {
  const locale = i18n.intlLocale();
  const words = lookBackWords({ t, locale });
  const kms = parts.map(({ lines, figures }) => figures.km ?? lengthKm(lines));
  const distanceAt = ({ index, share }) => {
    const before = kms.slice(0, index).reduce((sum, km) => sum + km, 0);
    return formatDistance(before + share * kms[index], locale);
  };
  const names = parts.map((part, index) =>
    words.replayed(lookBack, { ...part, figures: { km: kms[index] } }),
  );
  const [{ text: end }] = words.totals(lookBack);
  return { distanceAt, names, end };
}

/** A photo in the size of its frame, once for all pictures of the video. */
function framed(image, { width, height }) {
  const canvas = document.createElement('canvas');
  Object.assign(canvas, { width, height });
  const crop = photoCrop({ photo: image, frame: { width, height } });
  drawPhoto({
    context: canvas.getContext('2d'),
    image,
    photo: { x: 0, y: 0, width, height, crop },
  });
  return canvas;
}

function drawRider({ context, here: [x, y], colour }) {
  context.beginPath();
  context.arc(x, y, RIDER_RADIUS, 0, 2 * Math.PI);
  context.fillStyle = TITLE_COLOUR;
  context.fill();
  context.beginPath();
  context.arc(x, y, RIDER_RADIUS - RIDER_EDGE, 0, 2 * Math.PI);
  context.fillStyle = brightColour(colour);
  context.fill();
}

/** All that never changes: the title, the credit, and the lines that are still to come. */
function drawBackground({ context, layout }) {
  context.fillStyle = GROUND;
  context.fillRect(0, 0, layout.width, layout.height);
  context.globalAlpha = WAITING_OPACITY;
  for (const line of layout.lines) drawLine({ context, width: LINE_WIDTH, line });
  context.globalAlpha = 1;
  for (const box of layout.title) drawText({ context, box, colour: TITLE_COLOUR });
  for (const box of [layout.brand, layout.credit]) drawText({ context, box, colour: QUIET_COLOUR });
}

const canvasLike = ({ width, height }) =>
  Object.assign(document.createElement('canvas'), { width, height });

/**
 * @param {{
 *   canvas: HTMLCanvasElement, format: string, lookBack: LookBack, parts: Part[],
 *   timeline: import('../lib/replayTimeline.js').Timeline, hasPhotos: boolean,
 * }} video `lookBack` as others may see it, `parts` those of the timeline; its cover is there until the
 *   first picture
 */
export function videoPicture(video) {
  const { canvas, format, lookBack, parts, timeline, hasPhotos } = video;
  const context = canvas.getContext('2d');
  const measure = measureWith(context);
  const { distanceAt, names, end } = textsOf({ lookBack, parts });
  const layout = shareLayout({
    format,
    lines: parts.map(({ lines, colour, dashed }) => ({ parts: lines, colour, dashed })),
    title: lookBack.name,
    date: SOME_TEXT,
    // The longest there will be: it says how much room is needed.
    figures: [
      { value: distanceAt({ index: parts.length - 1, share: 1 }), label: t('detail.distance') },
    ],
    measure,
    ...(hasPhotos && { photo: ALL_PHOTO }),
  });
  Object.assign(canvas, { width: layout.width, height: layout.height });
  const background = canvasLike(layout);
  drawBackground({ context: background.getContext('2d'), layout });
  // On paper as on the map: how far it is to each point stays as it is.
  const ways = timeline.spans.map(({ way }, index) => ({
    ...way,
    lines: asPairs(layout.lines[index].parts),
  }));
  /** By `photoKey`. @type {Map<string, HTMLCanvasElement>} */
  const photos = new Map();
  let drawnWhole = 0;

  const drawRidden = (into, { index, share }) => {
    const { lines, here } = wayUntil(ways[index], share);
    const line = { ...layout.lines[index], parts: asPoints(lines) };
    drawLine({ context: into, width: LINE_WIDTH, line });
    return here;
  };

  /** Rides that are over are part of the background from then on. */
  function drawLines({ index, share }) {
    for (const over of ways.keys()) {
      if (over < drawnWhole || over >= index) continue;
      drawRidden(background.getContext('2d'), { index: over, share: 1 });
      drawnWhole = over + 1;
    }
    context.drawImage(background, 0, 0);
    const here = drawRidden(context, { index, share });
    drawRider({ context, here, colour: parts[index].colour });
  }

  /** The last two that it stood still for: one goes over into the other. */
  function drawPhotos(second) {
    const { cover } = lookBack;
    const stops = [
      ...(cover ? [{ photo: cover, fromSecond: 0 }] : []),
      ...stopsUntil(timeline, second),
    ].filter(({ photo }) => photos.has(photoKey(photo)));
    const last = stops[stops.length - 1];
    if (!last) return;
    for (const { photo } of stops.slice(-2)) {
      const isLast = photo === last.photo;
      const opacity = Math.min(1, (second - last.fromSecond) / FADE_SECONDS);
      context.globalAlpha = isLast && stops.length > 1 ? opacity : 1;
      context.drawImage(photos.get(photoKey(photo)), 0, 0);
    }
    context.globalAlpha = 1;
  }

  function drawTexts({ index, share, isOver }) {
    const [box] = layout.date;
    const text = isOver ? end : names[index];
    const fits = (/** @type {string} */ words) => measure(words, box) <= box.width;
    const shown = fits(text) ? text : cutShort(text, fits);
    drawText({ context, box: { ...box, text: shown }, colour: QUIET_COLOUR });
    const [{ value, label }] = layout.figures;
    const distance = { ...value, text: distanceAt({ index, share }) };
    drawText({ context, box: distance, colour: FIGURE_COLOUR });
    drawText({ context, box: label, colour: QUIET_COLOUR });
  }

  return {
    /** @param {Photo} photo @param {ImageBitmap} image */
    addPhoto(photo, image) {
      photos.set(photoKey(photo), framed(image, layout.photo));
      image.close();
    },
    hasPhotos: () => photos.size > 0,
    /** @param {number} elapsed seconds since the video began */
    draw(elapsed) {
      const second = secondOfReplay(timeline, elapsed);
      const now = replayAt(timeline, second);
      drawLines(now);
      drawPhotos(second);
      drawTexts({ ...now, isOver: second === timeline.seconds });
    },
  };
}
