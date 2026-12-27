import { createHelperWords } from '../lib/helperWords.js';
import { createRoadWords } from '../lib/roadWords.js';
import { createTripWords } from '../lib/tripWords.js';
import { createWeatherWords } from '../lib/weatherWords.js';
import * as i18n from './i18n.js';

const language = () => ({ translate: i18n.t, locale: i18n.intlLocale() });

/** The sentences for what the rules of a trip answer, in the language of the page. */
export const tripWords = () => createTripWords(language());

/** The same for weather, rain and closed roads. */
export const weatherWords = () => createWeatherWords(language());

/** The same for a trip on the road. */
export const roadWords = () => createRoadWords(language());

/** The same for what helps to plan: draft, places on the way, fuel, costs, loops and holidays. */
export const helperWords = () => createHelperWords(language());
