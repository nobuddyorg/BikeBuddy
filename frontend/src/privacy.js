import * as i18n from './ui/i18n.js';

// The notice in the reader's language, chosen as the app chooses it (ui/i18n.js).
await i18n.init();
document.title = `${i18n.t('privacy.title')} · BikeBuddy`;

// Opened from the app it leads back to where the rider was, not to its start; in a tab of its own there is no way back.
document.getElementById('privacy-back').addEventListener('click', (event) => {
  if (history.length < 2 || !document.referrer.startsWith(location.origin)) return;
  event.preventDefault();
  history.back();
});
