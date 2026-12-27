import { figureRuns } from '../lib/collectionView.js';
import { createTextSpan } from './dom.js';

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
  if (name) figure.append(createTextSpan('visually-hidden', `${name}: `));
  for (const run of figureRuns(text)) {
    if (!run.isNumber) {
      figure.append(run.text);
      continue;
    }
    const number = document.createElement('strong');
    number.textContent = run.text;
    figure.append(number);
  }
  return figure;
}
