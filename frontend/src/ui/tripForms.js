// The dialogs of an open trip with fields that wait for "Save".
import { placeFrom } from '../lib/placeArea.js';
import { addIdea, changeIdea, removeIdea, setDefaults, setStartDate } from '../lib/tripChanges.js';
import { setDaySettings } from '../lib/tripBlocks.js';
import { dayNumbers } from '../lib/tripDays.js';
import { formatClock } from '../lib/format.js';
import * as i18n from './i18n.js';
import { setVisible } from './dom.js';
import * as dom from './tripDom.js';
import { createForm } from './editForm.js';
import { createPlaceField } from './placeField.js';
import { minuteOf } from './tripDaySettings.js';
import { breakOptions, motorwayOptions } from './tripRoads.js';
import { applyWithUndo } from './tripNotice.js';
import { applyChange } from './tripTalk.js';
import { trip } from './tripStore.js';
import { state } from './state.js';
import { closeModal } from './modal.js';

const t = i18n.t;

const LONG_DAY_HOURS = [4, 5, 6, 7, 8, 9, 10, 12];
const ON = 'on';

/** Its place in the address and what it was filled with: after a change elsewhere it is another draft. */
const keyOf = (...about) => JSON.stringify([state.openCollectionId, ...about]);

const { open: openDateForm } = createForm({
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
    key: keyOf(startDate),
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

/** A checkbox as the form reads and fills its fields. */
const checkField = (check) => ({
  get value() {
    return check.checked ? ON : '';
  },
  set value(value) {
    check.checked = value === ON;
  },
});
const isOn = (value) => value === ON;
const checkValue = (isChecked) => (isChecked ? ON : '');

const { open: openDefaultsForm } = createForm({
  modal: dom.tripDefaultsModal,
  closeButton: dom.closeTripDefaultsButton,
  form: dom.tripDefaultsForm,
  inputs: {
    departMinute: dom.tripDefaultDepart,
    breakMinutes: dom.tripDefaultBreaks,
    motorwayKm: dom.tripDefaultMotorway,
    curvy: checkField(dom.tripDefaultCurvy),
    avoidTolls: checkField(dom.tripDefaultAvoidTolls),
    avoidFerries: checkField(dom.tripDefaultAvoidFerries),
    longDayHours: dom.tripDefaultLongDay,
    fuelRangeKm: dom.tripDefaultRange,
  },
});

const READ_DEFAULT = {
  departMinute: minuteOf,
  breakMinutes: Number,
  motorwayKm: Number,
  curvy: isOn,
  avoidTolls: isOn,
  avoidFerries: isOn,
  longDayHours: Number,
  fuelRangeKm: Number,
};

function fillSelect(select, options) {
  select.replaceChildren(...options.map(({ value, label }) => new Option(label, String(value))));
}

function fillDefaultLists({ breakMinutes, motorwayKm, longDayHours }) {
  fillSelect(dom.tripDefaultBreaks, breakOptions(breakMinutes));
  fillSelect(dom.tripDefaultMotorway, motorwayOptions(motorwayKm));
  fillSelect(
    dom.tripDefaultLongDay,
    [...new Set([...LONG_DAY_HOURS, longDayHours])]
      .toSorted((one, other) => one - other)
      .map((hours) => ({ value: hours, label: t('trip.hours', { hours }) })),
  );
}

/** What the lists of the form were filled for: filled anew, they would lose what was chosen in them. */
let listsKey = '';

/** "For all days": what applies to every day that says nothing itself. */
export function openDefaultsDialog() {
  const { defaults } = trip();
  const { departMinute, breakMinutes, motorwayKm, longDayHours, fuelRangeKm } = defaults;
  const { curvy, avoidTolls, avoidFerries } = defaults;
  const stored = [departMinute, breakMinutes, motorwayKm, longDayHours, fuelRangeKm];
  const checks = [curvy, avoidTolls, avoidFerries].map(checkValue);
  const key = keyOf(i18n.getLocale(), ...stored, ...checks);
  if (key !== listsKey) fillDefaultLists(defaults);
  listsKey = key;
  openDefaultsForm({
    key,
    values: {
      departMinute: formatClock(departMinute),
      breakMinutes: String(breakMinutes),
      motorwayKm: String(motorwayKm),
      curvy: checkValue(curvy),
      avoidTolls: checkValue(avoidTolls),
      avoidFerries: checkValue(avoidFerries),
      longDayHours: String(longDayHours),
      fuelRangeKm: String(fuelRangeKm ?? ''),
    },
    onSave(changed) {
      if (Object.keys(changed).length === 0) return;
      // Only the range may be left empty.
      const unset = changed.fuelRangeKm === '' ? ['fuelRangeKm'] : [];
      const defaults = Object.fromEntries(
        Object.entries(changed)
          .filter(([field]) => !unset.includes(field))
          .map(([field, value]) => [field, READ_DEFAULT[field](value)]),
      );
      applyChange(setDefaults(trip(), { defaults, unset }), { label: t('trip.did.defaults') });
    },
  });
}

const { open: openDayForm } = createForm({
  modal: dom.tripDayModal,
  closeButton: dom.closeTripDayButton,
  form: dom.tripDayForm,
  inputs: { title: dom.tripDayTitleInput, note: dom.tripDayNote },
});

/** Title and note of a day. @param {string} dayId */
export function openDayDialog(dayId) {
  const { title, note } = trip().days.find(({ id }) => id === dayId);
  const number = dayNumbers(trip()).get(dayId);
  dom.tripDayTitle.textContent = `${t('trip.day', { number })}: ${t('trip.editNote')}`;
  openDayForm({
    key: keyOf(dayId, title, note),
    values: { title, note },
    onSave(settings) {
      if (Object.keys(settings).length === 0) return;
      applyChange(setDaySettings(trip(), { dayId, settings }), {
        label: t('trip.did.daySettings', { number }),
      });
    },
  });
}

/** Holds the place that was found, as text: what a form keeps and compares. */
const ideaPlace = document.createElement('input');

const { open: openIdeaForm } = createForm({
  modal: dom.tripIdeaModal,
  closeButton: dom.closeTripIdeaButton,
  form: dom.tripIdeaForm,
  inputs: { name: dom.tripIdeaName, note: dom.tripIdeaNote, place: ideaPlace },
});

const didIdeas = () => ({ label: t('trip.did.ideas') });
let editedIdeaId = '';

function saveIdea({ place, ...texts }) {
  const changes = { ...texts, ...(place && JSON.parse(place)) };
  if (Object.keys(changes).length === 0) return;
  const operation = editedIdeaId
    ? changeIdea(trip(), { ideaId: editedIdeaId, changes, unset: [] })
    : addIdea(trip(), { idea: { id: crypto.randomUUID(), name: '', note: '', ...changes } });
  applyChange(operation, didIdeas());
}

function showIdeaPlace() {
  dom.tripIdeaFound.textContent = ideaPlace.value ? ideaPlace.dataset.name : '';
}

/** Also "Add idea", without one. @param {string} [ideaId] */
export function openIdeaDialog(ideaId = '') {
  const idea = trip().ideas.find(({ id }) => id === ideaId) ?? { name: '', note: '' };
  editedIdeaId = ideaId;
  dom.tripIdeaTitle.textContent = ideaId ? idea.name : t('trip.addIdea');
  setVisible(dom.removeTripIdeaButton, ideaId !== '');
  const { clear } = createPlaceField({
    container: dom.tripIdeaSearch,
    label: t('planner.searchLabel'),
    onPick(found) {
      const { name, lat, lon } = placeFrom(found);
      ideaPlace.value = JSON.stringify({ lat, lon });
      dom.tripIdeaName.value ||= name;
      ideaPlace.dataset.name = name;
      clear();
      showIdeaPlace();
    },
  });
  openIdeaForm({
    key: keyOf(ideaId, idea.name, idea.note),
    values: { name: idea.name, note: idea.note, place: '' },
    onSave: saveIdea,
  });
  showIdeaPlace();
}

dom.removeTripIdeaButton.addEventListener('click', () => {
  closeModal(dom.tripIdeaModal);
  applyWithUndo(removeIdea(trip(), { ideaId: editedIdeaId }), didIdeas());
});
