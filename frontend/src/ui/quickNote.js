// A line for the day's note, typed on the road.
import { addNote } from '../lib/tripChanges.js';
import { dayNumbers } from '../lib/tripDays.js';
import * as i18n from './i18n.js';
import { closeModal, openModal } from './modal.js';
import { applyWithUndo } from './tripNotice.js';
import { trip } from './tripStore.js';
import { closeNoteButton, noteForm, noteModal, noteText, noteTitle } from './waitingDom.js';

const t = i18n.t;

/** What was typed for a day and not saved is still there. @param {{ dayId: string }} day */
export function openNote({ dayId }) {
  if (noteForm.dataset.dayId !== dayId) noteText.value = '';
  noteForm.dataset.dayId = dayId;
  noteTitle.textContent = t('note.title', { number: dayNumbers(trip()).get(dayId) });
  openModal(noteModal);
}

function save(event) {
  event.preventDefault();
  const text = noteText.value.trim();
  if (!text) {
    // Only blanks: the browser asks for more once the field is empty.
    noteText.value = '';
    noteForm.reportValidity();
    return;
  }
  const operation = addNote(trip(), { dayId: noteForm.dataset.dayId, text });
  // Refused, it stays to be made shorter.
  if (!applyWithUndo(operation, { label: t('trip.did.note') })) return;
  noteText.value = '';
  closeModal(noteModal);
}

noteForm.addEventListener('submit', save);
// No press beside it closes this one: a glove hits that too easily.
closeNoteButton.addEventListener('click', () => closeModal(noteModal));
