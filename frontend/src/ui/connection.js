// Whether the network answers. The browser only knows that there is one, also while a single bar in the
// mountains takes requests and answers none; so the API is asked, at its one address without a token.
import { state } from './state.js';
import { answeredAt, isApiAnswering, whenUnanswered, within } from './api.js';
import { offline } from './offlineState.js';

/** Longer nobody waits for a first answer before seeing what this device has. */
export const SOON_MS = 3000;
const CHECK_EVERY_MS = 30_000;

/** @type {(() => Promise<boolean>) | undefined} */
let goOn;
let isGoingOn = false;
let timer;

/** Asks whether the network is back, if the page waits for it. */
async function checkNetwork() {
  if (!goOn || !(await isApiAnswering()) || !goOn || isGoingOn) return;
  const next = goOn;
  isGoingOn = true;
  try {
    // It may have begun another waiting.
    if ((await next()) && next === goOn) stopWaiting();
  } finally {
    isGoingOn = false;
  }
}

/** For a page that has the network again, or nobody signed in any more. */
export function stopWaiting() {
  goOn = undefined;
  clearInterval(timer);
}

/**
 * Asks now, then now and again, and at once when the browser or the rider is back.
 *
 * @param {() => Promise<boolean>} next what to do then; answers whether that is done
 */
export function waitForNetwork(next) {
  goOn = next;
  clearInterval(timer);
  timer = setInterval(checkNetwork, CHECK_EVERY_MS);
  checkNetwork();
}

/** Whether the API answers within a few seconds. */
export const answersSoon = () => within(isApiAnswering(), SOON_MS).catch(() => false);

/** @type {(since: Date) => void} */
let hearLost = () => {};
/** @param {(since: Date) => void} listener hears that the network has gone while the page is in use, and when it last answered */
export const whenNetworkLost = (listener) => {
  hearLost = listener;
};

const isInUse = () => state.user && !offline.since() && !goOn;

function lose() {
  if (isInUse()) hearLost(answeredAt() ?? new Date());
}

/** For a page that starts as if there were a network: it is lost if nothing answers soon. */
export const expectAnswer = () =>
  setTimeout(() => {
    if (!answeredAt()) lose();
  }, SOON_MS);

let isLooking = false;

/** A request has failed, which may be its own fault; several of them ask only once. */
async function look() {
  if (isLooking) return;
  isLooking = true;
  if (offline.since()) await checkNetwork();
  else if (isInUse() && !(await answersSoon())) lose();
  isLooking = false;
}

whenUnanswered(look);
window.addEventListener('offline', look);
window.addEventListener('online', checkNetwork);
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') checkNetwork();
});
