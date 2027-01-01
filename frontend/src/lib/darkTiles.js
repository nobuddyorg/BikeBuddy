// @ts-check

// The steps of .map-tiles-dark in css/tours-and-map.css, which Safari offers no canvas filter for.
const SATURATION = 0.6;
const BRIGHTNESS = 0.9;
const CONTRAST = 0.9;
const WHITE = 255;

const SCALE = BRIGHTNESS * CONTRAST;
const LIFT = ((1 - CONTRAST) / 2) * WHITE;

/**
 * The pixels of map tiles as the dark map shows them: inverted with the hue turned back, which is
 * the lightness inverted alone, then muted and softened.
 *
 * @param {Uint8ClampedArray} pixels red, green, blue and alpha in turn; changed in place
 */
export function darkenTiles(pixels) {
  for (let at = 0; at < pixels.length; at += 4) {
    const lightness = 0.213 * pixels[at] + 0.715 * pixels[at + 1] + 0.072 * pixels[at + 2];
    for (let channel = at; channel < at + 3; channel += 1) {
      const muted = WHITE - lightness + SATURATION * (pixels[channel] - lightness);
      pixels[channel] = SCALE * muted + LIFT;
    }
  }
}
