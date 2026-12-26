// The page to pass on: a look back as one HTML file.
import { photoKey, uniquePhotos } from '../lib/collectionView.js';
import { storyPage } from '../lib/storyPage.js';
import { pageFileName } from '../lib/takeAlongFiles.js';
import * as i18n from './i18n.js';
import { lookBackToPassOn } from './lookBackToPassOn.js';
import { openMakeDialog } from './makeDialog.js';
import { contentOf, photoNames } from './takeAlongWords.js';
import { saveFile } from './saveFile.js';

/** @typedef {import('../lib/lookBack.js').LookBack} LookBack */

const t = i18n.t;

// Twice as wide as the page shows it is sharp enough, and a file of sixty photos can still be sent.
const LONGEST_SIDE = 1280;
const PHOTO_TYPE = 'image/jpeg';
const PHOTO_QUALITY = 0.8;

/** @param {Blob} photo @returns {Promise<string>} */
const asDataUrl = (photo) =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.addEventListener('load', () => resolve(String(reader.result)));
    reader.addEventListener('error', () => reject(reader.error));
    reader.readAsDataURL(photo);
  });

/** @param {Blob} photo */
async function smallerPhoto(photo) {
  const image = await createImageBitmap(photo);
  const scale = Math.min(1, LONGEST_SIDE / Math.max(image.width, image.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(scale * image.width);
  canvas.height = Math.round(scale * image.height);
  const context = canvas.getContext('2d');
  context.imageSmoothingQuality = 'high';
  context.drawImage(image, 0, 0, canvas.width, canvas.height);
  image.close();
  return canvas.toDataURL(PHOTO_TYPE, PHOTO_QUALITY);
}

/** One that cannot be decoded here stays as it is. @param {Blob} photo */
const pictureOf = (photo) =>
  smallerPhoto(photo).catch((error) => {
    console.warn(error);
    return asDataUrl(photo);
  });

/** @param {LookBack} lookBack */
const photosOf = ({ cover, parts }) =>
  uniquePhotos([...(cover ? [cover] : []), ...parts.flatMap(({ pictures }) => pictures)]);

/** @param {import('./makeDialog.js').Making} making @param {LookBack} lookBack */
async function makePage(making, lookBack) {
  const { signal, load } = making;
  const { lookBack: shown, problem } = await lookBackToPassOn(lookBack, making);
  if (problem) return { problem: t(problem) };
  const { files, missing } = await load(photosOf(shown));
  const pictures = new Map();
  // One after the other: a photo ready to be drawn takes megabytes.
  for (const { source, blob } of files) {
    signal.throwIfAborted();
    pictures.set(photoKey(source), await pictureOf(blob));
  }
  const page = storyPage({
    lookBack: shown,
    language: { t, locale: i18n.intlLocale() },
    lang: i18n.getLocale(),
    pictures,
  });
  signal.throwIfAborted();
  saveFile(new File([page], pageFileName(lookBack.name), { type: 'text/html' }));
  return { status: t('takeAlong.done'), missing: photoNames(shown, missing) };
}

/** @param {LookBack} lookBack */
export function take(lookBack) {
  const { length: count } = photosOf(lookBack);
  openMakeDialog({
    title: t('takeAlong.page'),
    text: t('takeAlong.pageHint'),
    content: contentOf(lookBack, count),
    action: t('takeAlong.make'),
    make: (making) => makePage(making, lookBack),
  });
}
