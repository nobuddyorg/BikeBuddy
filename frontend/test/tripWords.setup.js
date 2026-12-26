import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { SUPPORTED_LOCALES, translate } from '../src/lib/i18n.js';
import { createTripWords } from '../src/lib/tripWords.js';

export const srcFile = (path) => fileURLToPath(new URL(`../src/${path}`, import.meta.url));
const messagesOf = (code) => JSON.parse(readFileSync(srcFile(`locales/${code}.json`), 'utf8'));

/** The sentences about a trip in one language. */
export const wordsIn = (code) => {
  const { intlLocale } = SUPPORTED_LOCALES.find((locale) => locale.code === code);
  const messages = messagesOf(code);
  return createTripWords({
    translate: (key, params) => translate({ messages, key, params, locale: intlLocale }),
    locale: intlLocale,
  });
};
