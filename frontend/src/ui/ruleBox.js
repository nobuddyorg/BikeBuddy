// A collection that is filled by a rule: which one, the rides that were taken out of it by hand with the way
// back, and that it takes in the rides that fit by now.
import { MAX_COLLECTION_ITEMS } from '../lib/collectionItems.js';
import { hasConditions, needsLines, ridesToAdd } from '../lib/collectionRule.js';
import { collectionRuleWords } from '../lib/collectionRuleWords.js';
import { formatDate } from '../lib/format.js';
import * as i18n from './i18n.js';
import { createTextSpan, setVisible, showElement } from './dom.js';
import * as dom from './collectionDom.js';
import { changeCollection, heldCollection } from './collectionSaving.js';
import { askForLines } from './riddenTours.js';
import { state } from './state.js';
import { toast } from './toast.js';

const collectionOf = (collectionId) => heldCollection(collectionId)?.queue.status().document;

// By collection and ride, until an answer holds it: one that another device deleted never is in one, and
// would come in again without end.
const offered = new Set();

function notOfferedYet({ collectionId, tourIds }) {
  const keyOf = (tourId) => `${collectionId} ${tourId}`;
  heldCollection(collectionId).tours.forEach(({ id }) => offered.delete(keyOf(id)));
  const open = tourIds.filter((id) => !offered.has(keyOf(id)));
  open.forEach((id) => offered.add(keyOf(id)));
  return open;
}

/** What fits comes in like a change of the rider's, and is saved. */
async function follow(collectionId) {
  if (needsLines(collectionOf(collectionId).rule)) await askForLines(state.tours);
  const collection = collectionOf(collectionId);
  if (!collection || !hasConditions(collection.rule)) return;
  const fitting = ridesToAdd({ collection, tours: state.tours });
  const tourIds = notOfferedYet({ collectionId, tourIds: fitting });
  if (tourIds.length > 0) changeCollection(collectionId, { kind: 'follow', tourIds });
}

/** Those there still are; the newest first, as in the list. @param {string[]} [leftOut] */
const ridesLeftOut = (leftOut = []) => state.tours.filter(({ id }) => leftOut.includes(id));

function bringBack({ collectionId, tourId }) {
  if (!changeCollection(collectionId, { kind: 'add', tourIds: [tourId] })) {
    toast(i18n.t('collection.full', { count: MAX_COLLECTION_ITEMS }), { type: 'error' });
    return;
  }
  toast(i18n.t('collection.added', { name: collectionOf(collectionId).name }), { type: 'success' });
  // Drawn anew the button is gone, and with the last one all of the list.
  const hasMore = dom.leftOutList.childElementCount > 1;
  (hasMore ? dom.leftOutCount : dom.collectionTitle).focus({ preventScroll: true });
}

function createLeftOut({ collectionId, tour }) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'btn btn-ghost';
  button.dataset.testid = 'rule-bring-back';
  button.textContent = i18n.t('rule.bringBack');
  button.setAttribute('aria-label', `${i18n.t('rule.bringBack')}: ${tour.name}`);
  button.addEventListener('click', () => bringBack({ collectionId, tourId: tour.id }));
  const text = createTextSpan('rule-left-out-name', tour.name);
  text.append(
    ' ',
    createTextSpan('rule-left-out-date', formatDate(tour.createdAt, i18n.intlLocale())),
  );
  const row = document.createElement('li');
  row.append(text, button);
  return row;
}

/** Called on each drawing of a collection with a rule. @param {{ collectionId: string }} shown one that is held */
export function showRule({ collectionId }) {
  const { rule } = collectionOf(collectionId);
  const words = collectionRuleWords({ t: i18n.t, locale: i18n.intlLocale() });
  const leftOut = ridesLeftOut(rule.leftOut);
  dom.collectionRuleText.textContent = words.rule(rule);
  dom.leftOutCount.textContent = words.leftOut({ leftOut: leftOut.map(({ id }) => id) });
  dom.leftOutList.replaceChildren(...leftOut.map((tour) => createLeftOut({ collectionId, tour })));
  setVisible(dom.collectionRuleLeftOut, leftOut.length > 0);
  showElement(dom.collectionRule);
  follow(collectionId);
}
