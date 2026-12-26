// @ts-check

// Fast UX feedback only: the backend re-validates by magic bytes.

const BYTES_PER_MEGABYTE = 1024 * 1024;
export const MAX_UPLOAD_BYTES = 10 * BYTES_PER_MEGABYTE;
const MAX_IMAGE_BYTES = 10 * BYTES_PER_MEGABYTE;
export const MAX_IMAGE_BATCH = 20;
export const MAX_TOUR_IMAGES = 20;

export function isGpxFile(file) {
  return !!file && file.name.toLowerCase().endsWith('.gpx');
}

export function isImageFile(file) {
  if (!file) return false;
  return /^image\/(jpeg|png)$/.test(file.type) || /\.(jpe?g|png)$/i.test(file.name);
}

export function validateGpxUpload(file) {
  if (!isGpxFile(file)) return [{ key: 'errors.gpxType', params: {} }];
  if (file.size > MAX_UPLOAD_BYTES) {
    const maxMegabytes = MAX_UPLOAD_BYTES / BYTES_PER_MEGABYTE;
    return [{ key: 'errors.gpxSize', params: { maxMegabytes } }];
  }
  return [];
}

export function validateImageUpload(file) {
  if (!isImageFile(file)) return [{ key: 'errors.imageType', params: {} }];
  if (file.size > MAX_IMAGE_BYTES) {
    const maxMegabytes = MAX_IMAGE_BYTES / BYTES_PER_MEGABYTE;
    return [{ key: 'errors.imageSize', params: { maxMegabytes } }];
  }
  return [];
}

export function validateImageBatch(files) {
  if (files.length > MAX_IMAGE_BATCH) {
    return [{ key: 'errors.tooManyImages', params: { max: MAX_IMAGE_BATCH } }];
  }
  return [];
}

export function validateImageQuota(existingCount) {
  if (existingCount >= MAX_TOUR_IMAGES) {
    return [{ key: 'errors.tourImageLimit', params: { max: MAX_TOUR_IMAGES } }];
  }
  return [];
}

export function defaultTourName(fileName) {
  return fileName.replace(/\.gpx$/i, '');
}

/** What every system takes as the name of a file, or the fallback. */
export function fileBase(/** @type {{ name: string, fallback: string }} */ { name, fallback }) {
  const base = name.replace(/[^\p{L}\p{M}\p{N}_-]+/gu, '_');
  return /[\p{L}\p{N}]/u.test(base) ? base : fallback;
}

/** As the API names the file of a tour (tourResponse.js). @param {string} name */
export const gpxFileName = (name) => `${fileBase({ name, fallback: 'bikebuddy-route' })}.gpx`;

/** A trip for another rider. @param {string} name */
export const tripFileName = (name) => `${fileBase({ name, fallback: 'bikebuddy-trip' })}.json`;

/** @param {string} name */
export const calendarFileName = (name) => `${fileBase({ name, fallback: 'bikebuddy-trip' })}.ics`;

/** A picture to share. @param {string} name */
export const pictureFileName = (name) => `${fileBase({ name, fallback: 'bikebuddy' })}.png`;

/** A video to share. @param {{ name: string, type: string }} video `type` as the browser recorded it, 'video/mp4' */
export const videoFileName = ({ name, type }) =>
  `${fileBase({ name, fallback: 'bikebuddy' })}.${type.replace('video/', '')}`;

// The tour's photo cap counts only the files accepted before this one.
export function planImageUploads({ files, existingCount }) {
  let acceptedCount = existingCount;
  return files.map((file) => {
    const problems = [...validateImageQuota(acceptedCount), ...validateImageUpload(file)];
    if (problems.length === 0) acceptedCount++;
    return { file, problems };
  });
}
