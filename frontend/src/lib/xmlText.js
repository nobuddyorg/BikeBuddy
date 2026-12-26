// @ts-check

// Reads XML without a DOM. Each character is looked at once or twice however the text is made, and
// no entity but XML's own is ever replaced.

/** @typedef {(name: string, attributes: string) => void} OnOpen */
/** @typedef {{ open: OnOpen, close: (name: string) => void, text: (text: string) => void }} Listener */

const MAX_DEPTH = 50;

// An attribute holds no '<', so a tag that is never closed is given up at the next one.
const TAG =
  /<(\/?)(?:[\w.-]{1,50}:)?([\w.-]{1,50})((?:[^<>"']|"[^"<]{0,5000}"|'[^'<]{0,5000}'){0,5000})>/y;
const ENTITY = /&(?:(amp|lt|gt|quot|apos)|#(\d{1,7})|#x([\da-fA-F]{1,6}));/g;
/** @type {Record<string, string>} */
const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const LAST_CODE_POINT = 0x10ffff;

/** Between tags, but no tags themselves. */
const ASIDES = [
  { open: '<!--', close: '-->', isText: false },
  { open: '<![CDATA[', close: ']]>', isText: true },
  { open: '<?', close: '?>', isText: false },
];

/** @param {string} text */
const decoded = (text) =>
  text.replace(ENTITY, (entity, name, decimal, hexadecimal) => {
    if (name) return ENTITIES[name];
    const code = decimal ? Number(decimal) : Number.parseInt(hexadecimal, 16);
    return code <= LAST_CODE_POINT ? String.fromCodePoint(code) : entity;
  });

/** @param {string} text @param {number} start */
function asideAt(text, start) {
  const aside = ASIDES.find(({ open }) => text.startsWith(open, start));
  if (!aside) return undefined;
  const from = start + aside.open.length;
  const until = text.indexOf(aside.close, from);
  return until === -1
    ? undefined
    : { text: aside.isText ? text.slice(from, until) : '', end: until + aside.close.length };
}

/** @param {string} text @param {number} start */
function tagAt(text, start) {
  TAG.lastIndex = start;
  const found = TAG.exec(text);
  return found && { isEnd: found[1] === '/', name: found[2], rest: found[3], end: TAG.lastIndex };
}

/** @param {{ isEnd: boolean, name: string, rest: string }} tag @param {string[]} open @param {Listener} listener */
function follow({ isEnd, name, rest }, open, listener) {
  if (isEnd) {
    if (open.pop() !== name) return false;
    listener.close(name);
    return true;
  }
  listener.open(name, rest);
  if (rest.endsWith('/')) listener.close(name);
  else open.push(name);
  return open.length <= MAX_DEPTH;
}

/**
 * Tells what the text holds, element by element, their names without a prefix.
 *
 * @param {string} text
 * @param {Listener} listener
 * @returns {boolean} whether it is well formed to the end; a document type counts as not
 */
export function readXml(text, listener) {
  /** @type {string[]} */
  const open = [];
  let end = 0;
  for (let start = text.indexOf('<'); start !== -1; start = text.indexOf('<', end)) {
    listener.text(decoded(text.slice(end, start)));
    const aside = asideAt(text, start);
    const tag = aside ? null : tagAt(text, start);
    if (aside) listener.text(aside.text);
    else if (!tag || !follow(tag, open, listener)) return false;
    end = /** @type {{ end: number }} */ (aside ?? tag).end;
  }
  return end > 0 && open.length === 0;
}
