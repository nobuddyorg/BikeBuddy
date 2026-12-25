import * as i18n from './i18n.js';
import { formatBytes } from '../lib/format.js';
import { usedFraction } from '../lib/riders.js';

/** Fills the bar, and says the same in words. */
export function showSpace({ bar, text, space }) {
  const fraction = usedFraction(space);
  const locale = i18n.intlLocale();
  bar.style.width = `${fraction * 100}%`;
  bar.classList.toggle('progress-bar-full', fraction === 1);
  text.textContent = i18n.t('profile.spaceUsed', {
    used: formatBytes(space.usedBytes, locale),
    limit: formatBytes(space.limitBytes, locale),
  });
}
