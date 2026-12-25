// @ts-check

import { ADDRESS, HOUSE, LODGING, PHONE, wholeWord } from './bookingWords.js';
import { foldText } from './foldText.js';
import { isSafeLink } from './safeLink.js';

// The longest name and address a trip keeps.
const MAX_TEXT_LENGTH = 200;
const MAX_LABEL_LENGTH = 40;

const NAME_LABEL = new RegExp(`^(?:${LODGING}) ?:?$`);
const ADDRESS_LABEL = new RegExp(`${wholeWord(ADDRESS)}.*:$|^(?:${ADDRESS})$`);
const HOUSE_LINE = new RegExp(`^(?:${HOUSE}) [^:.!?]{2,60}$`);
const CONTACT = /@|https?:/;
const TOWN_LINE = /^(?:[A-Z]{1,2}-)?\d{4,5} /;

const PHONE_NUMBER = new RegExp(
  `${wholeWord(PHONE)}[^+(\\d]{0,12}([+(]{0,2}\\d[\\d ()/.-]{3,26}\\d)|(\\+\\d[\\d ()/.-]{5,26}\\d)`,
);
const LINK = /https:\/\/[^\s<>"']+/g;
const CLOSING_MARKS = /[.,;:!?)\]]{1,3}$/;

/** What stands beside a label, or in the lines below it. @param {string[]} lines @param {number} index */
function valueAt(lines, index) {
  const [line, below = '', belowThat] = lines.slice(index, index + 3);
  const colon = line.indexOf(':');
  const beside = colon === -1 ? '' : line.slice(colon + 1).trim();
  if (beside) return beside;
  return TOWN_LINE.test(belowThat) ? `${below}, ${belowThat}` : below;
}

/** @param {string[]} lines @param {RegExp} label */
const valuesOf = (lines, label) =>
  lines.flatMap((line, index) => {
    const head = foldText(line.slice(0, line.indexOf(':') + 1) || line);
    return head.length <= MAX_LABEL_LENGTH && label.test(head) ? valueAt(lines, index) : [];
  });

const isKept = (/** @type {string} */ value) =>
  value !== '' && value.length <= MAX_TEXT_LENGTH && !CONTACT.test(value);

/**
 * Where a booking confirmation says one sleeps; '' for what it does not say.
 *
 * @param {string} text
 * @param {string} folded the same without its dates, which look like phone numbers (see foldText)
 */
export function contactIn(text, folded) {
  const lines = text
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);
  return {
    name:
      valuesOf(lines, NAME_LABEL).find(isKept) ??
      lines.find((line) => HOUSE_LINE.test(foldText(line))),
    address: valuesOf(lines, ADDRESS_LABEL).find(isKept),
    phone: PHONE_NUMBER.exec(folded)?.slice(1).find(Boolean),
    website: Array.from(text.matchAll(LINK), ([link]) => link.replace(CLOSING_MARKS, '')).find(
      isSafeLink,
    ),
  };
}
