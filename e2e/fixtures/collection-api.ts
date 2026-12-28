// The static suite's collections and trips: /api/v1/collections over what is kept in memory; trip-api.ts
// has what is particular to trips. No Playwright here: functions/test/unit/e2eMockContract.test.js sends the same requests to the real handlers (#574).
import { mockPhoto, planSummary, type MockPlan, type MockTour } from './api-responses';
import {
  createRouteStore,
  dayRoutesOf,
  tripSummary,
  tripView,
  type SentLine,
  type TripBody,
} from './trip-api';

interface PhotoReference {
  tourId: string;
  imageId: string;
}

/** Which rides belong to a collection by themselves; `{}` as what is sent ends it. */
interface CollectionRule {
  year?: number;
  months?: number[];
  region?: { south: number; west: number; north: number; east: number };
  minKm?: number;
  maxKm?: number;
  name?: string;
  leftOut?: string[];
}

/** What the app sends of a collection, and a new one with its `id`. */
export interface CollectionBody {
  kind: 'collection';
  name: string;
  description: string;
  order: 'date' | 'own';
  tourIds: string[];
  /** Absent in what a page from before planned routes were held sends. */
  planIds?: string[];
  itemOrder?: string[];
  highlights: PhotoReference[];
  dismissedImages: string[];
  cover?: PhotoReference;
  texts: { tourId: string; title: string; text: string; quote: string }[];
  rule?: CollectionRule;
  archived?: boolean;
}

interface Stored {
  id: string;
  /** The picture of the rider's own, '' once it was taken away; no save sends it. */
  ownCoverId?: string;
  recentSaveIds: string[];
  revision: number;
  createdAt: string;
  updatedAt: string;
}

export type MockCollection = CollectionBody & Stored;
export type MockTrip = TripBody & Stored;

/** A save names itself, so it counts once however often it is sent, and the version it was made on. */
export interface CollectionSave {
  saveId: string;
  revision: number;
  collection: CollectionBody | TripBody;
}

interface CollectionStore {
  collections: MockCollection[];
  trips?: MockTrip[];
  /** The account's tours, read anew by each request: one taken out of the array is deleted. */
  tours: MockTour[];
  /** The account's plans as stored now. */
  plans?: () => MockPlan[];
  now?: () => Date;
}

const SAVED_AT = '2026-07-01T00:00:00.000Z';
const MOST_HIGHLIGHTS = 24;

/** Which own cover each upload gives. */
export const OWN_COVER_ID = '0c0c0c0c-0c0c-4c0c-8c0c-0c0c0c0c0c0c';

const COLLECTION_NOT_FOUND = { error: 'errors.collectionNotFound' };
const COLLECTION_CHANGED = { error: 'errors.collectionChanged' };
const COLLECTION_INVALID = { error: 'errors.collectionInvalid' };

const isTrip = (stored: MockCollection | MockTrip): stored is MockTrip => stored.kind === 'trip';
const isCollection = (stored: MockCollection | MockTrip): stored is MockCollection =>
  stored.kind === 'collection';

const NEW_AND_SAVED = {
  description: '',
  recentSaveIds: [],
  revision: 1,
  createdAt: SAVED_AT,
  updatedAt: SAVED_AT,
};

export const mockCollection = (
  collection: Pick<MockCollection, 'id' | 'name'> & Partial<MockCollection>,
): MockCollection => ({
  ...NEW_AND_SAVED,
  kind: 'collection',
  order: 'date',
  tourIds: [],
  planIds: [],
  highlights: [],
  dismissedImages: [],
  texts: [],
  ...collection,
});

export const mockTrip = (
  trip: Pick<MockTrip, 'id' | 'name' | 'start' | 'days'> & Partial<MockTrip>,
): MockTrip => ({
  ...NEW_AND_SAVED,
  kind: 'trip',
  defaults: {
    departMinute: 540,
    breakMinutes: 20,
    motorwayKm: 20,
    curvy: false,
    longDayHours: 7,
  },
  stays: [],
  ideas: [],
  calendarSequence: 0,
  ...trip,
});

