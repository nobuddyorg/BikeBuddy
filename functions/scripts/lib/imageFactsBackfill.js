'use strict';

const { imageBlobName } = require('../../src/lib/blobNames');
const { imageFacts } = require('../../src/lib/imageFacts');
const { queryItems } = require('./queryItems');
const { runBackfill } = require('./cli');

// Version 3 (the sizes, storedBytesBackfill.js); what each picture shows makes it 4.
const STORED_BYTES_SCHEMA_VERSION = 3;
const IMAGE_FACTS_SCHEMA_VERSION = 4;
const PENDING_TOURS_QUERY =
  'SELECT c.id, c.userId, c.images, c._etag FROM c ' +
  `WHERE c.schemaVersion = ${STORED_BYTES_SCHEMA_VERSION}`;

// Without its blob a photo's facts stay unknown, which every reader allows.
async function factsOfBlob(container, blobName) {
  let picture;
  try {
    picture = await container.getBlockBlobClient(blobName).downloadToBuffer();
  } catch (error) {
    if (error.statusCode !== 404) throw error;
    return {};
  }
  return imageFacts(picture);
}

// The blob name from the tour's own ids, as a delete names it, never from a stored name.
async function imageWithFacts({ tour, image, imagesContainer }) {
  // Uploaded onto an older tour since the facts exist.
  if (image.look) return image;
  const blobName = imageBlobName({ userId: tour.userId, tourId: tour.id, imageId: image.id });
  return { ...image, ...(await factsOfBlob(imagesContainer, blobName)) };
}

async function changeFor({ tour, imagesContainer }) {
  const images = await Promise.all(
    tour.images.map((image) => imageWithFacts({ tour, image, imagesContainer })),
  );
  const known = images.filter((image) => image.look).length;
  return {
    // Two operations, whatever the photo count: a patch takes at most ten.
    operations: [
      { op: 'set', path: '/images', value: images },
      { op: 'set', path: '/schemaVersion', value: IMAGE_FACTS_SCHEMA_VERSION },
    ],
    description: `record the facts of tour ${tour.id} (${known} of ${images.length} photo(s))`,
  };
}

async function forEachPendingTour({ toursContainer, imagesContainer, log, handle }) {
  const tally = { changed: 0, failed: 0 };
  for await (const tour of queryItems(toursContainer, PENDING_TOURS_QUERY)) {
    try {
      await handle(tour, await changeFor({ tour, imagesContainer }));
      tally.changed += 1;
    } catch (error) {
      tally.failed += 1;
      log.error(`Tour ${tour.id}: ${error.message}`);
    }
  }
  return tally;
}

async function planImageFactsBackfill({ toursContainer, imagesContainer, log }) {
  const tally = await forEachPendingTour({
    toursContainer,
    imagesContainer,
    log,
    handle: async (tour, { description }) => log.info(`Would ${description}`),
  });
  log.info(
    `Dry run, nothing changed: ${tally.changed} tour(s) would change, ${tally.failed} failed.`,
  );
  return tally;
}

// Conditional on the ETag read: a photo added meanwhile fails the tour (412), and a rerun takes it.
async function applyImageFactsBackfill({ toursContainer, imagesContainer, log }) {
  const tally = await forEachPendingTour({
    toursContainer,
    imagesContainer,
    log,
    handle: async (tour, { operations, description }) => {
      await toursContainer.item(tour.id, tour.userId).patch(operations, {
        accessCondition: { type: 'IfMatch', condition: tour._etag },
      });
      log.info(`Done: ${description}`);
    },
  });
  log.info(`Done: ${tally.changed} tour(s) changed, ${tally.failed} failed.`);
  return tally;
}

function runImageFactsBackfill(options) {
  return runBackfill({ ...options, plan: planImageFactsBackfill, apply: applyImageFactsBackfill });
}

module.exports = { planImageFactsBackfill, applyImageFactsBackfill, runImageFactsBackfill };
