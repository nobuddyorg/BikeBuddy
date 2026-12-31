// The theme chosen in the account (light, dark, or the system's), which belongs to this device,
// as the line style does. theme-boot.js has resolved the choice onto <html> before the first
// paint; from here on this module owns the attribute, the browser-chrome colour and the news.
import { parseThemeChoice, resolvedTheme } from '../lib/themeChoice.js';
import { readStored, store } from './deviceStorage.js';

const STORAGE_KEY = 'bikebuddy-theme';
// The one meta that theme-boot.js filled before the first paint.
const TAB_COLOURS = { light: '#f8fafc', dark: '#0f1117' };

const darkQuery = window.matchMedia('(prefers-color-scheme: dark)');
const listeners = new Set();

// Set before the first paint; the stylesheets and the map read it.
export const currentTheme = () => document.documentElement.dataset.theme || 'light';

/** The choice this device keeps; '' (nothing stored, or blocked storage) is 'system'. */
export const loadThemeChoice = () => parseThemeChoice(readStored(STORAGE_KEY));

/** Applies the choice this device keeps now; runs again whenever the OS preference changes. */
function applyTheme() {
  const theme = resolvedTheme(loadThemeChoice(), darkQuery.matches);
  document.documentElement.dataset.theme = theme;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', TAB_COLOURS[theme]);
  for (const listener of listeners) listener(theme);
}

/** @param {(theme: string) => void} listener @returns {() => void} */
export function whenThemeChanges(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function saveThemeChoice(choice) {
  store(STORAGE_KEY, choice);
  applyTheme();
}

// Both listeners re-read the stored choice, so one that outlives a changed choice cannot fight
// the newer one.
export function initTheme() {
  darkQuery.addEventListener('change', applyTheme);
  applyTheme();
}
