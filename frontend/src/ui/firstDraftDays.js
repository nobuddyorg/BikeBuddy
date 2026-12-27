// The days of a first draft: in a list, and as lines on the map.
import { daysOfDraft } from '../lib/firstDraft.js';
import { formatDistance, formatDuration } from '../lib/format.js';
import { lineColour } from '../lib/lineColours.js';
import { formatCoordinates } from '../lib/planner.js';
import * as dom from './helperDom.js';
import * as i18n from './i18n.js';
import { createTextSpan } from './dom.js';
import { showItems } from './keyedList.js';
import { createLineDisc } from './lineDisc.js';
import { hideLines, selectLine, selectedLine, showLines } from './lineSelection.js';
import { ALL_TOURS_PADDING_PX, fitToPoints } from './routes.js';
import { helperWords } from './tripSentences.js';

const t = i18n.t;

// A town is moved to about where the road passes it, so a minute would claim too much.
const ROUNDED_TO_SECONDS = 300;
const roughly = (seconds) =>
  Math.max(1, Math.round(seconds / ROUNDED_TO_SECONDS)) * ROUNDED_TO_SECONDS;

/** What each day looks like in the list and on the map. */
function readDraft(draft) {
  const words = helperWords();
  const locale = i18n.intlLocale();
  const days = daysOfDraft(draft);
  return days.map(({ place, km, seconds, points }, index) => ({
    id: String(index + 1),
    number: index + 1,
    ...lineColour(index),
    parts: [points],
    label: words.draftDay({
      number: index + 1,
      place: place.name || formatCoordinates(place, locale),
      isLast: index === days.length - 1,
    }),
    meta: [
      t('trip.about', { value: formatDistance(Math.max(1, Math.round(km)), locale) }),
      formatDuration(roughly(seconds), locale),
    ].join(' · '),
  }));
}

function createDay({ number, colour, label, meta, onTap }) {
  const text = document.createElement('span');
  text.className = 'draft-day-text';
  text.append(createTextSpan('draft-day-name', label), createTextSpan('draft-day-meta', meta));
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'draft-day';
  button.dataset.testid = 'draft-day';
  button.append(createLineDisc({ number, colour, isPlanned: true }), text);
  button.addEventListener('click', onTap);
  const row = document.createElement('li');
  row.append(button);
  return row;
}

function renderList(days) {
  showItems(
    dom.firstDraftDays,
    days.map(({ id, number, colour, label, meta }) => ({
      key: id,
      look: { number, colour, label, meta },
      create: () =>
        createDay({
          number,
          colour,
          label,
          meta,
          onTap: () => select(selectedLine() === id ? '' : id),
        }),
      update: (row) => row.firstChild.setAttribute('aria-pressed', String(selectedLine() === id)),
    })),
  );
}

let shown = [];

function select(id) {
  selectLine(id);
  renderList(shown);
}

/** The draft as it is known now. The map stays where the rider has moved it. @param {import('../lib/firstDraft.js').Draft} draft */
export function drawDraft(draft) {
  shown = readDraft(draft);
  showLines({
    lines: shown.map((day) => ({ ...day, isPlanned: true })),
    onSelect: select,
    // A second tap lets go of it, as in the list.
    onMenu: () => select(''),
  });
  renderList(shown);
}

/** @param {import('../lib/firstDraft.js').Draft} draft */
export const showWholeDraft = ({ route }) => fitToPoints([route.points], ALL_TOURS_PADDING_PX);

export function clearDraftDays() {
  shown = [];
  hideLines();
  dom.firstDraftDays.replaceChildren();
}
