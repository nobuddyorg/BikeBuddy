// 112, the rider's own numbers, which stay on this device, and the position in large digits. None of it
// needs a network.
import { phoneLink } from '../lib/navigationLinks.js';
import { readStored, store } from './deviceStorage.js';
import * as i18n from './i18n.js';
import { createTextSpan, isHidden, setVisible } from './dom.js';
import { onceAtATime, showProblem } from './dialogTalk.js';
import { closeModal, openModal, wireModalClose } from './modal.js';
import { accuracyText, digitsOf, findPosition, freshPosition } from './position.js';
import { riderId } from './rider.js';
import * as dom from './todayDom.js';

const t = i18n.t;

/**
 * Cleared with all else of the rider at the sign-out (docs/explanation/security.md), and theirs alone, as
 * a browser may lose whose device this is.
 */
const STORAGE_KEY = 'bb-emergency-numbers';
const FIELDS = [
  { name: 'breakdown', input: dom.breakdownInput },
  { name: 'insurance', input: dom.insuranceInput },
];

/** Where storage is blocked they last this visit. */
let typedHere = {};

function savedNumbers() {
  try {
    const saved = JSON.parse(readStored(STORAGE_KEY));
    return saved?.riderId === riderId() ? saved : typedHere;
  } catch {
    return typedHere;
  }
}

function saveNumbers(numbers) {
  const isKept = store(STORAGE_KEY, JSON.stringify({ ...numbers, riderId: riderId() }));
  typedHere = isKept ? {} : numbers;
}

function createCall({ name, number }) {
  const link = document.createElement('a');
  link.className = 'btn btn-secondary btn-full today-btn emergency-number';
  link.dataset.testid = `emergency-${name}`;
  link.href = phoneLink(number);
  link.append(
    createTextSpan('', t(`emergency.${name}`)),
    ' ',
    createTextSpan('today-btn-app', number),
  );
  const row = document.createElement('li');
  row.append(link);
  return row;
}

function showNumbers() {
  const saved = savedNumbers();
  // What somebody else wrote there is no number to call.
  const numbers = FIELDS.map(({ name }) => ({ name, number: String(saved[name] ?? '') }));
  const calls = numbers.filter(({ number }) => phoneLink(number));
  dom.emergencyNumbers.replaceChildren(...calls.map(createCall));
  dom.editNumbersButton.textContent = t(calls.length > 0 ? 'emergency.edit' : 'emergency.add');
}

function showForm(isOpen) {
  setVisible(dom.emergencyForm, isOpen);
  setVisible(dom.emergencyNumbers, !isOpen && dom.emergencyNumbers.childElementCount > 0);
  dom.editNumbersButton.setAttribute('aria-expanded', String(isOpen));
}

function editNumbers() {
  const isOpen = isHidden(dom.emergencyForm);
  const saved = savedNumbers();
  for (const { name, input } of FIELDS) {
    input.value = saved[name] ?? '';
    input.removeAttribute('aria-invalid');
  }
  showProblem(dom.emergencyError, '');
  showForm(isOpen);
  if (isOpen) dom.breakdownInput.focus();
}

function submitNumbers(event) {
  event.preventDefault();
  const typed = FIELDS.map(({ name, input }) => ({ name, input, number: input.value.trim() }));
  const wrong = typed.filter(({ number }) => number !== '' && !phoneLink(number));
  for (const { input } of typed) input.removeAttribute('aria-invalid');
  for (const { input } of wrong) input.setAttribute('aria-invalid', 'true');
  showProblem(dom.emergencyError, wrong.length > 0 ? t('emergency.invalid') : '');
  if (wrong.length > 0) {
    wrong[0].input.focus();
    return;
  }
  saveNumbers(Object.fromEntries(typed.map(({ name, number }) => [name, number])));
  showNumbers();
  showForm(false);
  dom.editNumbersButton.focus();
}

function showPosition(position) {
  const accuracy = createTextSpan('emergency-accuracy', accuracyText(position));
  dom.emergencyPosition.replaceChildren(
    createTextSpan('emergency-digits', digitsOf(position)),
    ' ',
    accuracy,
  );
}

function sayInstead(text) {
  dom.emergencyPosition.replaceChildren(createTextSpan('emergency-accuracy', text));
}

async function find() {
  sayInstead(t('position.finding'));
  const { position, problem } = await findPosition();
  if (position) showPosition(position);
  else sayInstead(problem);
}

function open() {
  showNumbers();
  showForm(false);
  dom.emergencyPosition.replaceChildren();
  const position = freshPosition();
  if (position) showPosition(position);
  openModal(dom.emergencyModal);
}

/** Once, when Today is loaded. */
export function setupEmergency() {
  const { emergencyModal: modal, closeEmergencyButton: closeButton } = dom;
  wireModalClose({ modal, closeButton, onClose: () => closeModal(modal) });
  dom.emergencyButton.addEventListener('click', open);
  dom.editNumbersButton.addEventListener('click', editNumbers);
  dom.emergencyForm.addEventListener('submit', submitNumbers);
  dom.emergencyPositionButton.addEventListener(
    'click',
    onceAtATime(dom.emergencyPositionButton, find),
  );
}
