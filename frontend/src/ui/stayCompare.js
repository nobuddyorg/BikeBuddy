// A hotel beside its alternatives: price, times, and what each does to the days before and after.
import { formatClock, formatMoney } from '../lib/format.js';
import { nightOf } from '../lib/nightMoves.js';
import { nightsFor } from '../lib/stayForm.js';
import * as i18n from './i18n.js';
import * as dom from './stayDom.js';
import { createTextSpan, isHidden } from './dom.js';
import { TRIP_CHANGED, whenAnnounced } from './events.js';
import { closeModal, openModal, wireModalClose } from './modal.js';
import { changesAt, dayText, focusNight, takeAlternative } from './stayMoves.js';
import { trip } from './tripStore.js';

const t = i18n.t;

let shown = { stayId: '', closeDetails: () => {}, openStayDialog: () => {} };

const close = () => closeModal(dom.stayCompareModal);

const priceText = ({ price }) => (price ? formatMoney(price, i18n.intlLocale()) : '');

function checkInText({ checkInFromMinute: from, checkInUntilMinute: until }) {
  const times = [
    from !== undefined && `${t('stay.checkInFrom')} ${formatClock(from)}`,
    until !== undefined && `${t('stay.checkInUntil')} ${formatClock(until)}`,
  ];
  return times.filter(Boolean).join(' · ');
}

function createButton({ label, className, onClick, about }) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = `btn ${className}`;
  button.textContent = label;
  button.setAttribute('aria-describedby', about);
  button.addEventListener('click', onClick);
  return button;
}

function takeInstead({ id, dayId }) {
  close();
  shown.closeDetails();
  if (takeAlternative(id)) focusNight(dayId);
}

function createRow(stay, night) {
  const isChosen = stay.id === shown.stayId;
  const row = document.createElement('li');
  row.className = 'stay-choice';
  row.dataset.testid = 'stay-choice';
  if (isChosen) row.setAttribute('aria-current', 'true');
  const name = document.createElement('h3');
  name.id = `stay-choice-${stay.id}`;
  name.textContent = stay.name || t('stay.unnamed');
  const facts = [
    [t(`stay.${stay.status}`), priceText(stay)].filter(Boolean).join(' · '),
    checkInText(stay),
    isChosen ? '' : changesAt(night, stay).join(' · '),
    stay.note,
  ];
  const actions = document.createElement('div');
  actions.className = 'stay-ways';
  const about = name.id;
  if (!isChosen) {
    actions.append(
      createButton({
        label: t('stay.take'),
        className: 'btn-primary',
        about,
        onClick: () => takeInstead({ id: stay.id, dayId: night.dayIds[0] }),
      }),
    );
  }
  actions.append(
    createButton({
      label: t('stay.details'),
      className: 'btn-secondary',
      about,
      onClick: () => {
        close();
        shown.closeDetails();
        shown.openStayDialog({ stayId: stay.id });
      },
    }),
  );
  if (isChosen) row.append(createTextSpan('stay-chosen', t('stay.chosen')));
  row.append(
    name,
    ...facts.filter(Boolean).map((fact) => createTextSpan('stay-fact', fact)),
    actions,
  );
  return row;
}

function render() {
  const stay = trip()?.stays.find(({ id }) => id === shown.stayId);
  const [run] = stay ? nightsFor(trip(), stay) : [];
  if (!run) {
    close();
    return;
  }
  const night = nightOf(trip(), run.dayIds);
  const alternatives = trip().stays.filter(({ alternativeTo }) => alternativeTo === stay.id);
  dom.stayCompareAbout.textContent = `${dayText(run.dayIds[0])} · ${t('stay.nights', { count: run.nights })}`;
  dom.stayCompareList.replaceChildren(
    ...[stay, ...alternatives].map((choice) => createRow(choice, night)),
  );
}

/** @param {{ stayId: string, closeDetails: () => void, openStayDialog: (choice: { stayId: string }) => void }} choice the hotel one sleeps at now, whose details lie below */
export function openStayCompare(choice) {
  shown = choice;
  render();
  openModal(dom.stayCompareModal);
}

whenAnnounced(TRIP_CHANGED, () => {
  if (!isHidden(dom.stayCompareModal)) render();
});
wireModalClose({
  modal: dom.stayCompareModal,
  closeButton: dom.closeStayCompareButton,
  onClose: close,
});
