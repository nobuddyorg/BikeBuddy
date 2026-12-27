// What the open trip costs: planned and paid, each currency on its own.
import { formatDistance } from '../lib/format.js';
import { perPerson, tripCosts } from '../lib/tripCosts.js';
import {
  addCost,
  changeCost,
  editStay,
  removeCost,
  setCostSettings,
  setPaid,
} from '../lib/tripChanges.js';
import { nightsAt } from '../lib/tripDays.js';
import { dayFigures, sumOfFigures } from '../lib/tripFigures.js';
import { MAX_LITRES_PER_100_KM } from '../lib/tripLimits.js';
import * as i18n from './i18n.js';
import * as dom from './helperDom.js';
import { createTextSpan, setVisible } from './dom.js';
import { showItems } from './keyedList.js';
import {
  createLine,
  createLineDialog,
  createLineForm,
  createLineText,
  isFilled,
  NEW_LINE,
} from './lineDialog.js';
import { createMoneyField, wireDecimal } from './moneyField.js';
import { newId } from './tripMaking.js';
import { applyWithUndo } from './tripNotice.js';
import { helperWords } from './tripSentences.js';
import { routes, trip } from './tripStore.js';
import { applyChange, applyTogether } from './tripTalk.js';

const t = i18n.t;

const LITRE_DECIMALS = 3;
const USE_DECIMALS = 2;

const costsChanged = () => ({ label: t('trip.did.costs') });
const isSame = (one, other) => JSON.stringify(one) === JSON.stringify(other);

const way = () => sumOfFigures(dayFigures(trip(), routes()).values());
const readCosts = () => tripCosts(trip(), { plannedKm: way().distanceKm });
const rowOf = (key) => readCosts().rows.find((row) => row.key === key) ?? { key, name: '' };
const settings = () => trip().costs ?? {};

let lineForm;
let planned;
let paid;
let litrePrice;
let litres;
/** What the fields were filled from: another device may have changed the trip since. */
let rowShown;
let settingsShown = {};

function rowName({ name, isFuel, stayId }) {
  if (isFuel) return t('costs.fuel');
  return name || t(stayId ? 'stay.unnamed' : 'trip.costs');
}

function wayText() {
  const { distanceKm, isEstimate } = way();
  const distance = formatDistance(Math.round(distanceKm), i18n.intlLocale());
  return isEstimate ? t('trip.about', { value: distance }) : distance;
}

/** How many nights the price is for, or how far the fuel goes. */
function noteOf({ isFuel, planned: price, stayId }) {
  if (isFuel) return price ? t('costs.fuelHint', { distance: wayText() }) : '';
  const count = nightsAt(trip())
    .filter((night) => night.stayId === stayId)
    .reduce((sum, { nights }) => sum + nights, 0);
  return count > 0 ? t('stay.nights', { count }) : '';
}

function createAmounts({ planned: price, paid: payment }) {
  const amounts = document.createElement('div');
  amounts.className = 'cost-amounts';
  const words = helperWords();
  if (price)
    amounts.append(createTextSpan('', t('costs.sumPlanned', { amount: words.money(price) })));
  if (payment)
    amounts.append(' ', createTextSpan('', t('costs.sumPaid', { amount: words.money(payment) })));
  return amounts;
}

function createRow(row, note) {
  const name = rowName(row);
  const content = createLineText({ name, note });
  content.append(' ', createAmounts(row));
  const edit = { key: row.key, label: t('costs.edit', { name }), onClick: () => editRow(row.key) };
  return createLine({ testid: 'cost-row', content, edit });
}

const costRow = (row) => {
  const note = noteOf(row);
  return {
    key: row.key,
    look: [row, note],
    create: () => createRow(row, note),
    update: (line) => lineForm.placeIn(line, row.key),
  };
};

function createSum({ key, amount }) {
  const line = document.createElement('p');
  line.append(createTextSpan('cost-sum-amount', t(key, { amount: helperWords().money(amount) })));
  const { people = 1 } = settings();
  if (people > 1) {
    const share = helperWords().perPerson(perPerson(amount, people));
    line.append(' ', createTextSpan('line-note', share));
  }
  return line;
}

function createSums({ currency, planned: price, paid: payment }) {
  const sum = document.createElement('li');
  sum.className = 'cost-sum';
  sum.dataset.testid = 'cost-sum';
  sum.append(
    ...[
      { key: 'costs.sumPlanned', amount: { amount: price, currency } },
      { key: 'costs.sumPaid', amount: { amount: payment, currency } },
    ]
      .filter(({ amount }) => amount.amount > 0)
      .map(createSum),
  );
  return sum;
}

function render() {
  const { rows, sums, hotelsWithoutPrice } = readCosts();
  const { people } = settings();
  setVisible(dom.costsTotal, sums.length > 0);
  setVisible(dom.costCurrencies, sums.length > 1);
  showItems(
    dom.costSums,
    sums.map((sum) => ({
      key: sum.currency,
      look: [sum, people],
      create: () => createSums(sum),
    })),
  );
  setVisible(dom.costsWithoutPrice, hotelsWithoutPrice > 0);
  dom.costsWithoutPrice.textContent = t('costs.withoutPrice', { count: hotelsWithoutPrice });
  showItems(dom.costRows, rows.map(costRow));
  setVisible(dom.costsEmpty, rows.length === 0);
  setVisible(dom.addCostButton, lineForm.place() !== NEW_LINE);
  lineForm.placeIn(dom.newCost, NEW_LINE);
  setVisible(dom.costFuelMissing, !rows.some(({ isFuel, planned: price }) => isFuel && price));
  if (!dom.costSettings.open) showSettings();
}

