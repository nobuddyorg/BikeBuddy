// @ts-check

const BYTES_PER_MEGABYTE = 1024 * 1024;
/** What the admin and a rider with more space have (MAX_STORED_BYTES_PER_USER in the API). */
export const MORE_SPACE_BYTES = 5 * 1024 * BYTES_PER_MEGABYTE;

/** @typedef {{ usedBytes: number, limitBytes: number }} Space */
/** @typedef {{ name: string | null, usedBytes: number, moreSpace: boolean, isAdmin: boolean }} Rider */

/** 0 to 1, also for somebody who had stored more before the limit came down. @param {Space} space */
export const usedFraction = ({ usedBytes, limitBytes }) => Math.min(usedBytes / limitBytes, 1);

/** @param {{ rider: Rider, spaceLimitBytes: number }} given @returns {Space} */
export const spaceOf = ({ rider, spaceLimitBytes }) => ({
  usedBytes: rider.usedBytes,
  limitBytes: rider.isAdmin || rider.moreSpace ? MORE_SPACE_BYTES : spaceLimitBytes,
});

/** Whoever uses the most space first. @template {Rider} T @param {T[]} riders */
export const byUsedSpace = (riders) =>
  [...riders].sort((left, right) => right.usedBytes - left.usedBytes);

/** @param {number} bytes */
export const toMegabytes = (bytes) => Math.round(bytes / BYTES_PER_MEGABYTE);
/** @param {number} megabytes */
export const fromMegabytes = (megabytes) => megabytes * BYTES_PER_MEGABYTE;
