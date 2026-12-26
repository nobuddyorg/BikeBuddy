// @ts-check

const MAX_LINK_LENGTH = 500;

/**
 * A link the API stores and that may be opened: https, short enough, and without a user name or a
 * password, which can make one address look like another.
 *
 * @param {string} text
 */
export function isSafeLink(text) {
  if (!/^https:\/\/\S+$/.test(text) || text.length > MAX_LINK_LENGTH) return false;
  if (!URL.canParse(text)) return false;
  const { username, password } = new URL(text);
  return username === '' && password === '';
}
