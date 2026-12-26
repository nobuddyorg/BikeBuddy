'use strict';

const { apiRoute } = require('../lib/functionsApp');
const authMiddleware = require('../middleware/authMiddleware');
const db = require('../lib/db');
const blobStorage = require('../lib/blobStorage');
const system = require('../lib/system');
const { loadOwnedTour } = require('../lib/ownedTour');
const { parseMultipart } = require('../lib/parseMultipart');
const { UnreadableImageError } = require('../lib/decodeImage');
const { resizeVariants } = require('../lib/resizeImage');
const { extractExif } = require('../lib/extractExif');
const { imageFacts } = require('../lib/imageFacts');
const { imageBlobName, thumbnailBlobName } = require('../lib/blobNames');
const { isJpegOrPng } = require('../lib/fileSignatures');
const { isImageContentType } = require('../lib/validation');
const { toSignedImage } = require('../lib/tourImages');
const { settleAll, withRollback } = require('../lib/settle');
const { ERROR_KEYS, error } = require('../lib/http');
const { refuseOverRate } = require('../lib/rateLimit');
const { refuseUpload } = require('../lib/riderAllowance');

const MAX_TOUR_IMAGES = 20;

async function readImageUpload(request, parseFile) {
  let file;
  try {
    file = await parseFile(request);
  } catch (parseError) {
    if (parseError.status !== 400) throw parseError;
    return { response: error(400, parseError.message) };
  }
  // The declared type and the actual bytes.
  if (!isImageContentType(file.mimeType) || !isJpegOrPng(file.buffer)) {
    return { response: error(400, ERROR_KEYS.imageType) };
  }
  return { file };
}

// Only the original still has EXIF; nothing mutates the buffer, so both read it at once.
async function decodePhoto(buffer, { readExif, resize, readFacts }) {
  try {
    const [exif, variants] = await Promise.all([readExif(buffer), resize(buffer)]);
    return { exif, variants, facts: await readFacts(variants.full) };
  } catch (decodeError) {
    if (!(decodeError instanceof UnreadableImageError)) throw decodeError;
    console.warn(`upload: unreadable photo (${decodeError.message})`);
    return { response: error(400, ERROR_KEYS.imageUnreadable) };
  }
}

const deleteVariants = (container, blobName) =>
  settleAll(
    [blobName, thumbnailBlobName(blobName)].map((name) =>
      blobStorage.deleteBlobIfExists(container, name),
    ),
    `Deleting the blobs of ${blobName} failed`,
  );

// Both uploads settle before a failure is reported, so the rollback races no upload.
async function storeVariants(container, { blobName, variants, rollback }) {
  const upload = (name, data) =>
    blobStorage.uploadBlob(container, {
      blobName: name,
      data,
      contentType: 'image/jpeg',
      cacheControl: blobStorage.IMMUTABLE_CACHE_CONTROL,
    });
  await withRollback(
    () =>
      settleAll(
        [upload(blobName, variants.full), upload(thumbnailBlobName(blobName), variants.thumbnail)],
        `Uploading the blobs of ${blobName} failed`,
      ),
    rollback,
  );
}

const findImage = (tour, imageId) => tour?.images?.find(({ id }) => id === imageId);

// Each 412 means another write landed first; a user's own edits cannot hold an upload forever.
const MAX_APPEND_ATTEMPTS = 10;

const appendOperation = (tour, image) =>
  tour.images
    ? { op: 'add', path: '/images/-', value: image }
    : // A tour written before the images field existed.
      { op: 'add', path: '/images', value: [image] };

async function tryAppend(container, { current, tourId, userId, image }) {
  if (!current) return 'gone';
  // Sent twice, as the first answer got lost: the other request was faster.
  if (findImage(current, image.id)) return 'appended';
  if ((current.images?.length ?? 0) >= MAX_TOUR_IMAGES) return 'full';
  try {
    await db.patchItem(container, {
      id: tourId,
      partitionKey: userId,
      etag: current._etag,
      operations: [appendOperation(current, image)],
    });
    return 'appended';
  } catch (patchError) {
    if (patchError.code === 404) return 'gone';
    if (patchError.code === 412) return 'conflict';
    throw patchError;
  }
}

/**
 * An atomic append guarded by the ETag of the tour it counted, so concurrent uploads cannot pass
 * the cap together; on a conflict it reads the tour again and counts again.
 *
 * @returns {Promise<'appended' | 'full' | 'gone'>}
 */
