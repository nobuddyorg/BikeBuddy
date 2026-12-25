// @ts-check

import { LINE_COLOURS } from './lineColours.js';

export const GROUND = '#1e293b';

// Those of the map, each in its bright shade: on the dark ground the map's own would drown.
const BRIGHT_COLOURS = [
  '#60a5fa',
  '#fb923c',
  '#2dd4bf',
  '#c084fc',
  '#4ade80',
  '#f0abfc',
  '#fb7185',
];

/** The shade a line of the map has on a picture to share. @param {string} colour one of LINE_COLOURS */
export const brightColour = (colour) => BRIGHT_COLOURS[LINE_COLOURS.indexOf(colour)];
