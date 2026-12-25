// @ts-check

/** One UTF-16 unit for one, so that a place found in the folded text is the same place in the text. */
const foldUnit = (/** @type {string} */ unit) => unit.normalize('NFD')[0].toLowerCase()[0];

/**
 * Lower case and without accents, to compare what people type; exactly as long as the text. A text
 * whose accents stand as signs of their own keeps them: compose it first (`normalize('NFC')`).
 *
 * @param {string} text
 */
export const foldText = (text) => text.replace(/[A-Z\u0080-\uFFFF]/g, foldUnit);
