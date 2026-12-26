// Sends one GPX file to be stored as a ride, and nothing else: who asks for it says how that went.
import { API_BASE, getAccessToken } from './api.js';
import { announce, TOURS_WANTED } from './events.js';
import { xhrUpload } from './uploadRequest.js';

const NO_ANSWER = 'errors.uploadNetwork';
export const TOUR_MAY_BE_STORED = 'errors.tourUploadNetwork';

/** @param {{ file: File, fields?: Record<string, string>, onProgress?: (percent: number) => void }} ride */
export async function sendGpx({ file, fields = {}, onProgress = () => {} }) {
  const token = await getAccessToken();
  try {
    return await xhrUpload({ url: `${API_BASE}/api/v1/tours`, file, fields, token, onProgress });
  } catch (error) {
    // The tour may be stored all the same, and another try would store it twice.
    if (error.message === NO_ANSWER) throw new Error(TOUR_MAY_BE_STORED, { cause: error });
    throw error;
  }
}

/** Uploads one ride; without an answer the list is read again, so that it shows a stored one. @param {Parameters<typeof sendGpx>[0]} ride */
export async function uploadGpx(ride) {
  try {
    return await sendGpx(ride);
  } catch (error) {
    if (error.message === TOUR_MAY_BE_STORED) announce(TOURS_WANTED);
    throw error;
  }
}
