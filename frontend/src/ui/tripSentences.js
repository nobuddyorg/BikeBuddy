import { createTripWords } from '../lib/tripWords.js';
import * as i18n from './i18n.js';

/** The sentences for what the rules of a trip answer, in the language of the page. */
export const tripWords = () => createTripWords({ translate: i18n.t, locale: i18n.intlLocale() });
