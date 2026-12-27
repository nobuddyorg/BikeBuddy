// How far a collection or a trip has been ridden: a thin bar, and the same in words.
import { collectionWords } from '../lib/collectionWords.js';
import * as i18n from './i18n.js';
import { createTextSpan, setVisible } from './dom.js';

/** @typedef {import('../lib/ridden.js').Progress} Progress */

/** @param {Progress} progress not of an empty one */
export function createProgressBar({ ridden, total }) {
  const bar = document.createElement('span');
  bar.className = 'ridden-bar';
  bar.setAttribute('aria-hidden', 'true');
  const filled = document.createElement('span');
  filled.style.width = `${(100 * ridden) / total}%`;
  bar.append(filled);
  return bar;
}

/** Fills the line in the head of a panel; once nothing is left to ride there is none. @param {HTMLElement} line @param {Pick<import('../lib/ridden.js').Card, 'progress' | 'time'>} shown */
export function renderProgress(line, { progress, time }) {
  const isOpen = progress.ridden < progress.total;
  setVisible(line, isOpen);
  if (!isOpen) return;
  const words = collectionWords({ t: i18n.t, locale: i18n.intlLocale() });
  line.replaceChildren(
    createProgressBar(progress),
    createTextSpan('panel-progress-state', words.state({ progress, time })),
  );
}
