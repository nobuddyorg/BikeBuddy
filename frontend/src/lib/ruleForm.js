// @ts-check

import { MAX_COLLECTION_ITEMS, itemIdsOf } from './collectionItems.js';
import { hasConditions, ruleChange } from './collectionRule.js';
import { riddenYears } from './riddenYears.js';

// The fields of the dialog that fills a collection by a rule, all of them as text.

/** @typedef {import('./collectionRule.js').Rule} Rule */
/** @typedef {import('./collectionRule.js').Region} Region */
/** @typedef {'' | 'map' | 'before'} RegionChoice anywhere, what the map shows, or the one the rule has */
/** @typedef {{ year: string, months: string, region: string, minKm: string, maxKm: string, name: string }} Fields `months` as '6,7', `region` a RegionChoice */

const asText = (/** @type {unknown} */ value = '') => String(value);

/** @param {Rule} [rule] none for a collection without one @returns {Fields} */
export const fieldsOfRule = ({ year, months, region, minKm, maxKm, name } = {}) => ({
  year: asText(year),
  months: asText(months),
  region: region ? 'before' : '',
  minKm: asText(minKm),
  maxKm: asText(maxKm),
  name: asText(name),
});

/** @param {string} text @returns {number[]} none for an empty field, or one that says nothing */
const numbersOf = (text) => text.split(',').map(Number).filter(Boolean);

/**
 * What the fields say; of an empty one nothing.
 *
 * @param {Fields} fields @param {{ map: Region, before?: Region }} regions @returns {Rule}
 */
export function ruleOfFields({ year, months, region, minKm, maxKm, name }, regions) {
  const chosenRegion = new Map(Object.entries(regions)).get(region);
  const [[theYear], [theMinKm], [theMaxKm]] = [year, minKm, maxKm].map(numbersOf);
  const theMonths = numbersOf(months);
  const theName = name.trim();
  return {
    ...(theYear && { year: theYear }),
    ...(theMonths.length > 0 && { months: theMonths }),
    ...(chosenRegion && { region: chosenRegion }),
    ...(theMinKm && { minKm: theMinKm }),
    ...(theMaxKm && { maxKm: theMaxKm }),
    ...(theName && { name: theName }),
  };
}

/** Why it cannot be saved, as the key of the sentence that says so; '' if it can. @param {Rule} rule */
export function problemOfRule(rule) {
  const { minKm = 0, maxKm = Infinity } = rule;
  if (!hasConditions(rule)) return 'rule.nothingChosen';
  return minKm > maxKm ? 'rule.lengthsSwapped' : '';
}

/**
 * The years to choose from, the latest first: those with rides, the present one, and that of the rule.
 *
 * @param {{ tours: import('./riddenYears.js').Ride[], rule?: Rule, today: string }} known
 */
export function yearsToChoose({ tours, rule = {}, today }) {
  const years = [Number(today.slice(0, 4)), ...riddenYears(tours).map(({ year }) => year)];
  if (rule.year) years.push(rule.year);
  return [...new Set(years)].sort((one, other) => other - one);
}

/**
 * How many rides would come in, and how many have room beside what stays in the collection either way.
 *
 * @param {Parameters<typeof ruleChange>[0]} change
 */
export function fittingBy({ collection, rule, tours }) {
  const { tourIds, goneIds } = ruleChange({ collection, rule, tours });
  const moving = new Set([...tourIds, ...goneIds]);
  const others = itemIdsOf(collection).filter((id) => !moving.has(id));
  return { fitting: tourIds.length, room: MAX_COLLECTION_ITEMS - others.length };
}
