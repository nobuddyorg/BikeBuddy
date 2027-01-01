// The map behind the lines of a picture to share: OpenStreetMap's raster tiles, the ones the app's
// map shows. Read only while a picture is made, one small grid, and kept for the session.
import { tileGrid } from '../lib/shareTiles.js';

// Tiles of several pictures: one picture asks for at most sixty, and a session may share many.
const MOST_CACHED = 256;
// A picture without its map is better than none: no server is waited for longer.
const MOST_WAIT_MS = 10_000;

const cache = new Map();

function tileImage(/** @type {string} */ url) {
  const known = cache.get(url);
  if (known) return known;
  const image = new Promise((resolve, reject) => {
    const tile = new Image();
    // The picture must stay exportable: the server answers CORS, or the tiles are left out.
    tile.crossOrigin = 'anonymous';
    const giveUp = () => {
      clearTimeout(waiting);
      cache.delete(url);
      reject(new Error(`The tile did not answer: ${url}`));
    };
    const waiting = setTimeout(giveUp, MOST_WAIT_MS);
    tile.onload = () => {
      clearTimeout(waiting);
      resolve(tile);
    };
    tile.onerror = giveUp;
    tile.src = url;
  });
  // The oldest goes first, for Map remembers the order they were asked in.
  if (cache.size >= MOST_CACHED) cache.delete(cache.keys().next().value);
  cache.set(url, image);
  return image;
}

/**
 * The map behind the lines, every tile where it lands on the picture; none at all when one cannot
 * be read, which the picture survives on its drawn ground. Fails with `share.mapFailed`.
 *
 * @param {ReturnType<import('../lib/shareLayout.js').shareLayout>} layout the one the picture is drawn on
 * @returns {Promise<{ tiles: { image: HTMLImageElement, url: string, x: number, y: number, side: number }[], problem: string }>} tiles
 *   placed by that very layout's transform
 */
export async function mapBehind(layout) {
  const grid = tileGrid({ transform: layout.transform, map: layout.map });
  if (!grid) return { tiles: [], problem: '' };
  try {
    const images = await Promise.all(grid.tiles.map(({ url }) => tileImage(url)));
    return {
      tiles: grid.tiles.map((tile, index) => ({ ...tile, image: images[index] })),
      problem: '',
    };
  } catch (error) {
    console.warn(error);
    return { tiles: [], problem: 'share.mapFailed' };
  }
}
