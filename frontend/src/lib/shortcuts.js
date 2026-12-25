// @ts-check

/**
 * Ctrl+Z or Cmd+Z, and none of its neighbours: Shift redoes, and Alt with Ctrl types a character.
 *
 * @param {{ key: string, ctrlKey: boolean, metaKey: boolean, shiftKey: boolean, altKey: boolean }} event
 */
export function isUndoShortcut({ key, ctrlKey, metaKey, shiftKey, altKey }) {
  return key.toLowerCase() === 'z' && (ctrlKey || metaKey) && !shiftKey && !altKey;
}
