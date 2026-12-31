import { describe, it, expect } from 'vitest';
import { THEME_CHOICES, parseThemeChoice, resolvedTheme } from '../src/lib/themeChoice.js';

describe('parseThemeChoice', () => {
  it('offers system, light and dark, in that order', () => {
    expect(THEME_CHOICES).toEqual(['system', 'light', 'dark']);
  });

  it('keeps every choice the control offers', () => {
    for (const choice of THEME_CHOICES) expect(parseThemeChoice(choice)).toBe(choice);
  });

  // Whatever an old or tampered device keeps must not break the boot.
  it('falls back to system for a choice that is not offered', () => {
    for (const stored of ['', 'DARK', 'sepia', 'null']) {
      expect(parseThemeChoice(stored)).toBe('system');
    }
  });
});

describe('resolvedTheme', () => {
  it('lets an explicit choice win over the OS preference', () => {
    expect(resolvedTheme('light', true)).toBe('light');
    expect(resolvedTheme('dark', false)).toBe('dark');
  });

  it('follows the OS preference only for system', () => {
    expect(resolvedTheme('system', true)).toBe('dark');
    expect(resolvedTheme('system', false)).toBe('light');
  });
});
