// Whether the page shows a trip from its copy on this device, as the network does not answer.
import { announce, OFFLINE_CHANGED } from './events.js';

/** @type {Date | undefined} */
let copiedAt;
let needsSignIn = false;

export const offline = {
  /** When the copy that is shown was made; undefined while the API answers. */
  since: () => copiedAt,

  /** Whether the network is back and only a sign-in is missing. */
  needsSignIn: () => needsSignIn,

  /** @param {Date | undefined} time */
  set(time) {
    copiedAt = time;
    needsSignIn = false;
    announce(OFFLINE_CHANGED);
  },

  /** The copy stays until the rider signs in. */
  askForSignIn() {
    needsSignIn = true;
    announce(OFFLINE_CHANGED);
  },
};
