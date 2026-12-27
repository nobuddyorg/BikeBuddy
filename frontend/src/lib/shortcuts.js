// @ts-check

/** @typedef {{ key: string, ctrlKey: boolean, metaKey: boolean, shiftKey: boolean, altKey: boolean }} KeyPress */

/** With Ctrl or Cmd alone: Alt with Ctrl types a character. @param {KeyPress} event @param {string} letter */
const isCommand = ({ key, ctrlKey, metaKey, shiftKey, altKey }, letter) =>
  key.toLowerCase() === letter && (ctrlKey || metaKey) && !shiftKey && !altKey;

/** Ctrl+Z or Cmd+Z; with Shift it redoes. @param {KeyPress} event */
export const isUndoShortcut = (event) => isCommand(event, 'z');

/** Ctrl+A or Cmd+A. @param {KeyPress} event */
export const isSelectAllShortcut = (event) => isCommand(event, 'a');
