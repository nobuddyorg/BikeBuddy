// Who is there when the page opens, and what it shows them: their rides, the copy of a trip while no
// network says who they are, or a stranger's page. The copy proves nobody: nothing is sent because of it,
// and the first answer after it decides.
import * as i18n from './i18n.js';
import { userFromAccount, userFromAuthResult } from '../lib/authConfig.js';
import { isUnreachable, startupStep } from '../lib/authFlow.js';
import { openAdminPage } from './adminEntry.js';
import {
  API_BASE,
  AUTH_CONFIG,
  bindToAccount,
  cachedAccount,
  checkSession,
  createAuthClient,
  isProviderThere,
  signInAtProvider,
  takeRedirectAnswer,
  within,
} from './api.js';
import {
  applyProfile,
  endLapsedSession,
  refreshUser,
  sessionEndedBy,
  signInAction,
  whenDevSignsIn,
} from './auth.js';
import { catchUp, loadCollections } from './collectionData.js';
import { openCollection } from './collectionList.js';
import {
  answersSoon,
  expectAnswer,
  SOON_MS,
  waitForNetwork,
  whenNetworkLost,
} from './connection.js';
import { OFFLINE_CHANGED, whenAnnounced } from './events.js';
import { offline } from './offlineState.js';
import { forgetDevice, offlineStore } from './offlineStore.js';
import { loadPlans } from './planData.js';
import { resumeKeptDraft } from './plannerEntry.js';
import { renderNav, startIn } from './places.js';
import { riderId } from './rider.js';
import { loadProfile } from './profileEntry.js';
import { consumeAccountLeftAt, consumeAdminLink } from './router.js';
import { loadTours, refreshTours, renderSidebar } from './sidebar.js';
import {
  isDevSignedOut,
  rememberSignedIn,
  rememberSilentSignIn,
  takeSilentSignInFlag,
  wasSignedIn,
} from './signInMemory.js';
import { state } from './state.js';
import { toast } from './toast.js';

const t = i18n.t;

// With nothing to show meanwhile, or once the network is back.
const PATIENCE_MS = 20_000;
// Until the network is back; the longest a timer takes.
const NO_END_MS = 2 ** 31 - 1;

const SYNTHETIC_USER = {
  id: 'local-dev-user',
  name: 'Local Dev',
  email: 'dev@localhost',
  createdAt: new Date().toISOString(),
};

/** What the device answers, or `otherwise` where its storage is blocked. */
async function fromDevice(ask, otherwise) {
  try {
    return await within(ask(), SOON_MS);
  } catch (error) {
    console.warn(error);
    return otherwise;
  }
}

/** Another rider's things go before anything is shown. */
async function claimDevice() {
  const ownerId = await fromDevice(offlineStore.riderId, '');
  if (ownerId === riderId()) return;
  if (ownerId) await forgetDevice();
  await fromDevice(() => offlineStore.claim(riderId()), undefined);
}

/** The copies that a rider without a network can be shown. @param {string} ownerId */
async function readCopies(ownerId) {
  if (!ownerId || !(await fromDevice(offlineStore.hasTrips, false))) return [];
  const { dueCopies } = await import('./tripCopies.js');
  return fromDevice(() => dueCopies(ownerId), []);
}

// Whoever asks for its address: the server tells everybody but the admin that it is not for them.
async function openLinkedAdminPage() {
  if (consumeAdminLink()) await openAdminPage();
}

async function reopenAccount() {
  const controlId = consumeAccountLeftAt();
  if (!controlId) return;
  const { openProfile } = await loadProfile();
  await openProfile();
  document.getElementById(controlId).focus();
}

/** Once all is on the screen, with the list of trips as it is now. */
async function renewCopies() {
  if (!state.user || state.collectionsLoadFailed || offline.since()) return;
  if (state.trips.length === 0 && !(await fromDevice(offlineStore.hasTrips, false))) return;
  // The second one now, as it cannot be fetched once the network has gone.
  const [{ refreshCopies }] = await Promise.all([
    import('./tripCopies.js'),
    import('./needsNetwork.js'),
  ]);
  await refreshCopies().catch((error) => console.warn(error));
}

async function loadLists() {
  await Promise.all([
    ...[loadTours(), loadPlans(), loadCollections()],
    ...[openLinkedAdminPage(), reopenAccount()],
  ]);
  renewCopies();
}

