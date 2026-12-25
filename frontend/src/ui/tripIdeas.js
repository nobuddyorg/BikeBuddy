import { setVisible } from './dom.js';
import * as dom from './tripDom.js';
import { trip } from './tripStore.js';

/**
 * What belongs to no day: ideas, and bookings still to cancel.
 *
 * Still to come: the rows with their buttons, and the dialog of an idea.
 */
export function renderIdeas() {
  const { ideas } = trip();
  setVisible(dom.tripIdeas, ideas.length > 0);
  dom.tripIdeaList.replaceChildren(
    ...ideas.map(({ name }) => {
      const row = document.createElement('li');
      row.textContent = name;
      return row;
    }),
  );
}
