// What "Take along" says of a look back: how much is in it, and which of its photos could not be loaded.
import { photoKey } from '../lib/collectionView.js';
import { lookBackWords } from '../lib/lookBackWords.js';
import * as i18n from './i18n.js';

const wordsNow = () => lookBackWords({ t: i18n.t, locale: i18n.intlLocale() });

/** @param {import('../lib/lookBack.js').LookBack} lookBack @param {number} photoCount */
export const contentOf = (lookBack, photoCount) => [
  wordsNow().totals(lookBack)[0].text,
  // The book of a year has none, though its rides do.
  i18n.t(photoCount > 0 ? 'takeAlong.photos' : 'takeAlong.noPhotos', { count: photoCount }),
];

/** "Photos: Day 3" for each part some are missing of. @param {import('../lib/lookBack.js').LookBack} lookBack @param {{ tourId: string, imageId: string }[]} missing */
export function photoNames(lookBack, missing) {
  const words = wordsNow();
  const keys = missing.map(photoKey);
  const inParts = lookBack.parts.filter(({ pictures }) =>
    pictures.some((photo) => keys.includes(photoKey(photo))),
  );
  const named = inParts.map((part) =>
    i18n.t('lookBack.photosOf', { name: words.listed(lookBack, part) }),
  );
  const inPart = inParts.flatMap(({ pictures }) => pictures).map(photoKey);
  // The cover may be a photo that no part shows.
  return keys.every((key) => inPart.includes(key)) ? named : [i18n.t('share.photo'), ...named];
}
