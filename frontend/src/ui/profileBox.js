// The heights of a look back: one profile over all its days or rides, each a band in its colour. What it
// draws is read from the GPX files once the box is in sight.
import { fitsProfile, heightsBehind, joinedProfile } from '../lib/joinedProfile.js';
import { riddenParts } from '../lib/lookBack.js';
import { lookBackWords } from '../lib/lookBackWords.js';
import { brightColour } from '../lib/shareColours.js';
import * as i18n from './i18n.js';
import { setVisible } from './dom.js';
import { LINE_SELECTED, whenAnnounced } from './events.js';
import { showItems } from './keyedList.js';
import { createLineDisc } from './lineDisc.js';
import { selectedLine } from './lineSelection.js';
import * as dom from './lookBackDom.js';
import { askForHeights, heightsOf } from './rideHeights.js';

/** @typedef {import('../lib/lookBack.js').LookBack} LookBack */
/** @typedef {import('../lib/lookBack.js').Part} Part */
/** @typedef {import('../lib/joinedProfile.js').Band} Band */
/** @typedef {{ lookBack: LookBack, onSelect: (partId: string) => void }} Shown */

const t = i18n.t;
const wordsNow = () => lookBackWords({ t, locale: i18n.intlLocale() });

const SVG_NAMESPACE = 'http://www.w3.org/2000/svg';
// The box of each band: its drawing is stretched to the band.
const [WIDTH, HEIGHT] = [1000, 100];
// More than these have no room for their numbers.
const NUMBERED_BANDS = 12;
// A flat ride looks flat.
const LEAST_METRES = 200;
// Also the lowest valley has some ground below it.
const GROUND_SHARE = 0.12;

/** @type {Shown | undefined} */
let shown;
let isInSight = false;
let isReading = false;
/** Not asked for again before the box comes into sight anew. */
let failedIds = [];

/** @param {{ band: Band, lowest: number, highest: number }} drawing */
function createHills({ band, lowest, highest }) {
  const { fromKm, toKm, heights } = band;
  const metres = Math.max(highest - lowest, LEAST_METRES) * (1 + GROUND_SHARE);
  const top = lowest - metres * (GROUND_SHARE / (1 + GROUND_SHARE)) + metres;
  const ridge = heights.map(([km, height]) =>
    [
      (((km - fromKm) / (toKm - fromKm)) * WIDTH).toFixed(1),
      (((top - height) / metres) * HEIGHT).toFixed(1),
    ].join(),
  );
  const svg = document.createElementNS(SVG_NAMESPACE, 'svg');
  svg.setAttribute('viewBox', `0 0 ${WIDTH} ${HEIGHT}`);
  svg.setAttribute('preserveAspectRatio', 'none');
  svg.setAttribute('aria-hidden', 'true');
  const hills = document.createElementNS(SVG_NAMESPACE, 'path');
  hills.setAttribute('d', `M0,${HEIGHT}L${ridge.join('L')}L${WIDTH},${HEIGHT}Z`);
  svg.append(hills);
  return svg;
}

/** "Colmar – Triberg · Between 180 m and 1,012 m" @param {Part} part @param {Band} band */
const describeBand = (part, band) =>
  [wordsNow().name(shown.lookBack, part), wordsNow().heights(band)].join(' · ');

function createBand({ part, band, lowest, highest }) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'heights-band';
  button.dataset.testid = 'heights-band';
  button.style.flexGrow = String(band.toKm - band.fromKm);
  button.style.setProperty('--band-colour', part.colour);
  // On the dark ground the colour of the line would drown; that of a day of rest does not.
  button.style.setProperty('--band-colour-dark', brightColour(part.colour) ?? part.colour);
  const label = `${wordsNow().counted(shown.lookBack, part)}, ${describeBand(part, band)}`;
  button.setAttribute('aria-label', label);
  button.title = label;
  button.append(createHills({ band, lowest, highest }), createLineDisc(part));
  button.addEventListener('click', () =>
    shown.onSelect(button.getAttribute('aria-pressed') === 'true' ? '' : part.id),
  );
  return button;
}

/** The heights of its rides, one behind the other; none while one of them is not known. @param {Part} part */
function heightsOfPart({ tourIds }) {
  const heights = tourIds.map(heightsOf);
  return heights.every((ride) => ride?.length > 0) ? heightsBehind(heights) : [];
}

/** None where there are too many. */
function partsOfProfile() {
  const parts = riddenParts(shown.lookBack);
  return fitsProfile(parts.flatMap(({ tourIds }) => tourIds)) ? parts : [];
}

const isKnown = (tourId) => heightsOf(tourId) !== undefined;

function statusText(parts, bands) {
  if (isReading) return t('profile.loading');
  if (failedIds.length > 0) return t('lookBack.loadError');
  const missing = parts.filter(
    ({ id, tourIds }) => tourIds.every(isKnown) && !bands.some(({ partId }) => partId === id),
  );
  if (missing.length === 0) return '';
  if (missing.length === parts.length) return t('profile.none');
  const names = missing.map((part) => wordsNow().listed(shown.lookBack, part));
  return t('profile.missing', { names: new Intl.ListFormat(i18n.intlLocale()).format(names) });
}

function draw() {
  const parts = partsOfProfile();
  const profile = joinedProfile(
    parts.map((part) => ({
      partId: part.id,
      colour: part.colour,
      heights: heightsOfPart(part),
    })),
  );
  const { bands, lowest, highest } = profile;
  const selectedId = selectedLine();
  const partOf = ({ partId }) => parts.find(({ id }) => id === partId);
  setVisible(dom.heights, parts.length > 0);
  // Its place is kept while it is read, so that nothing below jumps.
  setVisible(
    dom.heightsChart,
    bands.length > 0 || !parts.flatMap(({ tourIds }) => tourIds).every(isKnown),
  );
  const selected = bands.find(({ partId }) => partId === selectedId);
  dom.heightsChart.classList.toggle('has-selected', selected !== undefined);
  dom.heightsChart.classList.toggle('is-dense', bands.length > NUMBERED_BANDS);
  showItems(
    dom.heightsChart,
    bands.map((band) => {
      const part = partOf(band);
      return {
        key: band.partId,
        look: [part.number, part.colour, part.name, band.toKm - band.fromKm, lowest, highest],
        create: () => createBand({ part, band, lowest, highest }),
        update: (button) => button.setAttribute('aria-pressed', String(band === selected)),
      };
    }),
  );
  const said = selected ? describeBand(partOf(selected), selected) : wordsNow().heights(profile);
  dom.heightsText.textContent = bands.length > 0 ? said : '';
  dom.heightsStatus.textContent = statusText(parts, bands);
}

async function read() {
  if (!shown || !isInSight || isReading) return;
  const wanted = partsOfProfile()
    .flatMap(({ tourIds }) => tourIds)
    .filter((tourId) => !isKnown(tourId) && !failedIds.includes(tourId));
  if (wanted.length === 0) return;
  isReading = true;
  draw();
  failedIds = [...failedIds, ...(await askForHeights(wanted))];
  isReading = false;
  draw();
  // Another trip may be open by now.
  await read();
}

/** Called on each drawing of the look back; a tap on a band selects its part. @param {Shown} next */
export function renderHeights(next) {
  shown = next;
  draw();
  read();
}

new IntersectionObserver((entries) => {
  isInSight = entries.at(-1).isIntersecting;
  if (isInSight && shown) draw();
  else failedIds = [];
  read();
}).observe(dom.heights);

whenAnnounced(LINE_SELECTED, () => shown && isInSight && draw());
