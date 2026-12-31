// @ts-check

/** @typedef {{ x: number, y: number, width: number, height: number }} Rectangle */
/** @typedef {{ turn: number, scale: number, left: number, top: number }} Transform */
/** @typedef {{ url: string, x: number, y: number, side: number }} Placed a tile: its address, and where its top-left corner lands on the picture */

const TILE_PX = 256;
const FULL_TURN = 2 * Math.PI;
// One picture at a time, and only this small: what asking for tiles to share asks of OpenStreetMap.
const LEAST_ZOOM = 2;
const MOST_ZOOM = 17;
const MOST_TILES = 60;
// Drawn much more than twice their size the tiles are only blur: the trip is too small for a map.
const MOST_STRETCH = 2;

const strideOf = (/** @type {number} */ zoom) => FULL_TURN / 2 ** zoom;

// How much wider than their own pixels the zoom's tiles are drawn: 1 when it fits exactly.
const stretchOf = (/** @type {number} */ scale, /** @type {number} */ zoom) =>
  (Math.PI * scale) / 2 ** (zoom + 7);

/** The zoom whose tiles are as fine as the picture draws, kept to what a picture may ask. */
const zoomFor = (/** @type {number} */ scale) =>
  Math.min(MOST_ZOOM, Math.max(LEAST_ZOOM, Math.round(Math.log2((Math.PI * scale) / 2 ** 7))));

/**
 * The tiles to read for the map behind the lines, on the same Mercator plane the lines are drawn
 * in: whatever the zoom, a place of the earth lands where the lines put it. None at all where
 * there is no scale, where the tiles would be drawn only blurred, or where a picture may not ask
 * for so many.
 *
 * @param {{ transform: Transform, map: Rectangle, mostTiles?: number }} drawing
 * @returns {{ zoom: number, stretch: number, tiles: Placed[] } | undefined}
 */
export function tileGrid({ transform, map, mostTiles = MOST_TILES }) {
  const { left, top, scale } = transform;
  if (!Number.isFinite(scale) || scale <= 0) return undefined;
  let zoom = zoomFor(scale);
  if (stretchOf(scale, zoom) > MOST_STRETCH) return undefined;
  let tiles = tilesOn({ left, top, scale, map, zoom });
  // Coarser tiles rather than more of them, while they stay fine enough to be worth drawing.
  while (tiles.length > mostTiles && zoom > LEAST_ZOOM) {
    zoom -= 1;
    if (stretchOf(scale, zoom) > MOST_STRETCH) return undefined;
    tiles = tilesOn({ left, top, scale, map, zoom });
  }
  return tiles.length > mostTiles ? undefined : { zoom, stretch: stretchOf(scale, zoom), tiles };
}

/** @returns {Placed[]} every tile whose bitmap meets the map, with where its top-left corner lands */
function tilesOn({ left, top, scale, map, zoom }) {
  const stride = strideOf(zoom);
  const side = TILE_PX * stretchOf(scale, zoom);
  const columnOf = (/** @type {number} */ px) =>
    Math.floor(((px - left) / scale + Math.PI) / stride);
  const rowOf = (/** @type {number} */ py) => Math.floor(((py - top) / scale + Math.PI) / stride);
  const firstColumn = columnOf(map.x);
  const lastColumn = columnOf(map.x + map.width);
  // Over ±85.05° the plane is over: the poles have no rows.
  const firstRow = Math.max(0, rowOf(map.y));
  const lastRow = Math.min(2 ** zoom - 1, rowOf(map.y + map.height));
  const across = 2 ** zoom;
  const tiles = [];
  for (let x = firstColumn; x <= lastColumn; x += 1) {
    for (let y = firstRow; y <= lastRow; y += 1) {
      tiles.push({
        // A route over the date line counts columns past the grid's edge: they are read from the first one.
        url: `https://tile.openstreetmap.org/${zoom}/${((x % across) + across) % across}/${y}.png`,
        x: left + scale * (x * stride - Math.PI),
        y: top + scale * (y * stride - Math.PI),
        side,
      });
    }
  }
  return tiles;
}
