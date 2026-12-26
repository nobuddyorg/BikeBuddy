// A trip out of an answer the rider brings from any AI, or any other text.
import { formatDistance } from '../lib/format.js';
import { itineraryQuestion } from '../lib/itineraryQuestion.js';
import { readItinerary } from '../lib/itineraryText.js';
import * as i18n from './i18n.js';
import { hideElement, isHidden, showElement } from './dom.js';
import { showProblem, whenSessionEnds } from './dialogTalk.js';
import { closeModal, openModal, wireModalClose } from './modal.js';
import * as dom from './newTripDom.js';
import { showTrip } from './tripMaking.js';
import { checkItinerary, forgetCheck, whenTripIsMade } from './tripTextCheck.js';

const t = i18n.t;

const MOTORWAY_CHOICES_KM = [0, 10, 20, 30, 50, 100];
const USUAL_MOTORWAY_KM = 20;

/** An empty or impossible number counts as what the field suggests. @param {HTMLInputElement} input */
const numberIn = (input) =>
  input.validity.valid && input.value ? input.valueAsNumber : Number(input.placeholder);

const question = () =>
  itineraryQuestion(
    {
      start: dom.tripQuestionStart.value.trim() || '___',
      destination: dom.tripQuestionDestination.value,
      days: numberIn(dom.tripQuestionDays),
      kmPerDay: numberIn(dom.tripQuestionKm),
      motorwayKm: Number(dom.tripQuestionMotorway.value),
      wishes: dom.tripQuestionWishes.value,
    },
    t,
  );

function renderQuestion() {
  dom.tripQuestion.value = question();
  dom.tripQuestionStatus.textContent = '';
}

function fillMotorwayChoices() {
  dom.tripQuestionMotorway.replaceChildren(
    ...MOTORWAY_CHOICES_KM.map((km) => {
      const isUsual = km === USUAL_MOTORWAY_KM;
      return new Option(formatDistance(km, i18n.intlLocale()), String(km), isUsual, isUsual);
    }),
  );
}

async function copyQuestion() {
  try {
    await navigator.clipboard.writeText(dom.tripQuestion.value);
    dom.tripQuestionStatus.textContent = t('trip.textCopied');
  } catch {
    // Not allowed here: selected, the rider can copy it by hand.
    dom.tripQuestion.focus();
    dom.tripQuestion.select();
  }
}

function showText() {
  hideElement(dom.tripTextCheck);
  showElement(dom.tripTextAsk);
}

function readAnswer(event) {
  event.preventDefault();
  const itinerary = readItinerary(dom.tripAnswer.value);
  const isEmpty = itinerary.days.length === 0;
  showProblem(dom.tripAnswerError, isEmpty ? t('trip.textNothing') : '');
  if (isEmpty) return;
  hideElement(dom.tripTextAsk);
  showElement(dom.tripTextCheck);
  dom.tripTextDialog.scrollTop = 0;
  dom.tripCheckTitle.focus();
  checkItinerary(itinerary);
}

function backToText() {
  showText();
  dom.tripAnswer.focus();
}

const close = () => closeModal(dom.tripTextModal);

function forget() {
  dom.tripQuestionForm.reset();
  dom.tripAnswerForm.reset();
  showProblem(dom.tripAnswerError, '');
  forgetCheck();
  showText();
  renderQuestion();
}

export function openTripFromText() {
  renderQuestion();
  openModal(dom.tripTextModal);
}

export function setup() {
  fillMotorwayChoices();
  whenSessionEnds(forget);
  whenTripIsMade((tripId) => {
    // Closed meanwhile, it is in the list.
    const isAwaited = !isHidden(dom.tripTextModal);
    close();
    forget();
    if (isAwaited) showTrip(tripId);
  });
  dom.tripQuestionForm.addEventListener('input', renderQuestion);
  dom.tripQuestionForm.addEventListener('submit', (event) => {
    event.preventDefault();
    copyQuestion();
  });
  dom.tripAnswerForm.addEventListener('submit', readAnswer);
  dom.backToTextButton.addEventListener('click', backToText);
  wireModalClose({
    modal: dom.tripTextModal,
    closeButton: dom.closeTripTextButton,
    onClose: close,
  });
}
