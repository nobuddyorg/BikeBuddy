// @ts-check

import { photoKey } from './collectionView.js';
import { lineSvg } from './lineSvg.js';
import { daysBetween } from './localDates.js';
import { lookBackWords } from './lookBackWords.js';
import { escapeMarkup } from './markup.js';
import { formatTripDates } from './tripSummaries.js';

/** @typedef {import('./lookBack.js').LookBack} LookBack */
/** @typedef {import('./lookBack.js').Part} Part */
/** @typedef {import('./lookBack.js').Photo} Photo */
/** @typedef {{ t: (key: string, params?: object) => string, locale: string }} Language */
/**
 * @typedef {{
 *   lookBack: LookBack, language: Language, pictures: Map<string, string>,
 *   words: ReturnType<typeof lookBackWords>,
 * }} Told
 */

const MAP = { width: 640, height: 520 };

// Its lines follow OpenStreetMap's roads where they were planned; the licence asks for it.
export const MAP_CREDIT = '© OpenStreetMap contributors';

// No script runs in the page and it loads nothing, whatever a name or a text in it holds.
const POLICY = "default-src 'none'; img-src data:; style-src 'unsafe-inline'";

const STYLE = `
:root { color-scheme: light dark; --ground: #f8fafc; --card: #fff; --line: #e2e8f0; --text: #1e293b; --quiet: #5e6a7d; }
@media (prefers-color-scheme: dark) {
  :root { --ground: #0f1117; --card: #1a1d27; --line: #2a2f45; --text: #e2e8f0; --quiet: #98a2b3; }
}
* { box-sizing: border-box; margin: 0; padding: 0; }
body { background: var(--ground); color: var(--text); font: 16px/1.55 system-ui, sans-serif; overflow-wrap: anywhere; }
main { max-width: 720px; margin: 0 auto; padding: 0 16px 32px; }
img, svg { display: block; width: 100%; height: auto; }
.cover { position: relative; margin: 0 -16px; padding: 24px 16px 0; }
.cover.pictured { padding: 0; color: #fff; }
.cover img { height: min(420px, 60vh); object-fit: cover; }
.cover.pictured div { position: absolute; inset: auto 0 0; padding: 72px 16px 16px; background: linear-gradient(transparent, rgba(0, 0, 0, 0.78)); }
h1 { font-size: 30px; line-height: 1.2; }
.figures { display: flex; flex-wrap: wrap; gap: 4px 20px; padding: 16px 0 0; font-weight: 600; list-style: none; }
.text { white-space: pre-line; }
.description { padding-top: 12px; }
.map { margin-top: 16px; border: 1px solid var(--line); border-radius: 12px; overflow: hidden; background: #f1f5f9; }
.map figcaption { padding: 4px 10px; background: var(--card); color: var(--quiet); font-size: 12px; text-align: right; }
.parts { list-style: none; }
.part { margin-top: 16px; padding: 16px; border: 1px solid var(--line); border-radius: 12px; background: var(--card); }
.part.rest { padding: 0 16px; border: none; background: none; color: var(--quiet); }
.head { display: flex; align-items: center; gap: 12px; }
.number { flex: none; min-width: 32px; padding: 0 6px; border: 3px solid var(--colour); border-radius: 16px; background: var(--colour); color: #fff; font-weight: 700; line-height: 26px; text-align: center; }
.number.planned { background: #fff; color: var(--colour); }
h2 { font-size: 18px; line-height: 1.3; }
h3 { padding-top: 12px; font-size: 16px; }
.facts { color: var(--quiet); font-size: 14px; }
.part .text { padding-top: 12px; }
blockquote { margin-top: 12px; padding-left: 12px; border-left: 3px solid var(--colour); font-style: italic; white-space: pre-line; }
.photos { margin-top: 12px; }
.photos:not(.several) img { width: auto; max-width: 100%; max-height: 80vh; margin-inline: auto; }
.photos.several { columns: 2; column-gap: 8px; }
.photos img { margin-bottom: 8px; border-radius: 8px; break-inside: avoid; }
.figures .note { flex-basis: 100%; color: var(--quiet); font-size: 13px; font-weight: 400; }
footer { padding-top: 24px; color: var(--quiet); font-size: 13px; text-align: center; }
`;

/** @param {string} name of the element @param {string} attributes @param {string} text '' for no element at all */
const element = (name, attributes, text) =>
  text === '' ? '' : `<${name}${attributes}>${escapeMarkup(text)}</${name}>`;

/** @param {string} name @param {string} text */
const ofClass = (name, text) => element('p', ` class="${name}"`, text);

