import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { basename } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { APIRequestContext, APIResponse } from '@playwright/test';
import { FOUND_PLACES, PLANNED_ROUTE } from '../fixtures/api-responses';
import type { MockTrip } from '../fixtures/collection-api';

// Through the API as the user, so every seeded tour and photo is a shape the handlers produce.

const fixture = (name: string) => fileURLToPath(new URL(`../fixtures/${name}`, import.meta.url));

/** JPEG fixtures: one without EXIF, two with an EXIF GPS position (latitude, longitude). */
export const PHOTOS = {
  untagged: fixture('sample.jpg'),
  at48_1_11_5: fixture('photo-gps-48.1-11.5.jpg'),
  at48_12_11_55: fixture('photo-gps-48.12-11.55.jpg'),
};

interface SeedTour {
  name: string;
  /** The ride's start (GPX metadata time), which becomes the tour's date and list order. */
  time: string;
  /** Track points as [latitude, longitude]; a short default, as the API refuses a GPX without a track. */
  points?: [number, number][];
}

export interface Seeder {
  /** Uploads a GPX track; returns the new tour's id. */
  tour(tour: SeedTour): Promise<string>;
  /** Saves a plan with two named stops and a calculated route. */
  plan(plan: { name: string }): Promise<void>;
  /** Makes a collection of these tours, in the order of their dates; returns its id. */
  collection(collection: { name: string; tourIds: string[] }): Promise<string>;
  /** Makes a trip as the static suite has it (fixtures/trips.ts). */
  trip(trip: MockTrip): Promise<void>;
  /** Uploads a photo fixture (PHOTOS) to a tour. */
  photo(photo: { tourId: string; path: string }): Promise<void>;
}

const DEFAULT_TRACK: [number, number][] = [
  [48.137, 11.575],
  [48.138, 11.576],
];

/** The recording of such a ride. */
export const gpx = ({ time, points = DEFAULT_TRACK }: SeedTour) =>
  '<?xml version="1.0"?><gpx version="1.1" xmlns="http://www.topografix.com/GPX/1/1">' +
  `<metadata><time>${time}</time></metadata><trk><trkseg>` +
  points.map(([latitude, longitude]) => `<trkpt lat="${latitude}" lon="${longitude}"/>`).join('') +
  '</trkseg></trk></gpx>';

const STORE_FIELDS = ['recentSaveIds', 'revision', 'createdAt', 'updatedAt'];

/** Without what the store adds, which the API refuses to be sent. */
export const sentTrip = (trip: object) =>
  Object.fromEntries(Object.entries(trip).filter(([field]) => !STORE_FIELDS.includes(field)));

async function expectCreated(response: APIResponse, what: string) {
  if (response.status() !== 201) {
    throw new Error(`seeding ${what} failed: HTTP ${response.status()} ${await response.text()}`);
  }
}

export function createSeeder(request: APIRequestContext): Seeder {
  return {
    tour: async (tour) => {
      const response = await request.post('/api/v1/tours', {
        multipart: {
          name: tour.name,
          file: {
            name: 'ride.gpx',
            mimeType: 'application/gpx+xml',
            buffer: Buffer.from(gpx(tour)),
          },
        },
      });
      await expectCreated(response, `tour "${tour.name}"`);
      const { id } = (await response.json()) as { id: string };
      return id;
    },
    plan: async ({ name }) => {
      const response = await request.post('/api/v1/plans', {
        data: {
          id: randomUUID(),
          name,
          stops: FOUND_PLACES.map((place) => ({
            lat: place.lat,
            lon: place.lon,
            name: place.name,
          })),
          motorwayKm: 20,
          curvy: true,
          roundTrip: false,
          route: PLANNED_ROUTE,
        },
      });
      await expectCreated(response, `plan "${name}"`);
    },
    collection: async ({ name, tourIds }) => {
      const id = randomUUID();
      const response = await request.post('/api/v1/collections', {
        data: {
          id,
          kind: 'collection',
          name,
          description: '',
          order: 'date',
          tourIds,
          highlights: [],
          dismissedImages: [],
          texts: [],
        },
      });
      await expectCreated(response, `collection "${name}"`);
      return id;
    },
    trip: async (trip) => {
      const response = await request.post('/api/v1/collections', { data: sentTrip(trip) });
      await expectCreated(response, `trip "${trip.name}"`);
    },
    photo: async ({ tourId, path }) => {
      const response = await request.post(`/api/v1/tours/${tourId}/images`, {
        multipart: {
          file: { name: basename(path), mimeType: 'image/jpeg', buffer: readFileSync(path) },
        },
      });
      await expectCreated(response, `photo ${basename(path)}`);
    },
  };
}
