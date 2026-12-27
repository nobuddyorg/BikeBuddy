// "Worth a look": at most two hints with a button each, the others behind "Show all".
import { dayNumbers } from '../lib/tripDays.js';
import { tripHints } from '../lib/tripHints.js';
import { endPlace } from '../lib/tripNames.js';
import * as i18n from './i18n.js';
import { createIcon, createTextSpan, setVisible } from './dom.js';
import * as dom from './tripDom.js';
import { fuelHints } from './fuelLine.js';
import { showItems } from './keyedList.js';
import { localToday } from './localToday.js';
import { closureHints } from './tripClosures.js';
import { adviceHints } from './tripDayAdvice.js';
import { openMoveNight, openPlacesOnTheWay } from './tripScreens.js';
import { selectInTrip } from './tripSelection.js';
import { tripWords } from './tripSentences.js';
import { trip } from './tripStore.js';
import { applyChange } from './tripTalk.js';

const t = i18n.t;

const FIRST_HINTS = 2;
/** The dialogs this page has for a hint. */
const FEATURES = ['moveNight'];

let showsAll = false;

/** @type {Record<string, (operation: any) => string>} */
const DID = {
  setStartDate: () => t('trip.did.date'),
  orderDays: () => t('trip.did.order'),
  removeDays: () => t('trip.did.restDays'),
  changeDay: ({ dayId, changes }) =>
    changes.avoid
      ? t('trip.did.closures')
      : t('trip.did.daySettings', { number: dayNumbers(trip()).get(dayId) }),
  changeStay: ({ stayId }) =>
    t('trip.did.stay', {
      place: endPlace(trip(), { kind: 'stay', stayId }).name || t('stay.unnamed'),
    }),
};

const DIALOGS = {
  moveNight: openMoveNight,
  showDay: selectInTrip,
  findFuel: ({ dayId }) => openPlacesOnTheWay({ dayId, kind: 'fuel' }),
};

function settle({ dayId, operation, dialog }) {
  if (operation) applyChange(operation, { label: DID[operation.kind](operation) });
  else DIALOGS[dialog]({ dayId });
}

function createHint({ hint, text, action }) {
  const row = document.createElement('li');
  row.dataset.testid = 'trip-hint';
  const button = document.createElement('button');
  button.type = 'button';
  button.addEventListener('click', () => settle(hint));
  const about = [createIcon('warning'), createTextSpan('trip-hint-text', text)];
  // What only leads there is one tap anywhere on the line; its words are for a screen reader.
  if (hint.dialog === 'showDay') {
    button.className = 'trip-hint';
    button.append(...about, createTextSpan('visually-hidden', action), createIcon('chevron-right'));
    row.append(button);
    return row;
  }
  row.className = 'trip-hint';
  button.className = 'text-btn';
  button.textContent = action;
  row.append(...about, button);
  return row;
}

/** @param {import('./tripKnown.js').Known} known */
export function renderHints(known) {
  const { loads, fits } = known;
  const hints = tripHints({
    trip: known.trip,
    loads,
    fits,
    today: localToday(),
    features: FEATURES,
    found: [...closureHints(known), ...adviceHints(known), ...fuelHints(known)],
  });
  const shown = showsAll ? hints : hints.slice(0, FIRST_HINTS);
  const hadFocus = dom.tripHints.contains(document.activeElement);
  setVisible(dom.tripHints, hints.length > 0);
  setVisible(dom.allTripHintsButton, shown.length < hints.length);
  dom.allTripHintsButton.textContent = t('collection.showAll', { count: hints.length });
  showItems(
    dom.tripHintList,
    shown.map((hint) => {
      const words = tripWords().hint(hint, known);
      return {
        key: `${hint.kind} ${hint.dayId} ${hint.stayId}`,
        look: [words, hint],
        create: () => createHint({ hint, ...words }),
      };
    }),
  );
  // Settled with its own button: the next one, else what comes after the box.
  if (!hadFocus || dom.tripHints.contains(document.activeElement)) return;
  (dom.tripHintList.querySelector('button') ?? dom.tripTitle).focus({ preventScroll: true });
}

/** For the panel that closes. */
export function foldHints() {
  showsAll = false;
}

/** @param {{ render: () => void }} panel */
export function setupHints({ render }) {
  dom.allTripHintsButton.addEventListener('click', () => {
    const seen = dom.tripHintList.children.length;
    showsAll = true;
    render();
    dom.tripHintList.children[seen]?.querySelector('button').focus();
  });
}
