// What a collection or a trip looks like in a list: its cover, on hills that stay where there is none.
import { choiceForId } from '../lib/collectionSummaries.js';

const SVG_NAMESPACE = 'http://www.w3.org/2000/svg';
// From the back to the front, each over the one before.
const HILLS = ['M0 78 34 46 58 66 104 24 160 80V120H0Z', 'M0 96Q80 74 160 100V120H0Z'];
/** The colours of the sky, the hills and the land. */
const LANDSCAPES = [
  ['#a9d2ec', '#7d8fa3', '#4f7a4a'],
  ['#d9c2e0', '#75688f', '#37455c'],
  ['#7fb4dc', '#5f8f86', '#3d6b47'],
  ['#c9d8a8', '#7f9a5a', '#3f6b52'],
  ['#f0a36b', '#6a4e6b', '#3a2838'],
  ['#8a9bc4', '#4c5a7d', '#2d4a45'],
];

function createHills([sky, ...colours]) {
  const hills = document.createElementNS(SVG_NAMESPACE, 'svg');
  hills.setAttribute('viewBox', '0 0 160 120');
  hills.setAttribute('preserveAspectRatio', 'xMidYMax slice');
  hills.setAttribute('aria-hidden', 'true');
  hills.style.background = sky;
  for (const [index, path] of HILLS.entries()) {
    const hill = document.createElementNS(SVG_NAMESPACE, 'path');
    hill.setAttribute('d', path);
    hill.style.fill = colours[index];
    hills.append(hill);
  }
  return hills;
}

function createCover({ coverUrl, sizePx }) {
  const image = document.createElement('img');
  image.alt = '';
  image.loading = 'lazy';
  image.width = sizePx;
  image.height = sizePx;
  image.src = coverUrl;
  // The photo may be gone, or there is no network.
  image.addEventListener('error', () => image.remove());
  return image;
}

/** The picture of a collection or a trip, as large as what it is put in. @param {{ id: string, coverUrl?: string, sizePx: number }} look */
export function createPicture({ id, coverUrl, sizePx }) {
  const picture = document.createElement('span');
  picture.className = 'collection-picture';
  picture.append(
    createHills(choiceForId(id, LANDSCAPES)),
    ...(coverUrl ? [createCover({ coverUrl, sizePx })] : []),
  );
  return picture;
}
