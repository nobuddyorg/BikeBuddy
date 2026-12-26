// @ts-check

import { foldText } from './foldText.js';
import { AND, FROM, TO, TO_WITH_FROM, VIA } from './itineraryWords.js';

export const ARROW = / ?(?:[-=–—]{0,2}>|[→➔➜➝➞➡⇒⟶►▶]\uFE0F?) ?/;
export const DASH = / [-–—]{1,3} /;
/** Whether places are parted by more than words or commas. @param {string} text */
export const isWay = (text) => ARROW.test(text) || DASH.test(text);
/** Also before the distance: "FR (188 km)". */
const COUNTRY_CODE = /^[A-Z]{2}(?=$| ?[([~≈:|]| \d)/;

const FROM_WORD = new RegExp(`^(?:${FROM}) `);
const VIA_WORD = new RegExp(` (?:${VIA}) `);
const TO_WORD = new RegExp(` (?:${TO}) `);
const TO_IN_ROUTE = new RegExp(` (?:${TO}|${TO_WITH_FROM}) `);
const AND_WORD = new RegExp(` (?:${AND}|&) `);

/** The text on both sides of the first such word, or nothing. @param {string} text @param {RegExp} word */
function around(text, word) {
  const found = word.exec(foldText(text));
  return found && [text.slice(0, found.index), text.slice(found.index + found[0].length)];
}

/** A country code ends its place, so what stands before it belongs to that. @param {string} text */
function betweenCommas(text) {
  /** @type {string[]} */
  const places = [];
  /** @type {string[]} */
  const open = [];
  for (const part of text.split(',').map((each) => each.trim())) {
    open.push(part);
    if (COUNTRY_CODE.test(part)) places.push(open.splice(0).join(', '));
  }
  return [...places, ...open];
}

/** "From Colmar to Titisee via Todtnau". @param {string} text */
function inSentence(text) {
  const [way, via] = around(text, VIA_WORD) ?? [text];
  const afterFrom = around(way, FROM_WORD)?.[1];
  const isRoute = via !== undefined || afterFrom !== undefined;
  const ends = around(afterFrom ?? way, isRoute ? TO_IN_ROUTE : TO_WORD);
  if (!ends) return undefined;
  const between = via === undefined ? [] : betweenCommas(via.split(AND_WORD).join(', '));
  return [ends[0], ...between, ends[1]];
}

/**
 * The places of a route, parted by arrows, else by dashes, else by words, else by commas.
 *
 * @param {string} text
 */
export function splitPlaces(text) {
  const mark = [ARROW, DASH].find((each) => each.test(text));
  return mark ? text.split(mark) : (inSentence(text) ?? betweenCommas(text));
}
