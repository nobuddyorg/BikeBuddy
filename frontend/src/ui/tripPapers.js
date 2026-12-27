// Links to bookings, tickets and documents of the open trip; files are never stored.
import { isSafeLink } from '../lib/safeLink.js';
import { addPaper, changePaper, removePaper } from '../lib/tripChanges.js';
import * as i18n from './i18n.js';
import * as dom from './helperDom.js';
import { setVisible } from './dom.js';
import { showItems } from './keyedList.js';
import {
  createEditButton,
  createLine,
  createLineDialog,
  createLineForm,
  createLineText,
  isFilled,
  NEW_LINE,
} from './lineDialog.js';
import { newId } from './tripMaking.js';
import { applyWithUndo } from './tripNotice.js';
import { trip } from './tripStore.js';
import { applyChange } from './tripTalk.js';

const t = i18n.t;

const papers = () => trip().papers ?? [];
const papersChanged = () => ({ label: t('trip.did.papers') });

let lineForm;
/** What the fields were filled from: another device may have changed the paper since. */
let paperShown;

/** Opens in a tab of its own; what a file or an older page brought in is checked again. */
function createLink({ name, url }) {
  if (!isSafeLink(url)) return createLineText({ name, note: url });
  const link = document.createElement('a');
  link.href = url;
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
  return createLineText({ element: link, name, note: new URL(url).hostname });
}

const paperRow = (paper) => {
  const { id, name } = paper;
  const createContent = () => [
    createLink(paper),
    createEditButton({
      ...{ key: id, label: t('papers.edit', { name }) },
      onClick: () => editLine(paper),
    }),
  ];
  return {
    key: id,
    look: paper,
    create: () => createLine({ testid: 'paper', content: createContent() }),
    update: (line) => lineForm.placeIn(line, id),
  };
};

function render() {
  showItems(dom.paperRows, papers().map(paperRow));
  setVisible(dom.papersEmpty, papers().length === 0);
  setVisible(dom.addPaperButton, lineForm.place() !== NEW_LINE);
  lineForm.placeIn(dom.newPaper, NEW_LINE);
}

function checkLink() {
  const url = dom.paperUrl.value.trim();
  dom.paperUrl.setCustomValidity(url === '' || isSafeLink(url) ? '' : t('papers.notSafe'));
}

/** @param {{ id: string, name: string, url: string }} paper */
function editLine(paper) {
  if (!lineForm.leave()) return;
  paperShown = paper;
  const { id, name, url } = paper;
  dom.paperName.value = name;
  dom.paperUrl.value = url;
  checkLink();
  dom.removePaperButton.textContent = t('papers.remove', { name });
  setVisible(dom.removePaperButton, id !== NEW_LINE);
  lineForm.unfold(id);
}

function save(event) {
  event.preventDefault();
  if (!isFilled(dom.paperForm)) return;
  const paperId = lineForm.place();
  const typed = { name: dom.paperName.value, url: dom.paperUrl.value };
  const edits = Object.entries(typed).filter(([field, value]) => value !== paperShown[field]);
  const operation =
    paperId === NEW_LINE
      ? addPaper(trip(), { paper: { id: newId(), ...typed } })
      : changePaper(trip(), { paperId, changes: Object.fromEntries(edits) });
  if (edits.length === 0 || applyChange(operation, papersChanged())) lineForm.fold();
}

function remove() {
  applyWithUndo(removePaper(trip(), { paperId: lineForm.place() }), papersChanged());
  lineForm.fold();
}

function forget() {
  lineForm.reset();
  dom.paperForm.reset();
  dom.paperRows.replaceChildren();
}

let open = () => {};

/** Of the open trip. */
export const openTripPapers = () => open();

export function setup() {
  lineForm = createLineForm({
    form: dom.paperForm,
    holder: dom.paperForms,
    cancelButton: dom.cancelPaperButton,
    elsewhere: dom.addPaperButton,
    render,
  });
  open = createLineDialog({
    modal: dom.papersModal,
    closeButton: dom.closePapersButton,
    render,
    forget,
  });
  dom.addPaperButton.addEventListener('click', () => editLine({ id: NEW_LINE, name: '', url: '' }));
  dom.paperForm.addEventListener('submit', save);
  dom.paperUrl.addEventListener('input', checkLink);
  dom.removePaperButton.addEventListener('click', remove);
}
