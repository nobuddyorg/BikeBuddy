// The small dialogs of an open trip.
import { setStartDate } from '../lib/tripChanges.js';
import * as i18n from './i18n.js';
import { setVisible } from './dom.js';
import * as dom from './tripDom.js';
import { createForm } from './editForm.js';
import { applyChange } from './tripTalk.js';
import { trip } from './tripStore.js';
import { state } from './state.js';
import { closeModal } from './modal.js';

const t = i18n.t;

const openDateForm = createForm({
  modal: dom.tripDateModal,
  closeButton: dom.closeTripDateButton,
  form: dom.tripDateForm,
  inputs: { date: dom.tripDateInput },
});

const changeDate = (date) =>
  applyChange(setStartDate(trip(), { date }), { label: t('trip.did.date') });

/** Asks for the first day; "No date" takes it away. */
export function openDateDialog() {
  const { startDate = '' } = trip();
  setVisible(dom.tripNoDateButton, startDate !== '');
  openDateForm({
    key: `${state.openCollectionId}/${startDate}`,
    values: { date: startDate },
    onSave: ({ date }) => {
      if (date) changeDate(date);
    },
  });
}

dom.tripNoDateButton.addEventListener('click', () => {
  closeModal(dom.tripDateModal);
  changeDate('');
});
