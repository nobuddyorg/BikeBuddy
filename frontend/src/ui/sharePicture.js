// The picture itself: drawn on a canvas, then handed to the device.
import { PLANNED_TINT } from '../lib/lineColours.js';
import { discsOn } from '../lib/shareDiscs.js';
import { brightColour, GROUND } from '../lib/shareColours.js';
import { darkenTiles } from '../lib/darkTiles.js';
import { pictureFileName } from '../lib/files.js';
import { saveFile } from './saveFile.js';

const FILE_TYPE = 'image/png';
const TITLE_FONT = '700 64px Archivo';

export const LINE_WIDTH = 9;
const THIN_LINE_WIDTH = 6;
// More than these lie over each other.
const MOST_WIDE_LINES = 10;
// The ground around each line and disc, so that they stay apart where they meet.
const CASING = 4;
const DASH = [26, 22];
// What is only planned: round dots, in pairs where the colour comes a second time.
const DOTS = [1, 19];
const PAIRS = [1, 19, 1, 40];
const TILE_HALF = 22;
const DISC_FONT_PX = 24;
// Round the number of what is only planned.
const RING = 4;

export const TITLE_COLOUR = '#ffffff';
export const FIGURE_COLOUR = '#ffc48f';
export const QUIET_COLOUR = '#cbd5e1';

// The quiet grid behind the lines where no map lies.
const GRID_WIDTH = 2;
const GRID_ALPHA = 0.3;

const fontOf = ({ face, fontPx }) => {
  const family = getComputedStyle(document.body).fontFamily;
  return face === 'title' ? `700 ${fontPx}px Archivo, ${family}` : `${fontPx}px ${family}`;
};

export function measureWith(context) {
  return (text, font) => {
    context.font = fontOf(font);
    return context.measureText(text).width;
  };
}

export function drawText({ context, box, colour }) {
  context.font = fontOf(box);
  context.fillStyle = colour;
  context.textAlign = 'left';
  context.textBaseline = 'middle';
  context.fillText(box.text, box.x, box.y + box.height / 2);
}

export function drawPhoto({ context, image, photo }) {
  const { x, y, width, height, crop } = photo;
  context.imageSmoothingQuality = 'high';
  context.drawImage(image, crop.x, crop.y, crop.width, crop.height, x, y, width, height);
  // A hill of the ground, where the photo ends.
  const bottom = y + height;
  context.beginPath();
  context.moveTo(x, bottom - 50);
  context.bezierCurveTo(
    x + 0.3 * width,
    bottom - 120,
    x + 0.65 * width,
    bottom + 30,
    x + width,
    bottom - 60,
  );
  context.lineTo(x + width, bottom + 1);
  context.lineTo(x, bottom + 1);
  context.fillStyle = GROUND;
  context.fill();
}

/** The grid, kept to the map: a line of it may reach past the edge. */
function drawGrid({ context, map, grid }) {
  const path = new Path2D();
  for (const part of grid.flatMap(({ parts }) => parts)) {
    part.forEach(({ x, y }, index) => (index === 0 ? path.moveTo(x, y) : path.lineTo(x, y)));
  }
  context.save();
  context.beginPath();
  context.rect(map.x, map.y, map.width, map.height);
  context.clip();
  context.lineWidth = GRID_WIDTH;
  context.strokeStyle = QUIET_COLOUR;
  context.globalAlpha = GRID_ALPHA;
  context.stroke(path);
  context.restore();
}

/** The tiles of the map, dark whatever the app's theme, and cut off at the map's edge. */
function drawTiles({ context, map, tiles }) {
  if (tiles.length === 0) return;
  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil(map.width);
  canvas.height = Math.ceil(map.height);
  const ground = canvas.getContext('2d', { willReadFrequently: true });
  ground.imageSmoothingQuality = 'high';
  for (const { image, x, y, side } of tiles) {
    const left = Math.floor(x - map.x);
    const top = Math.floor(y - map.y);
    // Whole pixels: between two soft edges the ground would shine through as a seam.
    const width = Math.ceil(x - map.x + side) - left;
    const height = Math.ceil(y - map.y + side) - top;
    ground.drawImage(image, left, top, width, height);
  }
  const pixels = ground.getImageData(0, 0, canvas.width, canvas.height);
  darkenTiles(pixels.data);
  ground.putImageData(pixels, 0, 0);
  context.drawImage(canvas, Math.round(map.x), Math.round(map.y));
}

function dashOf({ dashed, isPlanned }) {
  if (isPlanned) return dashed ? PAIRS : DOTS;
  return dashed ? DASH : [];
}

