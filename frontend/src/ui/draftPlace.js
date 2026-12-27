// A question for places in the first draft: those that were chosen, and a search while there is room.
import * as i18n from './i18n.js';
import { createIcon, createTextSpan, setVisible } from './dom.js';
import { createPlaceField } from './placeField.js';

const t = i18n.t;

function createChosen({ name, testId, onRemove }) {
  const remove = document.createElement('button');
  remove.type = 'button';
  remove.className = 'head-close';
  remove.setAttribute('aria-label', t('draft.removePlace', { name }));
  remove.append(createIcon('close'));
  remove.addEventListener('click', onRemove);
  const row = document.createElement('li');
  row.className = 'draft-chosen';
  row.dataset.testid = testId;
  row.append(createTextSpan('draft-chosen-name', name), remove);
  return row;
}

/**
 * @param {{ list: HTMLElement, search: HTMLElement, testId: string, onPick: (place: object) => void,
 *   onRemove: (index: number) => void }} question `list` and `search` are elements of the page to fill
 */
export function createDraftPlace({ list, search, testId, onPick, onRemove }) {
  const box = document.createElement('div');
  const tapHint = document.createElement('p');
  tapHint.className = 'planner-hint';
  tapHint.textContent = t('trip.tapMap');
  search.append(box);
  // Below whatever else answers the question.
  search.parentElement.append(tapHint);
  const field = createPlaceField({
    container: box,
    label: t('planner.searchLabel'),
    noneKey: 'planner.searchNone',
    onPick,
  });
  // Three landmarks for one form would be too many.
  box.querySelector('form').removeAttribute('role');

  return {
    /** @param {{ names: string[], isOpen: boolean, isTapped: boolean }} now `isTapped`: a tap on the map answers this one */
    show({ names, isOpen, isTapped }) {
      list.replaceChildren(
        ...names.map((name, index) =>
          createChosen({ name, testId, onRemove: () => onRemove(index) }),
        ),
      );
      setVisible(list, names.length > 0);
      setVisible(search, isOpen);
      setVisible(tapHint, isTapped);
    },
    clear: field.clear,
    focusSearch: () => field.input.focus(),
    focusChosen: () => list.querySelector('button').focus(),
  };
}
