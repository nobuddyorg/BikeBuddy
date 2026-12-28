// The photos of a look back full screen, one after the other.
import { photoKey } from '../lib/collectionView.js';
import { slidesOf } from '../lib/lookBack.js';
import { openSlides } from './lightbox.js';
import { readRides } from './lookBackData.js';
import { renewLinks, tourIdsOf, withNewestLinks } from './rideFiles.js';

/** @typedef {import('../lib/lookBack.js').Photo} Photo */

async function renew(photos, shown) {
  await renewLinks([shown]);
  return photos.map(withNewestLinks);
}

/** From the first photo on, or from one that was tapped. @param {{ lookBack: import('../lib/lookBack.js').LookBack }} shown @param {Photo} [first] */
export async function openSlideShow({ lookBack }, first) {
  const photos = slidesOf(lookBack);
  const shownFirst = photoKey(first ?? photos[0]);
  // What was drawn an hour ago has links that ran out.
  await readRides(tourIdsOf(photos));
  openSlides({
    photos: photos.map(withNewestLinks),
    index: photos.findIndex((photo) => photoKey(photo) === shownFirst),
    renew,
  });
}
