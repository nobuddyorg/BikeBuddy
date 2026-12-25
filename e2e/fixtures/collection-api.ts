// The static suite's collections: /api/v1/collections over collections kept in memory. No Playwright
// here: functions/test/unit/e2eMockContract.test.js sends the same requests to the real handlers (#574).
import type { MockTour } from './api-responses';

interface PhotoReference {
  tourId: string;
  imageId: string;
}

/** What the app sends of a collection, and a new one with its `id`. */
export interface CollectionBody {
  kind: 'collection';
  name: string;
  description: string;
  order: 'date' | 'own';
  tourIds: string[];
  highlights: PhotoReference[];
  dismissedImages: string[];
  cover?: PhotoReference;
  texts: { tourId: string; title: string; text: string; quote: string }[];
}

export interface MockCollection extends CollectionBody {
  id: string;
  recentSaveIds: string[];
  revision: number;
  createdAt: string;
  updatedAt: string;
}

/** A save names itself, so it counts once however often it is sent, and the version it was made on. */
export interface CollectionSave {
  saveId: string;
  revision: number;
  collection: CollectionBody;
}

interface CollectionStore {
  collections: MockCollection[];
  /** The account's tours, read anew by each request: one taken out of the array is deleted. */
  tours: MockTour[];
  now?: () => Date;
}

const SAVED_AT = '2026-07-01T00:00:00.000Z';
const MOST_HIGHLIGHTS = 24;

const COLLECTION_NOT_FOUND = { error: 'errors.collectionNotFound' };
const COLLECTION_CHANGED = { error: 'errors.collectionChanged' };

export const mockCollection = (
  collection: Pick<MockCollection, 'id' | 'name'> & Partial<MockCollection>,
): MockCollection => ({
  kind: 'collection',
  description: '',
  order: 'date',
  tourIds: [],
  highlights: [],
  dismissedImages: [],
  texts: [],
  recentSaveIds: [],
  revision: 1,
  createdAt: SAVED_AT,
  updatedAt: SAVED_AT,
  ...collection,
});

const savedAnswer = ({ id, revision, updatedAt }: MockCollection) => ({ id, revision, updatedAt });

const samePhoto = (one: PhotoReference) => (other: PhotoReference) =>
  one.tourId === other.tourId && one.imageId === other.imageId;

const photosOf = ({ id: tourId, images }: MockTour) =>
  images.map(({ id: imageId, url, thumbUrl }) => ({ tourId, imageId, url, thumbUrl }));

type Photo = ReturnType<typeof photosOf>[number];

const takeNext = ({ photos }: { photos: Photo[] }) => photos.splice(0, 1);

// Tour by tour: first where none is chosen, then round by round. Unlike the API it does not look at
// how close two photos were taken.
function suggestedPhotos({
  tours,
  chosen,
  dismissed,
}: {
  tours: MockTour[];
  chosen: Photo[];
  dismissed: string[];
}) {
  const open = tours.map((tour) => ({
    hasChosen: chosen.some(({ tourId }) => tourId === tour.id),
    photos: photosOf(tour).filter(
      (photo) => !dismissed.includes(photo.imageId) && !chosen.some(samePhoto(photo)),
    ),
  }));
  const suggested = open.filter(({ hasChosen }) => !hasChosen).flatMap(takeNext);
  while (open.some(({ photos }) => photos.length > 0)) suggested.push(...open.flatMap(takeNext));
  return suggested.slice(0, Math.max(0, MOST_HIGHLIGHTS - chosen.length));
}

const collectionTour = (tour: MockTour) => ({
  id: tour.id,
  name: tour.name,
  createdAt: tour.createdAt,
  distance: tour.distance,
  elevationGain: tour.elevationGain ?? null,
  maxElevation: tour.maxElevation ?? null,
  durationSeconds: tour.durationSeconds ?? null,
  movingSeconds: tour.movingSeconds ?? null,
  images: tour.images.map(({ id, lat, lon }) => ({
    id,
    ...(lat !== undefined && lon !== undefined && { lat, lon }),
  })),
});

