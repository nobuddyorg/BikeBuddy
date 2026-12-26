// Tells somebody when the rider arrives, or where they are: by the share sheet of the phone, else copied.
import { positionLink } from '../lib/navigationLinks.js';
import * as i18n from './i18n.js';
import { setVisible } from './dom.js';
import { onceAtATime, showProblem } from './dialogTalk.js';
import { closeModal, openModal, wireModalClose } from './modal.js';
import { findPosition, freshPosition } from './position.js';
import * as dom from './todayDom.js';
import { roadWords } from './tripSentences.js';
import { placeName } from './tripStopRow.js';

const t = i18n.t;

/** @type {import('../lib/todayView.js').NextPlace | undefined} where the day ends, once it is known when */
let arrival;

/** @param {import('./todayPanel.js').Shown} shown */
export function offerTelling({ today: { end } }) {
  arrival = end?.arriveMinute === undefined ? undefined : end;
}

/** Whether the phone took it, also if the rider then chose nobody. @param {string} text */
async function share(text) {
  if (!navigator.share) return false;
  try {
    await navigator.share({ text });
    return true;
  } catch (error) {
    // Closed again by the rider. A phone also refuses if finding the position took too long after the tap.
    return error.name === 'AbortError';
  }
}

async function copy(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

/** @param {string} text */
async function tell(text) {
  dom.tellStatus.textContent = '';
  showProblem(dom.tellMessage, '');
  if (await share(text)) return;
  const isCopied = await copy(text);
  dom.tellStatus.textContent = t(isCopied ? 'tell.copied' : 'tell.failed');
  if (!isCopied) showProblem(dom.tellMessage, text);
}

const tellArrival = () =>
  tell(
    roadWords().arrivalMessage({
      place: placeName(arrival),
      arriveMinute: Number(arrival.arriveMinute),
    }),
  );

async function tellPosition() {
  let position = freshPosition();
  if (!position) {
    dom.tellStatus.textContent = t('position.finding');
    const answer = await findPosition();
    if (!answer.position) {
      dom.tellStatus.textContent = answer.problem;
      return;
    }
    position = answer.position;
  }
  await tell(t('tell.positionText', { link: positionLink(position) }));
}

function open() {
  dom.tellStatus.textContent = '';
  showProblem(dom.tellMessage, '');
  setVisible(dom.tellArrivalButton, arrival !== undefined);
  openModal(dom.tellModal);
}

/** Once, when Today is loaded. */
export function setupTelling() {
  const { tellModal: modal, closeTellButton: closeButton } = dom;
  wireModalClose({ modal, closeButton, onClose: () => closeModal(modal) });
  dom.tellButton.addEventListener('click', open);
  dom.tellArrivalButton.addEventListener('click', onceAtATime(dom.tellArrivalButton, tellArrival));
  dom.tellPositionButton.addEventListener(
    'click',
    onceAtATime(dom.tellPositionButton, tellPosition),
  );
}