async function appendImageEntry(container, { tour, userId, image }) {
  const target = { tourId: tour.id, userId, image };
  let current = tour;
  for (let attempt = 1; ; attempt++) {
    const outcome = await tryAppend(container, { ...target, current });
    if (outcome !== 'conflict') return outcome;
    if (attempt === MAX_APPEND_ATTEMPTS) {
      throw new Error(`Precondition failed ${MAX_APPEND_ATTEMPTS} times appending to ${tour.id}`);
    }
    current = await db.readItem(container, { id: tour.id, partitionKey: userId });
  }
}

const REFUSALS = {
  full: () => error(400, ERROR_KEYS.tourImageLimit),
  gone: () => error(404, ERROR_KEYS.tourNotFound),
};

// A refused append leaves blobs no entry points to, so it rolls them back like a failed one.
async function recordImage(container, { tour, userId, image, rollback }) {
  const outcome = await withRollback(
    () => appendImageEntry(container, { tour, userId, image }),
    rollback,
  );
  if (outcome === 'appended') return {};
  await rollback();
  return { response: REFUSALS[outcome]() };
}

async function answerWith(image, { tourId, userId, imagesContainer, now }) {
  const signUrl = blobStorage.readUrlSigner({ container: imagesContainer, now: now() });
  return { status: 201, jsonBody: await toSignedImage(image, { userId, tourId, signUrl }) };
}

async function uploadImage(
  request,
  {
    authenticate = authMiddleware.authenticate,
    usersContainer = db.usersContainer,
    toursContainer = db.toursContainer,
    imagesContainer = blobStorage.imagesContainer,
    parseFile = parseMultipart,
    resize = resizeVariants,
    readExif = extractExif,
    readFacts = imageFacts,
    rateLimiter = system.uploadRateLimiter,
    byteLimiters = system.uploadByteLimiters,
    newId = system.newId,
    now = system.currentTime,
  } = {},
) {
  // The page's own id for the photo, so that it can send it again after an answer that got lost.
  const imageId = request.query.get('imageId') ?? newId();
  const guard = await loadOwnedTour(request, {
    authenticate,
    toursContainer,
    otherIdParams: { imageId },
  });
  if (guard.response) return guard.response;
  const { tour } = guard;
  const { userId } = guard.user;
  const throttled = refuseOverRate(rateLimiter, { userId, now: now() });
  if (throttled) return throttled;

  const created = { tourId: tour.id, userId, imagesContainer, now };
  const stored = findImage(tour, imageId);
  if (stored) return answerWith(stored, created);

  if (tour.images?.length >= MAX_TOUR_IMAGES) return error(400, ERROR_KEYS.tourImageLimit);
  const upload = await readImageUpload(request, parseFile);
  if (upload.response) return upload.response;

  const photo = await decodePhoto(upload.file.buffer, { readExif, resize, readFacts });
  if (photo.response) return photo.response;
  const { exif, variants, facts } = photo;
  // What is stored, not what was sent: the original is never kept.
  const bytes = variants.full.length + variants.thumbnail.length;
  const overAllowance = await refuseUpload({
    userId,
    profile: await db.readItem(usersContainer(), { id: userId, partitionKey: userId }),
    adding: { tours: 0, bytes },
    usersContainer,
    toursContainer,
    byteLimiters,
    now,
  });
  if (overAllowance) return overAllowance;
  const blobName = imageBlobName({ userId, tourId: tour.id, imageId });
  const container = await imagesContainer();
  // Not the blobs of a photo that the same request, sent twice, has recorded meanwhile.
  const rollback = async () => {
    const current = await db.readItem(toursContainer(), { id: tour.id, partitionKey: userId });
    if (!findImage(current, imageId)) await deleteVariants(container, blobName);
  };
  await storeVariants(container, { blobName, variants, rollback });

  const image = { id: imageId, blobName, bytes, ...exif, ...facts };
  const recorded = await recordImage(toursContainer(), {
    tour,
    userId,
    image,
    rollback,
  });
  return recorded.response ?? answerWith(image, created);
}

apiRoute('UploadImage', {
  methods: ['post'],
  route: 'tours/{tourId}/images',
  /* v8 ignore next */
  handler: (request) => uploadImage(request),
});

module.exports = { uploadImage, MAX_TOUR_IMAGES };
