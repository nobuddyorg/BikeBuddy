// The field in the place of what is written about a day. Left by Escape, it has what was typed when it is
// opened again.
import { MAX_NOTE_LENGTH } from '../lib/tripLimits.js';
import * as i18n from './i18n.js';

const t = i18n.t;

const NOTHING = { id: '', before: '', text: '' };
let typed = NOTHING;

export function forgetTyped() {
  typed = NOTHING;
}

function createButton({ className, label, testid, type }) {
  const button = document.createElement('button');
  button.type = type;
  button.className = `btn ${className}`;
  button.dataset.testid = testid;
  button.textContent = label;
  return button;
}

/**
 * @param {{
 *   id: string, label: string, text: string, onSave: (text: string) => void, onClose: () => void,
 * }} field `text` is what is written so far; `onClose` hears that nothing is to be saved
 */
export function createTextField({ id, label, text, onSave, onClose }) {
  const input = document.createElement('textarea');
  input.rows = 4;
  input.maxLength = MAX_NOTE_LENGTH;
  input.dataset.testid = 'story-field';
  input.setAttribute('aria-label', label);
  // Changed elsewhere meanwhile, what was typed before is about another text.
  input.value = typed.id === id && typed.before === text ? typed.text : text;
  input.addEventListener('input', () => (typed = { id, before: text, text: input.value }));
  input.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape') return;
    // The day stays selected, and the trip open.
    event.preventDefault();
    onClose();
  });
  const cancel = createButton({
    className: 'btn-secondary',
    label: t('common.cancel'),
    testid: 'story-cancel',
    type: 'button',
  });
  cancel.addEventListener('click', () => {
    forgetTyped();
    onClose();
  });
  const save = createButton({
    className: 'btn-primary',
    label: t('edit.save'),
    testid: 'story-save',
    type: 'submit',
  });
  const buttons = document.createElement('div');
  buttons.className = 'story-field-buttons';
  buttons.append(cancel, save);
  const field = document.createElement('form');
  field.className = 'story-field field';
  field.addEventListener('submit', (event) => {
    event.preventDefault();
    forgetTyped();
    onSave(input.value.trim());
  });
  field.append(input, buttons);
  return field;
}
