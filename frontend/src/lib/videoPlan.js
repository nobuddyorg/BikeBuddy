// @ts-check

// The first one a browser can record is taken. Phones and their apps play the first; the second is for a
// browser that does not say what is in its MP4.
const TYPES = [
  'video/mp4;codecs=avc1.640028',
  'video/mp4',
  'video/webm;codecs=vp9',
  'video/webm;codecs=vp8',
  'video/webm',
];

/** Time to read the title, and at the end what it was in all. */
const SECONDS_BEFORE = 1.5;
const SECONDS_AFTER = 3;

/** @param {(type: string) => boolean} canRecord @returns {string} '' where none of them can be recorded */
export const videoType = (canRecord) => TYPES.find(canRecord) ?? '';

/** @param {{ seconds: number }} timeline */
export const videoSeconds = ({ seconds }) => SECONDS_BEFORE + seconds + SECONDS_AFTER;

/** Where the replay is in a video that runs for so long. @param {{ seconds: number }} timeline @param {number} elapsed */
export const secondOfReplay = ({ seconds }, elapsed) =>
  Math.min(seconds, Math.max(0, elapsed - SECONDS_BEFORE));
