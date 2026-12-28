// @ts-check
'use strict';

/**
 * The shape new documents are written in. A document without `schemaVersion` predates versioning;
 * scripts/backfillSchemaVersion.js brings a tour up to 1 once the stats backfill has run on it.
 *
 * Tour 1: an `images` array and every stat field (null when the GPX has no such data).
 * Tour 2: as 1, with the points moved to the tour's track item and their number in `pointCount`;
 * a tour still holding `heatmapData` inline is read as before (scripts/backfillTracks.js moves it).
 * Tour 3: as 2, with the stored sizes the upload quota sums (#549): `gpxBytes` on the tour and
 * `bytes` (full size plus thumbnail) on each image entry. A size still missing counts as nothing
 * until scripts/backfillStoredBytes.js reads it from the blobs.
 * Tour 4: as 3, with what the upload read off each photo on its image entry: `takenAt` (EXIF local
 * time without a zone, `2027-06-04T14:20:11`, only where the photo tells it), and `width`,
 * `height`, `sharpness` and `look` of the stored full size (lib/imageFacts.js). Any of them missing
 * means unknown, never an error; scripts/backfillImageFacts.js adds all but `takenAt`, which went
 * with the original.
 * Track 1: the tour's id and userId, its points in `heatmapData`, and `segmentStarts`, the index
 * where each GPX segment after the first begins (empty for one segment).
 * Plan 1: a planned route: its name, `stops` with optional names, the settings, the last calculated
 * `route` figures with its `points`, `createdAt` and `updatedAt`; both route fields are absent
 * where none was found.
 * Plan 2: as 1, with `avoidTolls` and `avoidFerries` among the settings, and `hasToll`, `hasFerry`,
 * `tolls` and `ferries` in its `route`. A plan without them reads as one that avoids neither, on a
 * route nothing is known of, so there is no backfill.
 * Collection 1: `kind` `collection`: its name, description and `order`, `tourIds`, the chosen
 * `highlights` and optional `cover` (tour and image ids), `dismissedImages`, `texts` by tour, the
 * `recentSaveIds`, `revision`, `createdAt` and `updatedAt`.
 * Collection 2: as 1, and beside it a second `kind`, `trip`: its name, description, optional
 * `startDate`, `start`, `defaults`, `days` with their stops and nights, `stays`, `ideas`,
 * `calendarSequence` (lib/tripSchema.js), and the last five fields of 1. A collection of 1 is read as
 * it is and written as 2 with its next save, so there is no backfill.
 * Collection 3: as 2, with what a trip's day may hold once it is ridden: `tourIds` (its rides, each on
 * one day), `done` and `skippedStops` (ids of its stops). A trip without them reads as one nobody has
 * ridden yet, so there is no backfill.
 * Collection 4: as 3, with the planned routes a collection may hold beside its rides: `planIds`, and
 * `itemOrder`, the rider's own order of both, read only where `order` is `own`. A collection without
 * them reads as one of rides alone, so there is no backfill.
 * Collection 5: as 4, with the optional `rule` by which the app fills a collection
 * (lib/collectionRule.js), and in it `leftOut`, the rides taken out by hand. A collection without one
 * reads as a plain list, so there is no backfill.
 * Collection 6: as 5, with what helps to plan a trip, all optional: its `list` to tick off, `costs` and
 * `papers`, `fuelRangeKm` among its `defaults`, `filledUp` on a stop, and `countryCode` and
 * `regionCodes` on every place that has a name. A trip without them reads as one where none of it was
 * written down yet, so there is no backfill.
 * Collection 7: as 6, with `avoidTolls` and `avoidFerries`, both optional, among a trip's `defaults`, on
 * a day and on its plan B. A trip without them reads as one that avoids neither and keeps its routes,
 * so there is no backfill.
 * Collection 8: as 7, with `archived`, whether the rider has put it away, and of a trip its `cover`, a
 * photo of one of its rides. One without them reads as one that is not put away and whose cover nobody
 * chose, so there is no backfill.
 * Collection 9: as 8, with `ownCoverId`, the picture of the rider's own that is its cover (lib/ownCover.js),
 * '' once it was taken away again. One without it reads as one that has none, so there is no backfill.
 * Collection route 1: the route of a day (lib/dayRoute.js) under the id of its trip and its
 * `fingerprint`; never changed, only created and deleted.
 * Collection route 2: as 1, with `tolls` and `ferries`: from and to how many kilometres each of them is.
 * One of 1 that has a toll or a ferry is calculated anew when its day is opened, so there is no backfill.
 * User 1: id, name, email, createdAt, and `language` once one is chosen; `role`, only where the
 * operator set it by hand, is never written here.
 * User 2: as 1, with `notTrips`, the ids of rides that were no trip, once the rider has said so. A
 * profile without it reads as one that has said nothing yet, so there is no backfill.
 * Limits 1: the one `service.limits` item in `users` (lib/riderLimits.js), created from the documents
 * there are when it is first needed.
 */
const TOUR_SCHEMA_VERSION = 4;
const TRACK_SCHEMA_VERSION = 1;
const PLAN_SCHEMA_VERSION = 2;
const COLLECTION_SCHEMA_VERSION = 9;
const COLLECTION_ROUTE_SCHEMA_VERSION = 2;
const USER_SCHEMA_VERSION = 2;
const LIMITS_SCHEMA_VERSION = 1;

module.exports = {
  TOUR_SCHEMA_VERSION,
  TRACK_SCHEMA_VERSION,
  PLAN_SCHEMA_VERSION,
  COLLECTION_SCHEMA_VERSION,
  COLLECTION_ROUTE_SCHEMA_VERSION,
  USER_SCHEMA_VERSION,
  LIMITS_SCHEMA_VERSION,
};
