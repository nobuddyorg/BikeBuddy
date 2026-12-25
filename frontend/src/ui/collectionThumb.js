import { lineColour } from '../lib/lineColours.js';

// Three are enough to tell a collection by its lines.
const MOST_STRIPES = 3;

/** The colours of its lines, for a collection without a picture. @param {number} tourCount */
export function stripes(tourCount) {
  if (tourCount === 0) return 'none';
  const count = Math.min(MOST_STRIPES, tourCount);
  const bands = Array.from({ length: count }, (_, index) => {
    const { colour } = lineColour(index);
    return `${colour} ${(100 * index) / count}% ${(100 * (index + 1)) / count}%`;
  });
  return `linear-gradient(160deg, ${bands.join(', ')})`;
}

/** Its cover, small; the colours stay if there is none, or if its photo is gone. */
export function createThumb({ coverUrl, tourCount }) {
  const thumb = document.createElement('span');
  thumb.className = 'collection-thumb';
  thumb.style.backgroundImage = stripes(tourCount);
  if (!coverUrl) return thumb;
  const image = document.createElement('img');
  image.alt = '';
  image.loading = 'lazy';
  image.src = coverUrl;
  image.addEventListener('error', () => image.remove());
  thumb.append(image);
  return thumb;
}
