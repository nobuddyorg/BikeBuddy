// The small parts the rows of an open trip are made of.
import * as i18n from './i18n.js';
import { createIcon, createTextSpan } from './dom.js';

const t = i18n.t;

/** @typedef {{ dayId?: string, stayId?: string, stopId?: string, ideaId?: string }} Ids what a button is about */

/**
 * A button that does nothing by itself: `action` says what a press does (ACTIONS in tripDays.js).
 *
 * @param {{ action: string, ids: Ids, className: string }} button
 */
export function createActionButton({ action, ids, className }) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = className;
  button.dataset.testid = `trip-${action}`;
  Object.assign(button.dataset, { action, ...ids });
  return button;
}

/** @param {{ action: string, ids: Ids, label: string }} button */
export function createTextAction({ action, ids, label }) {
  const button = createActionButton({ action, ids, className: 'btn btn-secondary trip-btn' });
  button.textContent = label;
  return button;
}

/** @param {{ action: string, ids: Ids, label: string, icon: string }} button */
export function createIconAction({ action, ids, label, icon }) {
  const className = 'btn btn-ghost collection-icon-btn';
  const button = createActionButton({ action, ids, className });
  button.setAttribute('aria-label', label);
  button.title = label;
  button.append(createIcon(icon));
  return button;
}

/** Opens the menu of a day or stop. @param {{ action: string, ids: Ids, label: string, menu: HTMLElement }} button */
export function createMenuAction({ menu, ...button }) {
  const opener = createIconAction({ ...button, icon: 'more' });
  opener.classList.add('trip-more-btn');
  opener.setAttribute('aria-expanded', 'false');
  opener.setAttribute('aria-controls', menu.id);
  return opener;
}

export function createGrip() {
  const grip = document.createElement('span');
  grip.className = 'trip-grip';
  grip.dataset.testid = 'trip-grip';
  grip.append(createIcon('grip'));
  return grip;
}

/** @param {{ className: string, text: string }} paragraph */
export function createParagraph({ className, text }) {
  const paragraph = document.createElement('p');
  paragraph.className = className;
  paragraph.textContent = text;
  return paragraph;
}

/** Something to look at, never by its colour alone. @param {string} text */
export function createWarning(text) {
  const warning = document.createElement('p');
  warning.className = 'trip-warning';
  warning.dataset.testid = 'trip-warning';
  warning.append(createIcon('warning'), createTextSpan('', text));
  return warning;
}

/** @param {{ className: string }} group @param {(Node | string)[]} children */
export function createGroup({ className }, children) {
  const group = document.createElement('div');
  group.className = className;
  group.append(...children);
  return group;
}

/**
 * A setting of a day in its card: `field` says which (FIELDS in tripDays.js).
 *
 * @param {{ field: string, dayId: string, label: string, value: string | number,
 *   options: { value: string | number, label: string }[] }} setting
 */
export function createSetting({ field, dayId, label, value, options }) {
  const select = document.createElement('select');
  Object.assign(select.dataset, { field, dayId, testid: `trip-field-${field}` });
  select.append(...options.map((option) => new Option(option.label, String(option.value))));
  select.value = String(value);
  const setting = document.createElement('label');
  setting.className = 'field';
  setting.append(createTextSpan('', label), select);
  return setting;
}

export const minutesLabel = (minutes) => t('trip.minutes', { minutes });

/** With the value it has now, if it is none of the usual ones. @param {number[]} usual @param {number} value */
export const choicesWith = (usual, value) =>
  [...new Set([...usual, value])].toSorted((one, other) => one - other);
