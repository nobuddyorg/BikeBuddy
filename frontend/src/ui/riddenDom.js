// The elements of the two dialogs that put a ride in the place of a planned route.
import { formatDate, formatDistance } from '../lib/format.js';
import * as i18n from './i18n.js';
import { createTextSpan } from './dom.js';

const byId = (id) => document.getElementById(id);

export const riddenModal = byId('ridden-modal');
export const riddenBox = byId('ridden-box');
export const closeRiddenButton = byId('btn-close-ridden');
export const riddenTitle = byId('ridden-title');
export const riddenList = byId('ridden-list');
export const riddenText = byId('ridden-text');
export const riddenCollections = byId('ridden-collections');
export const riddenNoButton = byId('btn-ridden-no');
export const riddenYesButton = byId('btn-ridden-yes');

export const chooseRideModal = byId('choose-ride-modal');
export const closeChooseRideButton = byId('btn-close-choose-ride');
export const chooseRideTitle = byId('choose-ride-title');
export const chooseRideSearchInput = byId('choose-ride-search');
export const chooseRideNone = byId('choose-ride-none');
export const chooseRideText = byId('choose-ride-text');
export const chooseRideCollections = byId('choose-ride-collections');
export const chooseRideFitting = byId('choose-ride-fitting');
export const chooseRideFittingList = byId('choose-ride-fitting-list');
export const chooseRideOthers = byId('choose-ride-others');
export const chooseRideOthersList = byId('choose-ride-others-list');

/** "1 Jul 2026 · 90 km" */
function dateAndLength({ createdAt, distance }) {
  const locale = i18n.intlLocale();
  return `${formatDate(createdAt, locale)} · ${formatDistance(distance, locale)}`;
}

/**
 * What a row says; the spaces keep its parts apart in the name of a control.
 *
 * @param {object} tour @param {string} [planName] first, where the row is about the planned route
 */
export function createRowText(tour, planName = '') {
  const meta = document.createElement('span');
  meta.className = 'ridden-row-meta';
  if (planName) meta.append(createTextSpan('ridden-row-ride', tour.name), ' ');
  meta.append(createTextSpan('ridden-row-figures', dateAndLength(tour)));
  const text = document.createElement('span');
  text.className = 'ridden-row-text';
  text.append(createTextSpan('ridden-row-name', planName || tour.name), ' ', meta);
  return text;
}

/** @param {HTMLElement} list @param {(Node | string)[]} contents of one item each */
export function fillList(list, contents) {
  list.replaceChildren(
    ...contents.map((content) => {
      const item = document.createElement('li');
      item.append(content);
      return item;
    }),
  );
}