/** The skeleton of the page (css/feedback.css), as before its texts are there. */
const setWaiting = (isWaiting) => document.body.classList.toggle('i18n-loading', isWaiting);

// Renders before awaiting, so the Sign In prompt never lingers behind the tours request.
async function renderSignedIn() {
  setWaiting(false);
  state.loadingTours = true;
  renderNav();
  renderSidebar();
  // Before anything loads, so its rider cannot have begun another plan.
  await resumeKeptDraft();
}

async function startSignedIn() {
  rememberSignedIn();
  await claimDevice();
  expectAnswer();
  await renderSignedIn();
  // Signed out while the planner loaded.
  if (state.user) await Promise.all([loadLists(), refreshUser()]);
}

/** Without a network. @param {any[]} copies at least one, all of one rider */
async function showCopies(copies) {
  const [{ riderId: accountId, riderName: name }] = copies;
  const { listCopies } = await import('./tripCopies.js');
  state.user = { accountId, name };
  const { answer, copiedAt } = listCopies(copies);
  offline.set(copiedAt);
  await renderSignedIn();
  if (!state.user) return;
  // The one with something in it.
  startIn('collections');
  await loadLists();
  // A link, or the rider, may have opened something else.
  const isElsewhere = state.openCollectionId || state.selectedTourId || state.planning;
  if (state.user && offline.since() && !isElsewhere) await openCollection(answer.collection.id);
}

/** What was on the screen stays there. */
async function goOnline() {
  await claimDevice();
  offline.set(undefined);
  const hasTours = !state.loadingTours && !state.toursLoadFailed;
  await Promise.all([
    hasTours ? refreshTours().catch((error) => console.warn(error)) : loadTours(),
    ...[loadPlans(), loadCollections(), catchUp(), refreshUser()],
  ]);
  renewCopies();
}

/** Somebody else than the copy says: the page starts over for them. */
async function startOver() {
  // Another tab may have signed somebody else in, whose device it is by now.
  if ((await fromDevice(offlineStore.riderId, riderId())) === riderId()) await forgetDevice();
  window.location.reload();
  return true;
}

/** The network is there again. @returns {Promise<boolean>} whether that is settled */
async function comeBack() {
  const account = cachedAccount();
  const session = account ? await checkSession(PATIENCE_MS) : 'none';
  if (session === 'unreachable') return false;
  // Signed out meanwhile.
  if (!state.user) return true;
  if (session !== 'usable') {
    // Another tab has signed out, and with it everything has gone that is still on this screen.
    if ((await fromDevice(offlineStore.riderId, riderId())) !== riderId()) return startOver();
    offline.askForSignIn();
    // No redirect by itself: the copy stays on the screen.
    toast(t('offline.signIn'), { type: 'error', durationMs: NO_END_MS, action: signInAction() });
    return true;
  }
  const user = userFromAccount(account);
  if (user.accountId !== riderId()) return startOver();
  await bindToAccount(account);
  state.user = { ...user, ...state.user };
  rememberSignedIn();
  goOnline();
  return true;
}

async function comeBackInDev() {
  const response = await fetch(`${API_BASE}/api/v1/me`);
  if (!response.ok) return !(await sessionEndedBy(response));
  const user = await response.json();
  if (!state.user) return true;
  if (user.id !== riderId()) return startOver();
  state.user = { ...state.user, ...user };
  goOnline();
  return true;
}

const goOnLater = () => waitForNetwork(AUTH_CONFIG.useDevAuth ? comeBackInDev : comeBack);

/** While the page is in use. Without a copy there is nothing to go on with. @param {Date} since */
async function loseNetwork(since) {
  const hasTrips = await fromDevice(offlineStore.hasTrips, false);
  if (!hasTrips || !state.user || offline.since()) return;
  offline.set(since);
  goOnLater();
}

async function devSignIn() {
  const ownerId = await fromDevice(offlineStore.riderId, '');
  const copies = await readCopies(ownerId);
  try {
    const asking = fetch(`${API_BASE}/api/v1/me`);
    const response = await (copies.length > 0 ? within(asking, SOON_MS) : asking);
    if (await sessionEndedBy(response)) return;
    state.user = response.ok ? await response.json() : SYNTHETIC_USER;
  } catch {
    if (copies.length > 0) {
      goOnLater();
      await showCopies(copies);
      return;
    }
    // Dev mode only: no backend to reach (the frontend alone, or opened from file://).
    state.user = SYNTHETIC_USER;
  }
  await claimDevice();
  await renderSignedIn();
  // Signed out while the planner loaded.
  if (!state.user) return;
  const loading = loadLists();
  applyProfile(state.user);
  await loading;
}