export function drawLine({ context, width, line }) {
  const { parts, colour } = line;
  const path = new Path2D();
  for (const part of parts) {
    part.forEach(({ x, y }, index) => (index === 0 ? path.moveTo(x, y) : path.lineTo(x, y)));
  }
  context.lineJoin = 'round';
  context.lineCap = 'round';
  context.setLineDash([]);
  context.lineWidth = width + 2 * CASING;
  context.strokeStyle = GROUND;
  context.stroke(path);
  context.lineWidth = width;
  context.strokeStyle = brightColour(colour);
  if (line.isPlanned) {
    context.globalAlpha = PLANNED_TINT;
    context.stroke(path);
    context.globalAlpha = 1;
  }
  context.setLineDash(dashOf(line));
  context.stroke(path);
}

function fillSquare({ context, centre, half, colour }) {
  context.fillStyle = colour;
  context.fillRect(centre.x - half, centre.y - half, 2 * half, 2 * half);
}

function drawDisc({ context, disc: { line, centre } }) {
  fillSquare({ context, centre, half: TILE_HALF + CASING, colour: GROUND });
  fillSquare({ context, centre, half: TILE_HALF, colour: brightColour(line.colour) });
  if (line.isPlanned) fillSquare({ context, centre, half: TILE_HALF - RING, colour: GROUND });
  context.font = fontOf({ face: 'title', fontPx: DISC_FONT_PX });
  context.fillStyle = line.isPlanned ? TITLE_COLOUR : GROUND;
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  context.fillText(String(line.number), centre.x, centre.y + 1);
}

/** Ready to be drawn; rejects if it cannot be read. @param {string} url @returns {Promise<ImageBitmap>} */
export async function loadPhoto(url) {
  // Kept from the gallery, the browser's copy lacks the header that lets a script read it.
  const response = await fetch(url, { cache: 'no-store' });
  if (!response.ok) throw new Error(`The photo answered ${response.status}`);
  return createImageBitmap(await response.blob());
}

/** The font of the titles; without it they are drawn in the one of the page. */
export const loadTitleFont = () => document.fonts.load(TITLE_FONT).catch(console.warn);

/**
 * @param {{
 *   canvas: HTMLCanvasElement,
 *   layout: ReturnType<import('../lib/shareLayout.js').shareLayout>,
 *   image?: ImageBitmap,
 *   tiles?: { image: HTMLImageElement, url: string, x: number, y: number, side: number }[],
 * }} drawing the layout as it was answered once, its `transform` also what the tiles were placed by
 */
export function drawSharePicture({ canvas, layout, image, tiles = [] }) {
  const context = canvas.getContext('2d');
  canvas.width = layout.width;
  canvas.height = layout.height;
  context.fillStyle = GROUND;
  context.fillRect(0, 0, layout.width, layout.height);
  drawGrid({ context, map: layout.map, grid: layout.grid });
  if (image) drawPhoto({ context, image, photo: layout.photo });
  drawTiles({ context, map: layout.map, tiles });
  const width = layout.lines.length > MOST_WIDE_LINES ? THIN_LINE_WIDTH : LINE_WIDTH;
  for (const line of layout.lines) drawLine({ context, width, line });
  if (layout.lines.length > 1) {
    const discs = discsOn({ lines: layout.lines, side: 2 * (TILE_HALF + CASING) });
    for (const disc of discs) drawDisc({ context, disc });
  }
  for (const box of layout.title) drawText({ context, box, colour: TITLE_COLOUR });
  for (const { value, label } of layout.figures) {
    drawText({ context, box: value, colour: FIGURE_COLOUR });
    drawText({ context, box: label, colour: QUIET_COLOUR });
  }
  for (const box of [...layout.date, layout.brand, layout.credit]) {
    drawText({ context, box, colour: QUIET_COLOUR });
  }
}

/** The picture on the canvas as it is now. @param {{ canvas: HTMLCanvasElement, title: string }} picture */
export async function pictureFile({ canvas, title }) {
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, FILE_TYPE));
  if (!blob) throw new Error('The browser made no file of the picture');
  return new File([blob], pictureFileName(title), { type: FILE_TYPE });
}

export const canShareFiles = () =>
  Boolean(navigator.canShare?.({ files: [new File([' '], 'a.png', { type: FILE_TYPE })] }));

/** Shares it where the browser shares files, else saves it. @param {File} file */
export async function handOverFile(file) {
  if (!navigator.canShare?.({ files: [file] })) {
    saveFile(file);
    return;
  }
  try {
    await navigator.share({ files: [file] });
  } catch (error) {
    // The rider closed the list of apps.
    if (error.name !== 'AbortError') throw error;
  }
}
