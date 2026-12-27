import { figureRuns } from '../lib/collectionView.js';
import { createTextSpan } from './dom.js';

/**
 * Its numbers in bold, after its name for a screen reader.
 *
 * @param {{ text: string, name?: string }} figure
 */
export function figureParts({ text, name }) {
  const runs = figureRuns(text).map((run) => {
    if (!run.isNumber) return run.text;
    const number = document.createElement('strong');
    number.textContent = run.text;
    return number;
  });
  return name ? [createTextSpan('visually-hidden', `${name}: `), ...runs] : runs;
}

/**
 * A figure in the head of a panel, its numbers in bold. One whose text does not say what it is has a
 * name for a screen reader.
 *
 * @param {import('../lib/lookBackWords.js').Figure} figure
 */
export function createFigure({ text, name, isNote }) {
  const figure = document.createElement('li');
  if (isNote) {
    figure.className = 'figures-note';
    figure.textContent = text;
    return figure;
  }
  figure.append(...figureParts({ text, name }));
  return figure;
}