// The page as the bridge (app.js): hands the identity provider's answer to the window that asked.
export async function relayAuthResponse() {
  // The way back to a tour's address (#/tour/…) changes only the hash, which loads no page.
  window.addEventListener('hashchange', () => window.location.reload());
  await window.msalRedirectBridge.broadcastResponseToMainFrame();
}

/** What needs a network says so, as long as there is none. */
async function markWhatNeedsNetwork() {
  if (!offline.since()) return;
  await import('./needsNetwork.js').catch((error) => console.warn(error));
}

export async function initAuth() {
  whenAnnounced(OFFLINE_CHANGED, markWhatNeedsNetwork);
  whenNetworkLost(loseNetwork);
  whenDevSignsIn(devSignIn);
  if (AUTH_CONFIG.useDevAuth) {
    if (isDevSignedOut()) renderNav();
    else await devSignIn();
    return;
  }
  // Asking may take seconds: whoever was signed in is no stranger meanwhile.
  setWaiting(wasSignedIn());
  try {
    await startSession();
  } finally {
    setWaiting(false);
  }
}

async function startSession() {
  await createAuthClient();
  const silentSignInTried = takeSilentSignInFlag();
  let result;
  try {
    result = await takeRedirectAnswer();
  } catch (error) {
    console.warn(error);
    // Lost on the way back from the provider: that is no answer.
    if (isUnreachable(error)) return restoreSession(silentSignInTried);
    // A silent sign-in that found no Entra session, or an interactive one that failed.
    if (silentSignInTried) return endLapsedSession();
    renderNav();
    toast(t('toast.signInError'), { type: 'error' });
    return;
  }
  if (result) {
    await bindToAccount(result.account);
    state.user = userFromAuthResult(result);
    return startSignedIn();
  }
  await restoreSession(silentSignInTried);
}

/** @param {{ account: object | undefined, copies: any[] }} known @returns {Promise<import('../lib/authFlow.js').Session>} */
async function sessionNow({ account, copies }) {
  if (!account) {
    // Asked only where the answer matters: a renewal is due, or a copy could be shown.
    if (!wasSignedIn() && copies.length === 0) return 'none';
    return (await isProviderThere(SOON_MS)) ? 'none' : 'unreachable';
  }
  const session = await checkSession(SOON_MS);
  // The provider may only be slow, and there is nothing to show meanwhile.
  const isWorthWaiting = session === 'unreachable' && copies.length === 0 && (await answersSoon());
  return isWorthWaiting ? checkSession(PATIENCE_MS) : session;
}

async function restoreSession(silentSignInTried) {
  const account = cachedAccount();
  const ownerId = await fromDevice(offlineStore.riderId, '');
  const accountId = account ? userFromAccount(account).accountId : ownerId;
  if (ownerId && ownerId !== accountId) await forgetDevice();
  if (account) await bindToAccount(account);
  const copies = ownerId === accountId ? await readCopies(ownerId) : [];
  const session = await sessionNow({ account, copies });
  const step = startupStep({ session, wasSignedIn: wasSignedIn(), silentSignInTried });
  if (step === 'restore') {
    state.user = userFromAccount(account);
    return startSignedIn();
  }
  if (step === 'wait') return waitForStart({ copies, silentSignInTried });
  if (step === 'silent-sign-in') {
    rememberSilentSignIn();
    return signInAtProvider({ prompt: 'none' });
  }
  if (step === 'session-ended') return endLapsedSession();
  renderNav();
}

/** Nobody can say who is there. What this browser remembers of the session stays as it is. */
async function waitForStart({ copies, silentSignInTried }) {
  if (silentSignInTried) rememberSilentSignIn();
  if (copies.length > 0) {
    goOnLater();
    await showCopies(copies);
    return;
  }
  renderNav();
  const removeNotice = toast(t('offline.noTrip'), { type: 'error', durationMs: NO_END_MS });
  waitForNetwork(async () => {
    removeNotice();
    await restoreSession(takeSilentSignInFlag());
    return true;
  });
}