/** Hidden, a field must not stop the form either. */
function offer(field, isOffered) {
  setVisible(field, isOffered);
  for (const input of [field, ...field.querySelectorAll('input')]) input.disabled = !isOffered;
}

const hotelOf = ({ stayId }) => trip().stays.find(({ id }) => id === stayId);
/** The rider's own line, not one about a hotel or the fuel. */
const isOwn = ({ stayId, isFuel }) => !stayId && !isFuel;

function editRow(key) {
  const row = rowOf(key);
  rowShown = row;
  const isHotel = hotelOf(row) !== undefined;
  offer(dom.costNameField, isOwn(row));
  offer(dom.costPlanned, isOwn(row) || isHotel);
  setVisible(dom.removeCostButton, row.costId !== undefined && !row.isFuel && !isHotel);
  dom.removeCostButton.textContent = t('costs.remove', { name: rowName(row) });
  dom.costName.value = row.name;
  planned.show(row.planned);
  // Most likely paid as it was planned.
  paid.show(row.paid, row.planned?.currency);
  lineForm.unfold(key);
}

/** What changes of a field that may be empty. */
const changeOf = (field, value) =>
  value === undefined
    ? { changes: {}, unset: [field] }
    : { changes: { [field]: value }, unset: [] };

function ownOperations(row, typed) {
  const name = dom.costName.value;
  if (!row.costId) {
    const amounts = Object.entries(typed).filter(([, money]) => money);
    return [addCost(trip(), { cost: { id: newId(), name, ...Object.fromEntries(amounts) } })];
  }
  const edits = Object.entries(typed)
    .filter(([field, money]) => !isSame(money, row[field]))
    .map(([field, money]) => changeOf(field, money));
  const changes = Object.assign(
    name === row.name ? {} : { name },
    ...edits.map((edit) => edit.changes),
  );
  const unset = edits.flatMap((edit) => edit.unset);
  if (Object.keys(changes).length + unset.length === 0) return [];
  return [changeCost(trip(), { costId: row.costId, changes, unset })];
}

/** The price is the hotel's own, and only what was paid is a line of the costs. */
function sharedOperations(row, typed) {
  const { stayId, isFuel, name } = row;
  const line = { id: newId(), name, ...(isFuel ? { isFuel } : { stayId }) };
  return [
    ...(hotelOf(row) && !isSame(typed.planned, row.planned)
      ? [editStay(trip(), { stayId, newStayId: stayId, ...changeOf('price', typed.planned) })]
      : []),
    ...(isSame(typed.paid, row.paid)
      ? []
      : [setPaid(trip(), { line: { ...line, ...(typed.paid && { paid: typed.paid }) } })]),
  ];
}

function saveRow(event) {
  event.preventDefault();
  if (!isFilled(dom.costForm)) return;
  const row = rowShown;
  const typed = { planned: planned.read(), paid: paid.read() };
  const operations = isOwn(row) ? ownOperations(row, typed) : sharedOperations(row, typed);
  // One step for Undo, however many fields were changed.
  if (!applyTogether(operations, { ...costsChanged(), group: newId() })) return;
  lineForm.fold();
}

function removeRow() {
  applyWithUndo(removeCost(trip(), { costId: rowOf(lineForm.place()).costId }), costsChanged());
  lineForm.fold();
}

function showSettings() {
  settingsShown = settings();
  const { litresPer100Km, pricePerLitre, people } = settingsShown;
  litres.show(litresPer100Km);
  litrePrice.show(pricePerLitre);
  dom.costPeople.value = people ?? '';
}

function saveSettings(event) {
  event.preventDefault();
  if (!isFilled(dom.costSettingsForm)) return;
  const typed = {
    litresPer100Km: litres.read(),
    pricePerLitre: litrePrice.read(),
    people: dom.costPeople.value === '' ? undefined : Number(dom.costPeople.value),
  };
  const edits = Object.entries(typed)
    .filter(([field, value]) => !isSame(value, settingsShown[field]))
    .map(([field, value]) => changeOf(field, value));
  dom.costSettings.open = false;
  dom.costSettings.querySelector('summary').focus();
  if (edits.length === 0) return;
  applyChange(
    setCostSettings(trip(), {
      changes: Object.assign({}, ...edits.map(({ changes }) => changes)),
      unset: edits.flatMap(({ unset }) => unset),
    }),
    costsChanged(),
  );
}

function forget() {
  lineForm.reset();
  dom.costSettings.open = false;
  dom.costRows.replaceChildren();
  dom.costSums.replaceChildren();
}

let open = () => {};

/** Of the open trip. */
export const openTripCosts = () => open();

export function setup() {
  planned = createMoneyField(dom.costPlanned);
  paid = createMoneyField(dom.costPaid);
  litrePrice = createMoneyField(dom.costLitrePrice, { mostDecimals: LITRE_DECIMALS });
  litres = wireDecimal(dom.costLitres, { mostDecimals: USE_DECIMALS, most: MAX_LITRES_PER_100_KM });
  lineForm = createLineForm({
    form: dom.costForm,
    holder: dom.costForms,
    cancelButton: dom.cancelCostButton,
    elsewhere: dom.addCostButton,
    render,
  });
  open = createLineDialog({
    modal: dom.costsModal,
    closeButton: dom.closeCostsButton,
    render,
    forget,
  });
  dom.addCostButton.addEventListener('click', () => editRow(NEW_LINE));
  dom.costForm.addEventListener('submit', saveRow);
  dom.removeCostButton.addEventListener('click', removeRow);
  dom.costSettingsForm.addEventListener('submit', saveSettings);
}
