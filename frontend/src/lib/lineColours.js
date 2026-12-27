// @ts-check

/**
 * The lines of a collection, in the order they are given out: each is told from its neighbours also
 * with red-green colour blindness, and from the map (lineColours.test.js).
 */
export const LINE_COLOURS = [
  '#1d4ed8',
  '#a84f08',
  '#0a7699',
  '#7e22ce',
  '#157a3b',
  '#a21caf',
  '#be123c',
];

/**
 * How the line at this place in the list looks: once every colour is used they start again, dashed,
 * and then in turn.
 *
 * @param {number} index
 * @returns {{ colour: string, dashed: boolean }}
 */
export const lineColour = (index) => ({
  colour: LINE_COLOURS[index % LINE_COLOURS.length],
  dashed: Math.floor(index / LINE_COLOURS.length) % 2 === 1,
});

/**
 * How the line of one of these looks, and its number among them.
 *
 * @param {Iterable<string>} ids
 * @param {string} id
 */
export function lineAmong(ids, id) {
  const index = [...ids].indexOf(id);
  return { number: index + 1, ...lineColour(index) };
}

/** How strong the band below the dots of what is only planned is, so that its colour is seen from afar. */
export const PLANNED_TINT = 0.5;

/** Of what was ridden on a day without a line of its own; white on it is readable. */
export const REST_COLOUR = '#64748b';
