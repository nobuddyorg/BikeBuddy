import { formatDistance, formatDuration } from '../lib/format.js';
import * as i18n from './i18n.js';
import * as dom from './dom.js';
import { plannerSettings } from './plannerSettings.js';

const inKilometres = (kilometres) => formatDistance(kilometres, i18n.intlLocale());

export function showProblem(message) {
  dom.plannerError.textContent = message;
  dom.setVisible(dom.plannerError, message !== '');
  dom.setVisible(dom.plannerRetryButton, message !== '');
}

/** The route's figures; while it is calculated their room stays, so nothing below them jumps. */
export function showFigures({ route, calculating }) {
  dom.setVisible(dom.plannerBusy, calculating);
  dom.setVisible(dom.plannerResult, calculating || route !== null);
  dom.plannerResult.classList.toggle('pending', calculating);
  const overLimit = route !== null && !route.withinMotorwayLimit;
  dom.setVisible(dom.plannerOverLimit, overLimit);
  dom.plannerMotorwayFigure.classList.toggle('over-limit', overLimit);
  const { avoidTolls, avoidFerries } = plannerSettings();
  dom.setVisible(dom.plannerTollNeeded, avoidTolls && route?.hasToll);
  dom.setVisible(dom.plannerFerryNeeded, avoidFerries && route?.hasFerry);
  if (!route) return;
  dom.plannerDistance.textContent = inKilometres(route.distanceKm);
  dom.plannerDuration.textContent = formatDuration(route.durationSeconds, i18n.intlLocale());
  dom.plannerMotorway.textContent = inKilometres(route.motorwayKm);
}

/** What a toast and a focused control stand above, as high as the line happens to be. */
export function trackLineHeight() {
  new ResizeObserver(() => {
    const height = `${dom.plannerOutcome.offsetHeight}px`;
    document.documentElement.style.setProperty('--foot-height', height);
  }).observe(dom.plannerOutcome, { box: 'border-box' });
}
