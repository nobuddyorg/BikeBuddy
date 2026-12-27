// The photo book: the pages of a look back, printed or saved as a PDF by the browser's own dialog.
import { photoKey } from '../lib/collectionView.js';
import { lineSvg } from '../lib/lineSvg.js';
import { riddenParts } from '../lib/lookBack.js';
import { lookBackWords } from '../lib/lookBackWords.js';
import { bookPages, photoRows, photosOfBook } from '../lib/photoBook.js';
import { datesOf, MAP_CREDIT } from '../lib/storyPage.js';
import * as i18n from './i18n.js';
import * as dom from './lookBackDom.js';
import { lookBackToPassOn } from './lookBackToPassOn.js';
import { openMakeDialog } from './makeDialog.js';
import { contentOf, photoNames } from './takeAlongWords.js';

/** @typedef {import('../lib/lookBack.js').LookBack} LookBack */

const t = i18n.t;

/** Hides the app from the printer (photo-book.css). */
const PRINTS = 'prints-book';
// Wide in units, so that lines and numbers are fine on paper.
const COVER_MAP = { width: 1000, height: 470 };
const DAY_MAP = { width: 1000, height: 340 };
/** Of a day without photos. */
const LARGE_MAP = { width: 1000, height: 1000 };

const appTitle = document.title;
let addresses = [];

function createElement(tag, className, ...content) {
  const element = document.createElement(tag);
  element.className = className;
  element.append(...content.filter(Boolean));
  return element;
}

const paragraph = (className, text) => text && createElement('p', className, text);

/** Ready to be printed; nothing for one the browser cannot show. @param {Blob} blob */
async function createImage(blob) {
  const address = URL.createObjectURL(blob);
  addresses.push(address);
  const image = document.createElement('img');
  image.alt = '';
  image.src = address;
  try {
    await image.decode();
    return image;
  } catch (error) {
    console.warn(error);
    return undefined;
  }
}

/** As a picture, so that nothing of it is read as a part of the page. */
async function createMap(parts, picture) {
  const markup = lineSvg(parts, picture);
  const image = markup && (await createImage(new Blob([markup], { type: 'image/svg+xml' })));
  return image && createElement('div', 'photo-book-map', image);
}

/** Side by side as high as each other, and none of them cut off. */
function createRow(images) {
  const ratios = images.map(({ naturalWidth, naturalHeight }) => naturalWidth / naturalHeight);
  const row = createElement('div', 'photo-book-row', ...images);
  images.forEach((image, index) => {
    // Below 1 in all, they would leave a part of the row empty.
    image.style.flex = `${100 * ratios[index]} 1 0`;
  });
  row.style.setProperty('--ratios', String(ratios.reduce((sum, ratio) => sum + ratio, 0)));
  return row;
}

function createPhotos(photos, images) {
  const shown = photos.map((photo) => images.get(photoKey(photo))).filter(Boolean);
  if (shown.length === 0) return '';
  const rows = photoRows(shown);
  const block = createElement('div', 'photo-book-photos', ...rows.map(createRow));
  block.dataset.rows = String(rows.length);
  return block;
}

async function createCover({ lookBack, words, images }) {
  const { cover, name, description } = lookBack;
  const map = await createMap(riddenParts(lookBack), { ...COVER_MAP, label: name });
  // It may be the photo of a day as well, which has its own.
  const image = cover && images.get(photoKey(cover))?.cloneNode();
  await image?.decode();
  const figures = words
    .totals(lookBack)
    .map(({ text, isNote }) => createElement('li', isNote ? 'photo-book-note' : '', text));
  return createElement(
    'section',
    'photo-book-page photo-book-cover',
    image,
    createElement('h1', '', name),
    paragraph('photo-book-dates', datesOf(lookBack, i18n.intlLocale())),
    createElement('ul', 'photo-book-figures', ...figures),
    paragraph('photo-book-text', description),
    map,
    createElement(
      'p',
      'photo-book-credit',
      createElement('span', '', t('takeAlong.madeWith')),
      map && createElement('span', '', MAP_CREDIT),
    ),
  );
}

function createHead({ lookBack, words }, part) {
  const facts = [words.date(part), ...words.figures(part).map(({ text }) => text)];
  const number = createElement('span', 'photo-book-number', String(part.number));
  number.style.setProperty('--line-colour', part.colour);
  return createElement(
    'div',
    'photo-book-head',
    number,
    createElement(
      'div',
      '',
      createElement('h2', '', words.name(lookBack, part)),
      paragraph('photo-book-facts', facts.filter(Boolean).join(' · ')),
    ),
  );
}

async function createDay(told, { part, photos }) {
  const { title, text, quote } = part.text;
  const size = part.pictures.length > 0 ? DAY_MAP : LARGE_MAP;
  const name = told.words.name(told.lookBack, part);
  return createElement(
    'section',
    'photo-book-page',
    createHead(told, part),
    title !== part.name && title && createElement('h3', '', title),
    paragraph('photo-book-text', text),
    quote && createElement('blockquote', 'photo-book-text', quote),
    await createMap([part], { ...size, label: name }),
    createPhotos(photos, told.images),
  );
}

/** The photos of a day that has much to say. */
const createPhotoPage = (told, { part, photos }) =>
  createElement(
    'section',
    'photo-book-page photo-book-only-photos',
    createHead(told, part),
    createPhotos(photos, told.images),
  );

const PAGES = { cover: createCover, day: createDay, photos: createPhotoPage };

function clearBook() {
  document.body.classList.remove(PRINTS);
  dom.photoBook.replaceChildren();
  document.title = appTitle;
  addresses.forEach((address) => URL.revokeObjectURL(address));
  addresses = [];
}

/** @param {import('./makeDialog.js').Making} making @param {LookBack} lookBack */
async function printBook(making, lookBack) {
  const { signal, load } = making;
  const { lookBack: shown, problem } = await lookBackToPassOn(lookBack, making);
  if (problem) return { problem: t(problem) };
  const { files, missing } = await load(photosOfBook(bookPages(shown)));
  signal.throwIfAborted();
  clearBook();
  const images = new Map();
  for (const { source, blob } of files) {
    images.set(photoKey(source), await createImage(blob));
    signal.throwIfAborted();
  }
  const words = lookBackWords({ t, locale: i18n.intlLocale() });
  const told = { lookBack: shown, words, images };
  const pages = await Promise.all(bookPages(shown).map((page) => PAGES[page.kind](told, page)));
  signal.throwIfAborted();
  for (const page of pages) page.dataset.testid = 'book-page';
  for (const image of images.values()) if (image) image.dataset.testid = 'book-photo';
  dom.photoBook.replaceChildren(...pages);
  document.body.classList.add(PRINTS);
  // What the browser calls the PDF.
  document.title = lookBack.name;
  window.print();
  return { missing: photoNames(shown, missing) };
}

/** @param {LookBack} lookBack */
export function take(lookBack) {
  const { length: count } = photosOfBook(bookPages(lookBack));
  openMakeDialog({
    title: t('takeAlong.book'),
    text: t('takeAlong.bookHint'),
    content: contentOf(lookBack, count),
    action: t('takeAlong.print'),
    make: (making) => printBook(making, lookBack),
    onClose: clearBook,
  });
}