function collectionDetail(stored: MockCollection, account: MockTour[]) {
  const tours = stored.tourIds.flatMap((tourId) => account.filter(({ id }) => id === tourId));
  const photos = tours.flatMap(photosOf);
  const shown = (reference: PhotoReference) => photos.filter(samePhoto(reference));
  const { cover, dismissedImages } = stored;
  const chosen = stored.highlights.flatMap(shown);
  const suggested = suggestedPhotos({ tours, chosen, dismissed: dismissedImages });
  const [chosenCover] = cover ? shown(cover) : [];
  const shownCover = chosenCover ?? chosen[0] ?? suggested[0];
  return {
    collection: {
      id: stored.id,
      kind: stored.kind,
      name: stored.name,
      description: stored.description,
      order: stored.order,
      dismissedImages,
      revision: stored.revision,
      createdAt: stored.createdAt,
      updatedAt: stored.updatedAt,
      tourIds: tours.map(({ id }) => id),
      highlights: stored.highlights.filter((photo) => shown(photo).length > 0),
      ...(chosenCover && { cover }),
      texts: stored.texts.filter(({ tourId }) => tours.some(({ id }) => id === tourId)),
    },
    tours: tours.map(collectionTour),
    highlights: { chosen, suggested, ...(shownCover && { cover: shownCover }) },
  };
}

export function createCollectionApi({
  collections,
  tours,
  now = () => new Date(),
}: CollectionStore) {
  let stored = [...collections];
  const find = (collectionId: string) => stored.find(({ id }) => id === collectionId);
  const thumbnailOf = (cover: PhotoReference) =>
    tours.flatMap(photosOf).find(samePhoto(cover))?.thumbUrl ?? 'about:blank';

  const summary = ({ id, kind, name, tourIds, updatedAt, cover }: MockCollection) => ({
    id,
    kind,
    name,
    tourCount: tourIds.length,
    tourIds,
    updatedAt,
    ...(cover && { coverUrl: thumbnailOf(cover) }),
  });

  return {
    /** The collections as stored now, for a spec to check. */
    stored: () => stored,
    list: () => ({
      status: 200,
      body: {
        collections: [...stored]
          .sort((left, right) => right.updatedAt.localeCompare(left.updatedAt))
          .map(summary),
      },
    }),
    read: (collectionId: string) => {
      const collection = find(collectionId);
      return collection
        ? { status: 200, body: collectionDetail(collection, tours) }
        : { status: 404, body: COLLECTION_NOT_FOUND };
    },
    create: ({ id, ...body }: CollectionBody & { id: string }) => {
      const existing = find(id);
      if (existing) return { status: 201, body: savedAnswer(existing) };
      const savedAt = now().toISOString();
      const collection = {
        ...body,
        id,
        recentSaveIds: [],
        revision: 1,
        createdAt: savedAt,
        updatedAt: savedAt,
      };
      stored = [...stored, collection];
      return { status: 201, body: savedAnswer(collection) };
    },
    /** Also for a spec to call itself, as another device would. */
    save: (collectionId: string, { saveId, revision, collection: body }: CollectionSave) => {
      const before = find(collectionId);
      if (!before) return { status: 404, body: COLLECTION_NOT_FOUND };
      if (before.recentSaveIds.includes(saveId)) return { status: 200, body: savedAnswer(before) };
      if (before.revision !== revision) return { status: 409, body: COLLECTION_CHANGED };
      const collection = {
        ...body,
        id: before.id,
        recentSaveIds: [...before.recentSaveIds, saveId],
        revision: revision + 1,
        createdAt: before.createdAt,
        updatedAt: now().toISOString(),
      };
      stored = stored.map((other) => (other.id === collectionId ? collection : other));
      return { status: 200, body: savedAnswer(collection) };
    },
    remove: (collectionId: string) => {
      if (!find(collectionId)) return { status: 404, body: COLLECTION_NOT_FOUND };
      stored = stored.filter(({ id }) => id !== collectionId);
      return { status: 204, body: undefined };
    },
  };
}

export type CollectionApi = ReturnType<typeof createCollectionApi>;
