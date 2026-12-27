// The dialog that fills a collection by a rule, changes the rule or ends it. How many rides fit is said while
// it is chosen; nothing comes in or goes before "Save".
import { hasConditions, needsLines, regionOf, ruleChange } from '../lib/collectionRule.js';
import { collectionRuleWords, monthNames } from '../lib/collectionRuleWords.js';
import {
  fieldsOfRule,
  fittingBy,
  problemOfRule,
  ruleOfFields,
  yearsToChoose,
} from '../lib/ruleForm.js';
import * as i18n from './i18n.js';
import * as dom from './collectionDom.js';
import { forgetFit } from './collectionMap.js';
import { changeCollection, heldCollection } from './collectionSaving.js';
import { setVisible } from './dom.js';
import { createForm } from './editForm.js';
import { localToday } from './localToday.js';
import { map, mapBoundsPlain, plainBounds, showsInitialView } from './map.js';
import { closeModal } from './modal.js';
import { askForLines } from './riddenTours.js';
import { state } from './state.js';
import { toast } from './toast.js';

const t = i18n.t;

const monthBoxes = () => [...dom.ruleMonths.querySelectorAll('input')];

const inputs = {
  year: dom.ruleYearSelect,
  /** The ticked months like the value of one field. */
  months: {
    get value() {
      return monthBoxes()
        .filter(({ checked }) => checked)
        .map(({ value }) => value)
        .join();
    },
    set value(text) {
      const chosen = text.split(',');
      for (const box of monthBoxes()) box.checked = chosen.includes(box.value);
    },
  },
  region: dom.ruleRegionSelect,
  minKm: dom.ruleMinKmInput,
  maxKm: dom.ruleMaxKmInput,
  name: dom.ruleNameInput,
};

const openForm = createForm({
  modal: dom.ruleModal,
  closeButton: dom.closeRuleButton,
  form: dom.ruleForm,
  inputs,
});

/** Which collection the dialog is about, and what the map showed when it opened. */
let about = { collectionId: '', regions: {} };

const collection = () => heldCollection(about.collectionId)?.queue.status().document;

const typedRule = () =>
  ruleOfFields(
    Object.fromEntries(Object.entries(inputs).map(([name, { value }]) => [name, value])),
    about.regions,
  );

function createOption({ value, text }) {
  const option = document.createElement('option');
  option.value = value;
  option.textContent = text;
  return option;
}

function createMonth(name, index) {
  const label = document.createElement('label');
  label.className = 'rule-month';
  const box = document.createElement('input');
  box.type = 'checkbox';
  box.value = String(index + 1);
  const text = document.createElement('span');
  text.textContent = name;
  label.append(box, text);
  return label;
}

/** Around the middle of the map, as large as the screen. */
function boundsOnScreen() {
  const middle = map.project(map.getCenter());
  const half = window.L.point(window.innerWidth, window.innerHeight).divideBy(2);
  return plainBounds(
    window.L.latLngBounds(map.unproject(middle.subtract(half)), map.unproject(middle.add(half))),
  );
}

/** On a phone the map of a collection without rides has no room, but it is where the rider left it. */
const shownRegion = () => regionOf(map.getSize().x > 0 ? mapBoundsPlain() : boundsOnScreen());

/** The choices depend on the rides, the language and the rule there is. */
function fillChoices(rule) {
  const years = yearsToChoose({ tours: state.tours, rule, today: localToday() });
  dom.ruleYearSelect.replaceChildren(
    createOption({ value: '', text: t('rule.anyYear') }),
    ...years.map((year) => createOption({ value: String(year), text: String(year) })),
  );
  dom.ruleMonths.replaceChildren(...monthNames(i18n.intlLocale()).map(createMonth));
  dom.ruleRegionBefore.textContent = t('rule.sameRegion');
  dom.ruleRegionMap.remove();
  dom.ruleRegionBefore.remove();
  // A map that nobody has seen yet shows nothing that could be meant.
  if (!showsInitialView()) dom.ruleRegionSelect.append(dom.ruleRegionMap);
  if (rule?.region) dom.ruleRegionSelect.append(dom.ruleRegionBefore);
}

/** Said by the browser at the field, and only once the rider wants to save. */
function markProblem(rule) {
  const problem = problemOfRule(rule);
  const fields = [
    { field: dom.ruleYearSelect, key: 'rule.nothingChosen' },
    { field: dom.ruleMaxKmInput, key: 'rule.lengthsSwapped' },
  ];
  for (const { field, key } of fields) field.setCustomValidity(problem === key ? t(key) : '');
}

async function renderFitting() {
  const wanted = typedRule();
  markProblem(wanted);
  if (needsLines(wanted)) {
    dom.ruleFitting.textContent ||= t('lookBack.loading');
    await askForLines(state.tours);
  }
  if (!collection()) return;
  // Something else may have been chosen while the lines came.
  const rule = typedRule();
  const words = collectionRuleWords({ t, locale: i18n.intlLocale() });
  dom.ruleFitting.textContent =
    problemOfRule(rule) === ''
      ? words.fitting(fittingBy({ collection: collection(), rule, tours: state.tours }))
      : '';
}

async function save(rule) {
  const { collectionId } = about;
  if (needsLines(rule)) await askForLines(state.tours);
  const held = heldCollection(collectionId)?.queue.status().document;
  if (!held) return;
  // Other rides are elsewhere on the map.
  forgetFit();
  changeCollection(collectionId, ruleChange({ collection: held, rule, tours: state.tours }));
}

function end() {
  closeModal(dom.ruleModal);
  save({});
  toast(t('rule.ended'), { type: 'success' });
}

/** @param {{ view: () => { collection: import('../lib/collections.js').Collection & { id: string } } }} panel of a collection that is held */
export function openRuleDialog({ view }) {
  const { id, rule } = view().collection;
  about = {
    collectionId: id,
    regions: { map: shownRegion(), ...(rule?.region && { before: rule.region }) },
  };
  fillChoices(rule);
  setVisible(dom.endRuleButton, hasConditions(rule));
  const values = fieldsOfRule(rule);
  openForm({
    // One that was changed or ended since does not go on where the rider left it.
    key: JSON.stringify([id, rule]),
    values,
    onSave: (changed) => {
      if (Object.keys(changed).length > 0) {
        save(ruleOfFields({ ...values, ...changed }, about.regions));
      }
    },
  });
  dom.ruleFitting.textContent = '';
  renderFitting();
}

dom.ruleForm.addEventListener('input', renderFitting);
dom.endRuleButton.addEventListener('click', end);
