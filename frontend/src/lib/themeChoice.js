// The theme the rider picked in the account, kept on the device like the line style, resolved
// against the OS preference. theme-boot.js repeats this resolution as a classic script on
// purpose: it has to run before any module loads (the CSP admits no inline script).

export const THEME_CHOICES = ['system', 'light', 'dark'];

/** @param {string} stored what the device kept ('' for nothing, or blocked storage) */
export function parseThemeChoice(stored) {
  return THEME_CHOICES.includes(stored) ? stored : 'system';
}

/** What the page shows: an explicit choice, or the OS's for system.
 *  @param {'system' | 'light' | 'dark'} choice @param {boolean} osPrefersDark */
export function resolvedTheme(choice, osPrefersDark) {
  if (choice !== 'system') return choice;
  return osPrefersDark ? 'dark' : 'light';
}
