// @ts-check

/** @param {string} text @param {string} marks */
export const trimMarksAtEnd = (text, marks) =>
  text.slice(0, text.split('').findLastIndex((unit) => !marks.includes(unit)) + 1);

/**
 * The text without any of these characters at its ends. An expression would try each run of them in
 * the middle of a long text again and again.
 *
 * @param {string} text
 * @param {string} marks
 */
export function trimMarks(text, marks) {
  const start = text.split('').findIndex((unit) => !marks.includes(unit));
  // Without any other character it is -1: the last mark, which goes below.
  return trimMarksAtEnd(text.slice(start), marks);
}
