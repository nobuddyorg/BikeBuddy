// @ts-check

/** @typedef {import('./tripDays.js').ListItem} ListItem */
/** @typedef {{ name: string, items: ListItem[] }} ListGroup `name` is '' for what has no group, which comes last */

/** Riders write the same word large or small. @param {string} text */
const asWord = (text) => text.trim().toLowerCase();

/** The groups in the order in which one first appears. @type {(list: ListItem[]) => ListGroup[]} */
export function groupsOf(list) {
  const names = [...new Set(list.map(({ group }) => group))];
  return [...names.filter((name) => name !== ''), '']
    .map((name) => ({ name, items: list.filter(({ group }) => group === name) }))
    .filter(({ items }) => items.length > 0);
}

/** A group that is there already as it is written there, else what was typed. @param {ListItem[]} list @param {string} typed */
export const groupNamed = (list, typed) =>
  list.find(({ group }) => asWord(group) === asWord(typed))?.group ?? typed.trim();

/**
 * The list of another trip for this one: new ids, nothing ticked, and without what is on it already.
 *
 * The answer is for `addListItems`.
 *
 * @type {(list: ListItem[], other: { from: ListItem[], newId: () => string }) => ListItem[]}
 */
export function takenOver(list, { from, newId }) {
  const known = new Set(list.map(({ text }) => asWord(text)));
  return from
    .filter(({ text }) => !known.has(asWord(text)))
    .map(({ text, group }) => ({ id: newId(), text, group: groupNamed(list, group) }));
}

const STARTER_GROUPS = ['list.startPapers', 'list.startBike', 'list.startLuggage'];

/**
 * A short list to start with, in the language of the page, for `addListItems`. The items of a group are
 * one string, divided by line breaks: `list.startPapers` and `list.startPapersItems`.
 *
 * @type {(language: { translate: (key: string) => string, newId: () => string }) => ListItem[]}
 */
export const starterList = ({ translate, newId }) =>
  STARTER_GROUPS.flatMap((key) =>
    translate(`${key}Items`)
      .split('\n')
      .map((text) => ({ id: newId(), text, group: translate(key) })),
  );
