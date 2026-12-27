// The records of a look back: what stands out among its days or rides.
import { figureRuns } from '../lib/collectionView.js';
import { recordsOf } from '../lib/records.js';
import { lookBackWords } from '../lib/lookBackWords.js';
import * as i18n from './i18n.js';
import { createTextSpan, setVisible } from './dom.js';
import { showItems } from './keyedList.js';
import { createLineDisc } from './lineDisc.js';
import * as dom from './lookBackDom.js';

/** @typedef {import('../lib/lookBack.js').LookBack} LookBack */

function createNumber(text) {
  const number = document.createElement('strong');
  number.textContent = text;
  return number;
}

function createRecord({ lookBack, part, record, onSelect }) {
  const { kind } = record;
  const words = lookBackWords({ t: i18n.t, locale: i18n.intlLocale() });
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'record';
  button.dataset.testid = 'record';
  const text = document.createElement('span');
  text.className = 'record-text';
  const value = createTextSpan('record-value', '');
  for (const run of figureRuns(words.recordValue(kind, record.value)))
    value.append(run.isNumber ? createNumber(run.text) : run.text);
  text.append(createTextSpan('record-name', words.recordName(lookBack, kind)), ' ', value);
  const disc = createLineDisc(part);
  disc.setAttribute('aria-hidden', 'true');
  const partName = words.name(lookBack, part);
  // On its line, in the list and here it has the same number; the name would fill the box.
  button.title = partName;
  button.append(text, ' ', createTextSpan('visually-hidden', partName), disc);
  button.addEventListener('click', () => onSelect(part.id));
  const row = document.createElement('li');
  row.append(button);
  return row;
}

/** Called on each drawing of the look back. @param {{ lookBack: LookBack, onSelect: (partId: string) => void }} shown */
export function renderRecords({ lookBack, onSelect }) {
  const records = recordsOf(lookBack.parts);
  setVisible(dom.records, records.length > 0);
  showItems(
    dom.recordList,
    records.map((record) => {
      const part = lookBack.parts.find(({ id }) => id === record.partId);
      const { number, colour, name } = part;
      return {
        key: record.kind,
        look: [lookBack.id, record, number, colour, name],
        create: () => createRecord({ lookBack, part, record, onSelect }),
      };
    }),
  );
}