const savedAnswer = (stored: MockCollection | MockTrip) => ({
  id: stored.id,
  revision: stored.revision,
  updatedAt: stored.updatedAt,
  ...(isTrip(stored) && { dayRoutes: dayRoutesOf(stored) }),
});

const ownCoverOf = ({ ownCoverId }: Stored) =>
  ownCoverId ? { ownCover: mockPhoto({ id: ownCoverId }) } : {};

const isGiven = ([, value]: [string, unknown]) => value !== undefined;

/** An older page sends no list, costs, papers, cover or archive, and leaves what there is. */
function withHelpersAfter(body: TripBody, before?: MockCollection | MockTrip): TripBody {
  if (!before || !isTrip(before)) return body;
  const { list, costs, papers, cover, archived } = before;
  const kept = Object.fromEntries(
    Object.entries({ list, costs, papers, cover, archived }).filter(isGiven),
  );
  return { ...kept, ...Object.fromEntries(Object.entries(body).filter(isGiven)) } as TripBody;
}

/** A save without a rule or the archive comes from a page that knows none, and leaves what there is. */
function withKeptAfter<Body extends CollectionBody | TripBody>(
  body: Body,
  before?: MockCollection | MockTrip,
): Body {
  if (body.kind === 'trip') return withHelpersAfter(body, before) as Body;
  const { rule: sent, ...collection } = body;
  const rule = sent ?? (before && isCollection(before) ? before.rule : undefined) ?? {};
  const archived = body.archived ?? before?.archived;
  return {
    ...collection,
    ...(Object.keys(rule).length > 0 && { rule }),
    ...(archived !== undefined && { archived }),
  } as Body;
}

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

const collectionPlan = (plan: MockPlan) => ({
  ...planSummary(plan),
  outline: plan.route?.points ?? [],
});

/** What of the account is still there, in the collection's own order. */
const existing = <Item extends { id: string }>(ids: string[], items: Item[]) =>
  ids.flatMap((itemId) => items.filter(({ id }) => id === itemId));

function collectionDetail(
  stored: MockCollection,
  account: { tours: MockTour[]; plans: MockPlan[] },
) {
  const tours = existing(stored.tourIds, account.tours);
  const plans = existing(stored.planIds ?? [], account.plans);
  const heldIds = [...tours, ...plans].map(({ id }) => id);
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
      planIds: plans.map(({ id }) => id),
      ...(stored.itemOrder && {
        itemOrder: stored.itemOrder.filter((id) => heldIds.includes(id)),
      }),
      highlights: stored.highlights.filter((photo) => shown(photo).length > 0),
      ...(chosenCover && { cover }),
      texts: stored.texts.filter(({ tourId }) => tours.some(({ id }) => id === tourId)),
      ...(stored.rule && { rule: stored.rule }),
      ...(stored.archived && { archived: true }),
    },
    tours: tours.map(collectionTour),
    plans: plans.map(collectionPlan),
    highlights: { chosen, suggested, ...(shownCover && { cover: shownCover }) },
  };
}

