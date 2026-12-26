import { readFileSync } from 'node:fs';
import { SUPPORTED_LOCALES, translate } from '../src/lib/i18n.js';

export const LANGUAGES = SUPPORTED_LOCALES.map(({ code }) => code);

/** What the sentences of the app are made with, in one language. */
export function languageOf(code) {
  const { intlLocale: locale } = SUPPORTED_LOCALES.find((supported) => supported.code === code);
  const messages = JSON.parse(
    readFileSync(new URL(`../src/locales/${code}.json`, import.meta.url), 'utf8'),
  );
  return { t: (key, params) => translate({ messages, key, params, locale }), locale };
}

/** With the spaces of numbers, units and French punctuation as a reader sees them. */
export const plain = (text) => text.replace(/[\u00a0\u202f\u2009]/g, ' ');