/** The dates from the first to the last day, '' for none. @param {Pick<LookBack, 'from' | 'to'>} lookBack @param {string} locale */
export const datesOf = ({ from, to }, locale) =>
  from && formatTripDates({ startDate: from, dayCount: daysBetween(from, to) + 1 }, locale);

/** @param {Told} told @param {{ photo: Photo, alt: string }} shown '' for a photo that could not be loaded */
function photoMarkup({ pictures }, { photo, alt }) {
  const source = pictures.get(photoKey(photo));
  return source ? `<img src="${escapeMarkup(source)}" alt="${escapeMarkup(alt)}">` : '';
}

/** @param {Told} told */
function coverMarkup(told) {
  const { lookBack, language } = told;
  const { cover, name } = lookBack;
  const picture = cover ? photoMarkup(told, { photo: cover, alt: '' }) : '';
  return [
    `<header class="cover${picture && ' pictured'}">${picture}<div>`,
    element('h1', '', name),
    element('p', '', datesOf(lookBack, language.locale)),
    '</div></header>',
  ].join('');
}

/** @param {Told} told */
function mapMarkup({ lookBack }) {
  const svg = lineSvg(lookBack.parts, { ...MAP, label: lookBack.name });
  return svg && `<figure class="map">${svg}<figcaption>${MAP_CREDIT}</figcaption></figure>`;
}

/** @param {Told} told @param {Part} part */
function photosMarkup(told, { pictures }) {
  const photos = pictures
    .map((photo, index) => {
      const alt = told.language.t('detail.photoAria', {
        current: index + 1,
        total: pictures.length,
      });
      return photoMarkup(told, { photo, alt });
    })
    .filter(Boolean);
  if (photos.length === 0) return '';
  return `<div class="photos${photos.length > 1 ? ' several' : ''}">${photos.join('')}</div>`;
}

/** @param {Told} told @param {Part} part */
function headMarkup({ lookBack, words }, part) {
  const facts = [words.date(part), ...words.figures(part).map(({ text }) => text)];
  const planned = part.kind === 'planned' ? ' planned' : '';
  return [
    `<div class="head"><span class="number${planned}">${part.number}</span><div>`,
    element('h2', '', words.name(lookBack, part)),
    ofClass('facts', facts.filter(Boolean).join(' · ')),
    '</div></div>',
  ].join('');
}

/** @param {Told} told @param {Part} part */
function restMarkup({ lookBack, words }, part) {
  const line = [words.date(part), words.counted(lookBack, part)].filter(Boolean).join(' · ');
  return `<li class="part rest">${ofClass('facts', line)}${textsMarkup(part.text)}</li>`;
}

/** @param {import('./lookBack.js').PartText} written */
const textsMarkup = ({ title, text, quote }) =>
  [element('h3', '', title), ofClass('text', text), element('blockquote', '', quote)].join('');

/** @param {Told} told @param {Part} part */
function partMarkup(told, part) {
  if (part.kind === 'rest') return restMarkup(told, part);
  const { name, text } = part;
  // The title of a day of a trip is its name already.
  const written = { ...text, title: text.title === name ? '' : text.title };
  return [
    `<li class="part" style="--colour: ${part.colour}">`,
    headMarkup(told, part),
    textsMarkup(written),
    photosMarkup(told, part),
    '</li>',
  ].join('');
}

/**
 * One HTML file that tells a look back without the app: no script, and nothing it loads.
 *
 * @param {{ lookBack: LookBack, language: Language, lang: string, pictures: Map<string, string> }} content
 *   `lookBack` as it may be seen by others (lookBackForOthers.js), `pictures` data URLs by `photoKey`
 */
export function storyPage({ lookBack, language, lang, pictures }) {
  const told = { lookBack, language, pictures, words: lookBackWords(language) };
  const figures = told.words
    .totals(lookBack)
    .map(({ text, isNote }) => element('li', isNote ? ' class="note"' : '', text));
  return [
    `<!doctype html><html lang="${lang}"><head><meta charset="utf-8">`,
    `<meta http-equiv="Content-Security-Policy" content="${POLICY}">`,
    '<meta name="viewport" content="width=device-width, initial-scale=1">',
    element('title', '', lookBack.name),
    `<style>${STYLE}</style></head><body><main>`,
    coverMarkup(told),
    `<ul class="figures">${figures.join('')}</ul>`,
    ofClass('text description', lookBack.description),
    mapMarkup(told),
    `<ol class="parts">${lookBack.parts.map((part) => partMarkup(told, part)).join('')}</ol>`,
    element('footer', '', language.t('takeAlong.madeWith')),
    '</main></body></html>',
  ].join('\n');
}
