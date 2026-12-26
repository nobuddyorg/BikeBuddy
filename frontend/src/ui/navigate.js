// "Navigate": in Google Maps, in Apple Maps on a device that has it, or with the GPX file of the day. The
// choice is remembered on this device; the links are plain ones, which no popup blocker stops.
import { avoidsMotorways, isAppleDevice, navigationLinks } from '../lib/navigationLinks.js';
import { placesAhead } from '../lib/todayView.js';
import * as i18n from './i18n.js';
import { setVisible } from './dom.js';
import { closeModal, openModal, wireModalClose } from './modal.js';
import * as dom from './todayDom.js';
import { downloadDay } from './tripDayFiles.js';

const t = i18n.t;

/** Cleared with all else of the rider at the sign-out (docs/explanation/security.md). */
const STORAGE_KEY = 'bb-navigation-app';
const hasAppleMaps = isAppleDevice(navigator.userAgent);
const APPS = ['google', ...(hasAppleMaps ? ['apple'] : []), 'gpx'];
const NO_LINK = { href: '', taken: 0 };

/** Where storage is blocked it lasts this visit. */
let chosenHere = '';

/** '' for none yet. */
function chosenApp() {
  try {
    const stored = localStorage.getItem(STORAGE_KEY) ?? '';
    return APPS.includes(stored) ? stored : chosenHere;
  } catch {
    return chosenHere;
  }
}

/** @type {{ dayId: string, count: number, links: Record<string, { href: string, taken: number }> }} */
let way = { dayId: '', count: 0, links: {} };

/** How many stops fit into the link of an app; '' where all do. @param {string} app */
function fitText(app) {
  const { taken } = way.links[app] ?? NO_LINK;
  return taken > 0 && taken < way.count ? t('navigate.firstStops', { count: taken }) : '';
}

function showButtons() {
  const app = chosenApp();
  const isLink = app in way.links;
  // Before the focus: a link without an address takes none.
  if (isLink) dom.navigateLink.href = way.links[app].href;
  const hadFocus = [dom.navigateLink, dom.navigateButton].includes(document.activeElement);
  setVisible(dom.navigateLink, isLink);
  setVisible(dom.navigateButton, !isLink);
  if (hadFocus) (isLink ? dom.navigateLink : dom.navigateButton).focus({ preventScroll: true });
  dom.navigateLinkApp.textContent = isLink ? t(`navigate.${app}`) : '';
  dom.navigateButtonApp.textContent = app === 'gpx' ? t('navigate.gpx') : '';
  setVisible(dom.changeNavigationButton, app !== '');
  const hint = fitText(app);
  dom.todayNavigateHint.textContent = hint;
  setVisible(dom.todayNavigateHint, hint !== '');
}

/** @param {import('./todayPanel.js').Shown} shown */
export function showNavigation({ today, known: { trip } }) {
  const { dayId } = today;
  const ahead = placesAhead(today);
  setVisible(dom.navigateBar, ahead.length > 0);
  setVisible(dom.todayNavigateHint, false);
  if (ahead.length === 0) return;
  const links = navigationLinks({ ahead, avoidsMotorways: avoidsMotorways(trip, dayId) });
  way = { dayId, count: ahead.length, links };
  dom.googleLink.href = links.google.href;
  dom.appleLink.href = links.apple.href;
  showButtons();
}

function choose(app) {
  chosenHere = app;
  try {
    localStorage.setItem(STORAGE_KEY, app);
  } catch {
    // Kept for this visit only.
  }
  closeModal(dom.navigateModal);
  showButtons();
}

/** Whose roads an app takes is said until one was chosen, and how many stops fit whenever not all do. */
function openChoice() {
  const roads = t(hasAppleMaps ? 'navigate.bothRoads' : 'navigate.googleRoads');
  const fits = fitText('google');
  dom.navigateHint.textContent = [
    fits && `${t('navigate.google')}: ${fits}`,
    chosenApp() === '' && roads,
  ]
    .filter(Boolean)
    .join(' ');
  openModal(dom.navigateModal);
}

function takeFile() {
  choose('gpx');
  downloadDay(way.dayId);
}

/** Once, when Today is loaded. */
export function setupNavigation() {
  setVisible(dom.appleLink, hasAppleMaps);
  const { navigateModal: modal, closeNavigateButton: closeButton } = dom;
  wireModalClose({ modal, closeButton, onClose: () => closeModal(modal) });
  dom.navigateButton.addEventListener('click', () => {
    if (chosenApp() === 'gpx') downloadDay(way.dayId);
    else openChoice();
  });
  dom.changeNavigationButton.addEventListener('click', openChoice);
  dom.googleLink.addEventListener('click', () => choose('google'));
  dom.appleLink.addEventListener('click', () => choose('apple'));
  dom.gpxButton.addEventListener('click', takeFile);
}
