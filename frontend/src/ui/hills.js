// Heights as hills, stretched to the box they stand in.
import { HILLS_BOX } from '../lib/hills.js';
import { createDrawing } from './dom.js';

/** @param {string} shape as lib/hills.js makes it */
export function createHills(shape) {
  const { width, height } = HILLS_BOX;
  const hills = createDrawing('svg', {
    viewBox: `0 0 ${width} ${height}`,
    preserveAspectRatio: 'none',
    'aria-hidden': 'true',
  });
  hills.append(createDrawing('path', { d: shape }));
  return hills;
}
