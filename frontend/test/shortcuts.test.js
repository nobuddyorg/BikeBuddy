import { describe, it, expect } from 'vitest';
import { isUndoShortcut } from '../src/lib/shortcuts.js';

const press = (keys) =>
  isUndoShortcut({
    key: 'z',
    ctrlKey: false,
    metaKey: false,
    shiftKey: false,
    altKey: false,
    ...keys,
  });

describe('isUndoShortcut', () => {
  it.each([
    ['Ctrl+Z', { ctrlKey: true }],
    ['Cmd+Z', { metaKey: true }],
    ['Ctrl+Z under caps lock', { ctrlKey: true, key: 'Z' }],
  ])('takes %s', (_label, keys) => {
    expect(press(keys)).toBe(true);
  });

  it.each([
    ['Z alone', {}],
    ['Ctrl+Y', { ctrlKey: true, key: 'y' }],
    ['Ctrl+Shift+Z, which redoes', { ctrlKey: true, shiftKey: true, key: 'Z' }],
    ['AltGr+Z, which Windows reports as Ctrl+Alt', { ctrlKey: true, altKey: true }],
  ])('leaves %s alone', (_label, keys) => {
    expect(press(keys)).toBe(false);
  });
});
