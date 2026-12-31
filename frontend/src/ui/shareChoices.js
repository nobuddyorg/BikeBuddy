// What the rider chooses for a picture to share: format, photo, figures and how much round home is hidden.
import { formatCount, formatDistance, formatDuration, formatElevation } from '../lib/format.js';
import * as i18n from './i18n.js';
import { setVisible } from './dom.js';
import * as dom from './collectionDom.js';

const t = i18n.t;

const HOME_RADII_KM = [1, 2, 5, 10];
const USUAL_RADIUS_KM = 2;
const NO_PHOTO = '';
const DATE = 'date';

// In the order they stand on the picture.
const FIGURES = {
  count: { labelKey: 'collection.tours', format: formatCount },
  days: { labelKey: 'trip.textDays', format: formatCount },
  distance: { labelKey: 'detail.distance', format: formatDistance },
  elevationGain: { labelKey: 'detail.elevationGain', format: formatElevation },
  movingSeconds: { labelKey: 'detail.movingTime', format: formatDuration },
};

const kilometres = (km) =>
  new Intl.NumberFormat(i18n.intlLocale(), { style: 'unit', unit: 'kilometer' }).format(km);

export const radiusOptions = () =>
  HOME_RADII_KM.map(
    (km) => new Option(kilometres(km), String(km), km === USUAL_RADIUS_KM, km === USUAL_RADIUS_KM),
  );

function choiceInput(attributes) {
  return Object.assign(document.createElement('input'), attributes);
}

function choice({ input, content, className = '' }) {
  const label = document.createElement('label');
  label.className = className;
  label.append(input, content);
  return label;
}

function textSpan(text) {
  return Object.assign(document.createElement('span'), { textContent: text });
}

function photoTile({ thumbUrl }, index, photos) {
  const alt = t('detail.photoAria', { current: index + 1, total: photos.length });
  return Object.assign(document.createElement('img'), { src: thumbUrl, alt, loading: 'lazy' });
}

const photoChoice = ({ value, content, checked }) =>
  choice({
    input: choiceInput({ type: 'radio', name: 'share-photo', value, checked }),
    content,
  });

function renderPhotos(photos) {
  setVisible(dom.sharePhotoChoice, photos.length > 0);
  dom.sharePhotos.replaceChildren(
    photoChoice({ value: NO_PHOTO, content: textSpan(t('share.noPhoto')) }),
    ...photos.map((photo, index) =>
      photoChoice({
        value: photo.imageId,
        content: photoTile(photo, index, photos),
        checked: index === 0,
      }),
    ),
  );
}

const figureChoice = ({ value, label }) =>
  choice({
    input: choiceInput({ type: 'checkbox', name: 'share-figure', value, checked: true }),
    content: textSpan(label),
    className: 'planner-check',
  });

function renderFigures() {
  dom.shareFigures.replaceChildren(
    figureChoice({ value: DATE, label: t('share.date') }),
    ...Object.entries(FIGURES).map(([kind, { labelKey }]) =>
      figureChoice({ value: kind, label: t(labelKey) }),
    ),
  );
}

const checkedValue = (name) => dom.shareForm.elements.namedItem(name).value;

const checkedFigures = () =>
  new Set([...dom.shareFigures.querySelectorAll('input:checked')].map(({ value }) => value));

/** Every choice as it is at first, for this content. @param {{ photos: object[] }} content */
export function resetChoices({ photos }) {
  dom.shareForm.reset();
  dom.shareHomeRadiusSelect.replaceChildren(...radiusOptions());
  renderPhotos(photos);
  renderFigures();
}

/** Offers only the figures there are, and the radius only while something is hidden. @param {{ kinds: string[], hasDate: boolean }} there */
export function syncChoices({ kinds, hasDate }) {
  const { hidesHome } = chosen();
  setVisible(dom.shareHomeRadiusField, hidesHome);
  setVisible(dom.shareHomeHint, hidesHome);
  const offered = [...(hasDate ? [DATE] : []), ...kinds];
  for (const input of dom.shareFigures.querySelectorAll('input')) {
    setVisible(input.parentElement, offered.includes(input.value));
  }
}

export const chosen = () => ({
  format: checkedValue('share-format'),
  photoId: checkedValue('share-photo'),
  hidesHome: dom.shareHideHomeInput.checked,
  hidesMap: dom.shareHideMapInput.checked,
  radiusKm: Number(dom.shareHomeRadiusSelect.value),
  showsDate: checkedFigures().has(DATE),
});

/** The figures the rider wants, as they stand on the picture: beside planned routes "2 of 5 ridden". @param {import('../lib/shareFigures.js').ShareFigure[]} figures */
export function figureTexts(figures) {
  const wanted = checkedFigures();
  return figures
    .filter(({ kind }) => wanted.has(kind))
    .map(({ kind, value, total }) => {
      const { labelKey, format } = FIGURES[kind];
      const locale = i18n.intlLocale();
      if (total === undefined) return { value: format(value, locale), label: t(labelKey) };
      const partly = {
        ridden: formatCount(Math.round(value), locale),
        total: format(total, locale),
      };
      return { value: t('collection.partlyRidden', partly), label: t(labelKey) };
    });
}
