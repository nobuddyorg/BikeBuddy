// The years with rides, as cards below the collections.
import { collectionWords } from '../lib/collectionWords.js';
import { riddenYears } from '../lib/riddenYears.js';
import * as dom from './collectionDom.js';
import { createTextSpan, setVisible } from './dom.js';
import * as i18n from './i18n.js';
import { focusPlace } from './places.js';
import { state } from './state.js';
import { loadStyles } from './styles.js';

// What the cards were built from: whatever else is drawn anew must not take one from under a finger.
let builtFrom = '';

const cardOf = (year) => dom.yearCards.querySelector(`[data-collection-id="${year}"]`);

/** collectionList.js opens what names its id in `data-collection-id`, a year like a collection. */
function createCard({ year, count, km }) {
  const words = collectionWords({ t: i18n.t, locale: i18n.intlLocale() });
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'year-card';
  button.dataset.testid = 'year-card';
  button.dataset.collectionId = String(year);
  // The space keeps the lines apart in the button's name.
  button.append(
    createTextSpan('year-card-name', String(year)),
    ' ',
    createTextSpan('year-card-meta', words.size({ kind: 'collection', count, km })),
  );
  const card = document.createElement('li');
  card.append(button);
  return card;
}

/** Called on each drawing of the page. */
export async function renderYearCards() {
  await loadStyles('year');
  const years = riddenYears(state.tours);
  setVisible(dom.years, years.length > 0);
  const key = JSON.stringify([years, i18n.getLocale()]);
  if (key === builtFrom) return;
  builtFrom = key;
  const { collectionId } = document.activeElement.dataset;
  dom.yearCards.replaceChildren(...years.map(createCard));
  cardOf(collectionId)?.focus({ preventScroll: true });
}

/** The card of this year, else the button of the place. @param {string} year */
export function focusYearCard(year) {
  const card = cardOf(year);
  if (card?.offsetParent) card.focus({ preventScroll: true });
  else focusPlace();
}
