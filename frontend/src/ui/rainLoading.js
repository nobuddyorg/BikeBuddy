// Fetches rain pictures and reads what their pixels say. The service asks for restraint: two at a time,
// and no more once it is clear that it is down.
import { readLevels } from '../lib/rainPixels.js';

const AT_A_TIME = 2;
/** One error took the real service half a minute. */
const TIMEOUT_MS = 15_000;
/** So many without a single picture before them, and the service is down. */
const FAILURES_TO_GIVE_UP = 3;

/** An error of the service is a page of XML, of which an image only says that it is none. */
function loadImage({ url, signal }) {
  const image = new Image();
  // Without cookies, and so that its pixels may be read.
  image.crossOrigin = 'anonymous';
  return new Promise((resolve, reject) => {
    const giveUp = () => {
      image.src = '';
      reject(new Error('no picture'));
    };
    const timer = setTimeout(giveUp, TIMEOUT_MS);
    signal.addEventListener('abort', giveUp, { once: true });
    const settle = (answer) => () => {
      clearTimeout(timer);
      signal.removeEventListener('abort', giveUp);
      answer(image);
    };
    image.addEventListener('load', settle(resolve), { once: true });
    image.addEventListener('error', settle(reject), { once: true });
    image.src = url;
  });
}

function readImage(image, { canvas, scale, size }) {
  const { width, height } = size;
  // Of another size, its pixels would be those of other places.
  if (image.naturalWidth !== width || image.naturalHeight !== height) throw new Error('no picture');
  // A new size clears it as well.
  Object.assign(canvas, { width, height });
  const context = canvas.getContext('2d', { willReadFrequently: true });
  context.drawImage(image, 0, 0);
  return readLevels(context.getImageData(0, 0, width, height).data, scale);
}

/**
 * Loads them in this order, but first the one that is looked at.
 *
 * @param {{
 *   pictures: import('../lib/rainPictures.js').Picture[],
 *   size: { width: number, height: number },
 *   urlOf: (picture: import('../lib/rainPictures.js').Picture) => string,
 *   lookedAt: () => string | undefined,
 *   onPicture: (picture: { id: string, levels?: Uint8Array }) => void,
 *   onEnd: (end: { isDown: boolean }) => void,
 * }} wanted `lookedAt` answers an id; a picture without `levels` could not be had
 * @returns {() => void} stops it; nothing is heard of it any more
 */
export function loadPictures({ pictures, size, urlOf, lookedAt, onPicture, onEnd }) {
  const waiting = new Map(pictures.map((picture) => [picture.id, picture]));
  const abort = new AbortController();
  const { signal } = abort;
  const canvas = document.createElement('canvas');
  let failures = 0;
  let hasAny = false;
  const isDown = () => !hasAny && failures >= FAILURES_TO_GIVE_UP;

  async function load({ id, scale, ...picture }) {
    try {
      const image = await loadImage({ url: urlOf(picture), signal });
      const levels = readImage(image, { canvas, scale, size });
      hasAny = true;
      return { id, levels };
    } catch {
      failures += 1;
      return { id };
    }
  }

  async function loadInTurn() {
    while (waiting.size > 0 && !isDown()) {
      const picture = waiting.get(lookedAt()) ?? waiting.values().next().value;
      waiting.delete(picture.id);
      const loaded = await load(picture);
      if (signal.aborted) return;
      onPicture(loaded);
    }
  }

  Promise.all(Array.from({ length: AT_A_TIME }, loadInTurn)).then(() => {
    if (!signal.aborted) onEnd({ isDown: isDown() });
  });
  return () => abort.abort();
}
