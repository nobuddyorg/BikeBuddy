// The days of a trip one after the other, as they were ridden: their words and their pictures.
import { lookBackWords } from '../lib/lookBackWords.js';
import * as i18n from './i18n.js';
import { createIcon, createTextSpan } from './dom.js';
import { showItems } from './keyedList.js';
import { createLineDisc } from './lineDisc.js';
import { openSlideShow } from './slideShow.js';
import { createTextField, forgetTyped } from './storyText.js';
import { createThumbnail } from './thumbnail.js';

/** @typedef {import('../lib/lookBack.js').LookBack} LookBack */
/** @typedef {import('../lib/lookBack.js').Part} Part */
/**
 * @typedef {{
 *   list: HTMLElement, lookBack: LookBack, selectedId: string,
 *   onSelect: (partId: string) => void, onWrite: (partId: string, text: string) => void,
 * }} Story `onSelect` hears a tap on a day, '' for the selected one; `onWrite` what was written about one
 */

const t = i18n.t;

/** What was drawn last. @type {Story | undefined} */
let drawn;
/** The day whose text is being changed, '' for none. */
let writtenId = '';

const wordsNow = () => lookBackWords({ t, locale: i18n.intlLocale() });

/** A number stays in one line with its unit. @param {string[]} texts '' for one that is missing */
function createFacts(texts) {
  const facts = texts.filter(Boolean).map((text) => createTextSpan('story-fact', text));
  const line = createTextSpan('story-facts', '');
  line.append(...facts.flatMap((fact, index) => (index === 0 ? [fact] : [' · ', fact])));
  return line;
}

function createMain({ lookBack, part, onSelect }) {
  const words = wordsNow();
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'story-main';
  button.dataset.testid = 'story-day';
  const disc = createLineDisc({ ...part, isPlanned: part.kind === 'planned' });
  disc.setAttribute('aria-hidden', 'true');
  const text = document.createElement('span');
  text.className = 'story-text';
  // The spaces keep the parts apart in the button's name.
  text.append(
    createTextSpan('story-name', words.name(lookBack, part)),
    ' ',
    createTextSpan('visually-hidden', words.counted(lookBack, part)),
    ' ',
    createFacts([words.date(part), ...words.figures(part).map(({ text }) => text)]),
  );
  button.append(disc, text);
  // A row can be marked without being selected, as by a replay.
  button.addEventListener('click', () => onSelect(drawn.selectedId === part.id ? '' : part.id));
  return button;
}

const rowOf = (partId) => [...drawn.list.children].find(({ dataset }) => dataset.partId === partId);

/** The text becomes a field in its place, and the text again. @param {string} partId '' for none */
function writeAbout(partId) {
  const lastId = writtenId || partId;
  writtenId = partId;
  renderStory(drawn);
  // Gone, where the trip was changed elsewhere.
  rowOf(lastId)
    ?.querySelector(partId ? 'textarea' : '.story-write')
    ?.focus();
}

const textLabel = ({ lookBack, part }) =>
  t(part.text.text ? 'lookBack.editText' : 'lookBack.writeAbout', {
    name: wordsNow().name(lookBack, part),
  });

function createWriteButton({ lookBack, part }) {
  const label = textLabel({ lookBack, part });
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'btn btn-ghost icon-btn story-write';
  button.dataset.testid = 'story-write';
  button.title = label;
  button.setAttribute('aria-label', label);
  button.append(createIcon('write'));
  button.addEventListener('click', () => writeAbout(part.id));
  return button;
}

function createWritten(text) {
  const written = document.createElement('p');
  written.className = 'story-written';
  written.dataset.testid = 'story-written';
  written.textContent = text;
  return written;
}

const createField = ({ lookBack, part }) =>
  createTextField({
    id: part.id,
    label: textLabel({ lookBack, part }),
    text: part.text.text,
    onSave(text) {
      writeAbout('');
      if (text !== part.text.text) drawn.onWrite(part.id, text);
    },
    onClose: () => writeAbout(''),
  });

function createPictures({ lookBack, part }) {
  const name = wordsNow().name(lookBack, part);
  const list = document.createElement('ul');
  list.className = 'story-pictures';
  list.append(
    ...part.pictures.map((photo, index) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'image-open story-picture';
      button.dataset.testid = 'story-picture';
      button.setAttribute('aria-label', t('memory.photoAria', { number: index + 1, name }));
      // Stays where the photo is gone.
      button.style.backgroundColor = part.colour;
      button.append(createThumbnail(photo));
      button.addEventListener('click', () => openSlideShow(drawn, photo));
      const item = document.createElement('li');
      item.append(button);
      return item;
    }),
  );
  return list;
}

function createRest({ lookBack, part }) {
  const words = wordsNow();
  const row = document.createElement('li');
  row.className = 'story-rest';
  row.dataset.testid = 'story-rest';
  row.textContent = [words.date(part), words.counted(lookBack, part)].filter(Boolean).join(' · ');
  return row;
}

function createRow({ lookBack, part, onSelect }) {
  const isWritten = part.id === writtenId;
  if (part.kind === 'rest' && !part.text.text && !isWritten) return createRest({ lookBack, part });
  const row = document.createElement('li');
  row.className = 'story-day';
  const line = document.createElement('div');
  line.className = 'story-line';
  line.append(createMain({ lookBack, part, onSelect }));
  if (part.kind !== 'planned' && !isWritten) line.append(createWriteButton({ lookBack, part }));
  row.append(line);
  if (isWritten) row.append(createField({ lookBack, part }));
  else if (part.text.text) row.append(createWritten(part.text.text));
  if (part.pictures.length > 0) row.append(createPictures({ lookBack, part }));
  return row;
}

/** Selecting changes nothing else, so the row that was tapped keeps the focus. */
function markRow(row, isSelected) {
  row.classList.toggle('selected', isSelected);
  row.querySelector('.story-main')?.setAttribute('aria-pressed', String(isSelected));
}

/** Marks a day in the list alone, until it is drawn again. @param {string} partId '' for none */
export function markDay(partId) {
  for (const row of drawn.list.children) markRow(row, row.dataset.partId === partId);
}

/** Rides that arrive draw a day anew, and take nothing from under the rider who writes or reads there. */
function rememberFocus({ activeElement }) {
  const { partId } = activeElement?.closest('.story > li')?.dataset ?? {};
  if (!partId) return () => {};
  const { dataset, selectionStart, selectionEnd } = activeElement;
  return () => {
    if (activeElement.isConnected) return;
    const same = rowOf(partId)?.querySelector(`[data-testid="${dataset.testid}"]`);
    same?.focus({ preventScroll: true });
    if (selectionStart !== undefined) same?.setSelectionRange(selectionStart, selectionEnd);
  };
}

/** Called on each drawing of the look back. @param {Story} story */
export function renderStory(story) {
  const { list, lookBack, selectedId, onSelect } = story;
  if (drawn?.lookBack.id !== lookBack.id) {
    writtenId = '';
    forgetTyped();
  }
  drawn = story;
  const giveFocusBack = rememberFocus(document);
  showItems(
    list,
    lookBack.parts.map((part) => ({
      key: part.id,
      // Its line is on the map only, and long.
      look: { ...part, lines: undefined, isWritten: part.id === writtenId },
      create() {
        const row = createRow({ lookBack, part, onSelect });
        row.dataset.partId = part.id;
        return row;
      },
      update: (row) => markRow(row, part.id === selectedId),
    })),
  );
  giveFocusBack();
}