export function createCollectionApi({
  collections,
  trips = [],
  tours,
  plans = () => [],
  now = () => new Date(),
}: CollectionStore) {
  let stored = [...collections, ...trips];
  let routes = createRouteStore(trips);
  const find = (collectionId: string) => stored.find(({ id }) => id === collectionId);
  const thumbnailOf = (cover: PhotoReference) =>
    tours.flatMap(photosOf).find(samePhoto(cover))?.thumbUrl ?? 'about:blank';

  const nameOwnCover = (collectionId: string, ownCoverId: string) => {
    stored = stored.map((one) => (one.id === collectionId ? { ...one, ownCoverId } : one));
    return find(collectionId);
  };

  const summary = (stored: MockCollection) => {
    const { id, kind, name, tourIds, planIds, updatedAt, rule, archived } = stored;
    const cover = stored.cover ?? collectionDetail(stored, { tours, plans: [] }).highlights.cover;
    const { ownCover } = ownCoverOf(stored);
    const coverUrl = ownCover?.thumbUrl ?? (cover && thumbnailOf(cover));
    return {
      id,
      kind,
      name,
      tourCount: tourIds.length,
      tourIds,
      planIds: planIds ?? [],
      updatedAt,
      ...(rule && { rule }),
      ...(archived && { archived: true }),
      ...(coverUrl && { coverUrl }),
    };
  };

  /** The chosen photo, else one of its rides, unlike the API the first. */
  const tripRow = (trip: MockTrip) => {
    const ids = trip.days.flatMap(({ tourIds = [] }) => tourIds);
    const photos = existing(ids, tours).flatMap(photosOf);
    const cover = trip.cover && photos.find(samePhoto(trip.cover));
    const { ownCover } = ownCoverOf(trip);
    return tripSummary(trip, routes.summaries(trip), (ownCover ?? cover ?? photos[0])?.thumbUrl);
  };

  return {
    /** The collections as stored now, for a spec to check. */
    stored: () => stored.filter(isCollection),
    /** The trips, in the same way. */
    storedTrips: () => stored.filter(isTrip),
    /** As if no route had been calculated yet, of any trip. */
    forgetRoutes: () => {
      routes = createRouteStore([]);
    },
    list: () => ({
      status: 200,
      body: {
        collections: [...stored]
          .sort((left, right) => right.updatedAt.localeCompare(left.updatedAt))
          .map((one) => (isTrip(one) ? tripRow(one) : summary(one))),
      },
    }),
    read: (collectionId: string) => {
      const found = find(collectionId);
      if (!found) return { status: 404, body: COLLECTION_NOT_FOUND };
      if (isCollection(found))
        return {
          status: 200,
          body: { ...collectionDetail(found, { tours, plans: plans() }), ...ownCoverOf(found) },
        };
      const collection = tripView(
        found,
        tours.map(({ id }) => id),
      );
      const dayRoutes = dayRoutesOf(found);
      return {
        status: 200,
        body: { collection, dayRoutes, routes: routes.summaries(found), ...ownCoverOf(found) },
      };
    },
    /** The route of a day, or a line of the rider's own to be stored. */
    route: (tripId: string, wanted: { dayId: string } | SentLine) => {
      const trip = find(tripId);
      return trip && isTrip(trip)
        ? routes.answer(trip, wanted)
        : { status: 404, body: COLLECTION_NOT_FOUND };
    },
    create: ({ id, ...body }: (CollectionBody | TripBody) & { id: string }) => {
      const existing = find(id);
      if (existing) return { status: 201, body: savedAnswer(existing) };
      const savedAt = now().toISOString();
      const collection = {
        ...withKeptAfter(body),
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
      if (before.kind !== body.kind) return { status: 400, body: COLLECTION_INVALID };
      if (before.recentSaveIds.includes(saveId)) return { status: 200, body: savedAnswer(before) };
      if (before.revision !== revision) return { status: 409, body: COLLECTION_CHANGED };
      const collection = {
        ...withKeptAfter(body, before),
        ...(before.ownCoverId && { ownCoverId: before.ownCoverId }),
        id: before.id,
        recentSaveIds: [...before.recentSaveIds, saveId],
        revision: revision + 1,
        createdAt: before.createdAt,
        updatedAt: now().toISOString(),
      };
      stored = stored.map((other) => (other.id === collectionId ? collection : other));
      return { status: 200, body: savedAnswer(collection) };
    },
    uploadCover: (collectionId: string) => {
      const found = nameOwnCover(collectionId, OWN_COVER_ID);
      if (!found) return { status: 404, body: COLLECTION_NOT_FOUND };
      return { status: 201, body: ownCoverOf(found) };
    },
    removeCover: (collectionId: string) =>
      nameOwnCover(collectionId, '')
        ? { status: 204, body: undefined }
        : { status: 404, body: COLLECTION_NOT_FOUND },
    remove: (collectionId: string) => {
      if (!find(collectionId)) return { status: 404, body: COLLECTION_NOT_FOUND };
      stored = stored.filter(({ id }) => id !== collectionId);
      routes.forget(collectionId);
      return { status: 204, body: undefined };
    },
  };
}

export type CollectionApi = ReturnType<typeof createCollectionApi>;
