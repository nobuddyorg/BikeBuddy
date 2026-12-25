import { state } from './state.js';

// Only this tab's storage: a shared computer keeps no plan beyond it. Rename when a draft's shape changes.
const STORAGE_KEY = 'bb-unsaved-plan';

let riderId = '';

// Dev auth has no Entra account.
const idOf = (user) => user.accountId ?? user.id;

/** Keeps an unsaved plan for its rider's next load of the page in this tab; null keeps none. */
export function keepDraft(draft) {
  if (state.user) riderId = idOf(state.user);
  try {
    if (draft) sessionStorage.setItem(STORAGE_KEY, JSON.stringify({ riderId, draft }));
    else sessionStorage.removeItem(STORAGE_KEY);
  } catch (error) {
    console.warn(error); // blocked or full: the plan is then lost with the page
  }
}

/** Whether a plan is kept at all, whoever it belongs to. */
export function hasKeptDraft() {
  try {
    return sessionStorage.getItem(STORAGE_KEY) !== null;
  } catch (error) {
    console.warn(error);
    return false;
  }
}

/** The plan kept for whoever is signed in now, once; null if there is none or it is someone else's. */
export function takeDraft() {
  let kept = null;
  try {
    kept = JSON.parse(sessionStorage.getItem(STORAGE_KEY));
  } catch (error) {
    console.warn(error);
  }
  if (!kept) return null;
  keepDraft(null);
  return kept.riderId === idOf(state.user) ? kept.draft : null;
}

function keep(draft) {
  // Neither: what was kept when the session ended waits for the sign-in.
  if (state.user || state.planning) keepDraft(draft && { ...draft, closed: !state.planning });
}

const isHidden = () => document.visibilityState === 'hidden';

/** Keeps a plan that was saved, dropped or brought back out of sight as it is now. */
export function keepDraftIfHidden(unsavedDraft) {
  if (isHidden()) keep(unsavedDraft());
}

/**
 * Keeps the plan while the page is out of sight, as a phone may drop it then, and when it goes.
 *
 * @param {() => object | null} unsavedDraft null without unsaved changes
 */
export function keepDraftWhileAway(unsavedDraft) {
  window.addEventListener('pagehide', () => keep(unsavedDraft()));
  document.addEventListener('visibilitychange', () => keep(isHidden() ? unsavedDraft() : null));
}
