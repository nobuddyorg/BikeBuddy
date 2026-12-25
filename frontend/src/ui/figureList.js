import { figureRuns } from '../lib/collectionView.js';
import { createTextSpan } from './dom.js';

/**
 * A figure in the head of a panel, its numbers in bold. One whose text does not say what it is has a
 * name for a screen reader.
 *
 * @param {{ text: string, name?: string }} figure
 */
export function createFigure({ text, name }) {
  const figure = document.createElement('li');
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
