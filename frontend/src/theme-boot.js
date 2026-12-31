// Applies the chosen theme before the first paint: the deferred app.js may run after one, and
// the CSP (script-src 'self') admits no inline script. ui/theme.js takes over once the app has
// loaded; the storage key and the resolution here are the same as in lib/themeChoice.js,
// kept in step by hand because a classic script cannot import a module.
(function () {
  'use strict';
  var CHOICES = ['system', 'light', 'dark'];
  var COLOURS = { light: '#f8fafc', dark: '#0f1117' };
  var stored;
  try {
    stored = localStorage.getItem('bikebuddy-theme');
  } catch {
    // Storage can be blocked (privacy settings, a sandboxed frame); the OS preference then decides.
    stored = '';
  }
  if (CHOICES.indexOf(stored) < 0) stored = 'system';
  var theme = stored;
  if (theme === 'system') {
    theme = window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  }
  document.documentElement.dataset.theme = theme;
  var meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.content = COLOURS[theme];
})();
