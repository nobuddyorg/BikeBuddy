// Photos of rides on staticTest: an API that stores each one once by the id the page gave it, as
// functions/src/UploadImage does, and that can lose an answer.
import type { Page } from '@playwright/test';
import { json } from './api-mocks';
import { mockPhoto } from './api-responses';

const PHOTOS_PER_RIDE = 20;

export interface PhotoUploads {
  /** What each ride holds: the body of each upload that was stored, in their order. */
  storedFor(ride: { id: string }): Buffer[];
  /** How many requests came, also those that stored nothing. */
  requests(): number;
  /** The next photo is stored, and its answer gets lost on the way. */
  loseNextAnswer(): void;
  /** So many photos that the ride has room for this number only. */
  leaveRoomFor(ride: { id: string }, count: number): void;
  /** The next photo is refused with this key of http.js. */
  refuseNext(refusal: { status: number; error: string }): void;
}

export async function acceptPhotos(page: Page): Promise<PhotoUploads> {
  const stored = new Map<string, Map<string, Buffer>>();
  const room = new Map<string, number>();
  let requests = 0;
  let isAnswerLost = false;
  let refusal: { status: number; error: string } | undefined;
  const photosOf = (rideId: string) => {
    if (!stored.has(rideId)) stored.set(rideId, new Map());
    return stored.get(rideId) as Map<string, Buffer>;
  };
  await page.route('**/api/v1/tours/*/images?imageId=*', async (route) => {
    requests += 1;
    const request = route.request();
    const url = new URL(request.url());
    const rideId = url.pathname.split('/').at(-2) as string;
    const imageId = url.searchParams.get('imageId') as string;
    const photos = photosOf(rideId);
    if (refusal) {
      const { status, error } = refusal;
      refusal = undefined;
      return json(route, { status, body: { error } });
    }
    if (!photos.has(imageId)) {
      if (photos.size >= (room.get(rideId) ?? PHOTOS_PER_RIDE)) {
        return json(route, { status: 400, body: { error: 'errors.tourImageLimit' } });
      }
      photos.set(imageId, request.postDataBuffer() as Buffer);
    }
    if (isAnswerLost) {
      isAnswerLost = false;
      return route.abort('connectionreset');
    }
    return json(route, { status: 201, body: mockPhoto({ id: imageId }) });
  });
  return {
    storedFor: ({ id }) => [...photosOf(id).values()],
    requests: () => requests,
    loseNextAnswer: () => {
      isAnswerLost = true;
    },
    leaveRoomFor: ({ id }, count) => {
      room.set(id, count);
    },
    refuseNext: (next) => {
      refusal = next;
    },
  };
}
