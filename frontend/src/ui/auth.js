import * as i18n from './i18n.js';
import { state } from './state.js';
import {
  hideElement,
  setVisible,
  signInButton,
  userMenu,
  uploadButton,
  profileButton,
  signOutButton,
  pinToggle,
  detailPanel,
} from './dom.js';
import { initials } from '../lib/format.js';
import { parseErrorMessage } from '../lib/upload.js';
import { clearRouteLayer } from './routes.js';
import { clearPins } from './pins.js';
import { discardPlan, discardSavedPlan, keepUnsavedDraft, resumeKeptDraft } from './planner.js';
import { mayDropPlan } from './plannerSave.js';
import { consumeAdminLink, whenHistorySettled } from './router.js';
import { renderSidebar, loadTours } from './sidebar.js';
import { clearSelection } from './selectMode.js';
import { closeAllModals } from './modal.js';
import { loadPlans } from './planData.js';
import {
  dropUnsavedCollection,
  forgetCollections,
  loadCollections,
  mayDropCollection,
} from './collectionData.js';
import {
  forgetDevSignOut,
  forgetSignedIn,
  isDevSignedOut,
  rememberDevSignOut,
  rememberSignedIn,
  rememberSilentSignIn,
  takeSilentSignInFlag,
  wasSignedIn,
} from './sessionFlags.js';
import { userFromAccount, userFromAuthResult } from '../lib/authConfig.js';
import { startupStep } from '../lib/authFlow.js';
import { DEFAULT_TAB } from '../lib/sidebarView.js';
import {
  API_BASE,
  AUTH_CONFIG,
  LOGIN_REQUEST,
  apiRequest,
  bindToAccount,
  cachedAccount,
  createAuthClient,
  forgetAccounts,
  isSessionUsable,
  prepareAccountDeletion,
  signOutAtProvider,
} from './api.js';
import {
  forgetDevSignOut,
  forgetSignedIn,
  isDevSignedOut,
  rememberDevSignOut,
  rememberSignedIn,
  rememberSilentSignIn,
  takeSilentSignInFlag,
  wasSignedIn,
} from './signInMemory.js';
import { openAdminPage } from './adminEntry.js';
import { showRefusal } from './refusal.js';
import { toast } from './toast.js';
import { commitAllPending, discardAllPending } from './undoableAction.js';
import { announce, whenAnnounced, PLANS_CHANGED, SESSION_EXPIRED } from './events.js';

const REFUSED = 403;
const NO_PLACE_ERRORS = ['errors.ridersFull', 'errors.ridersPaused'];
const ACCOUNT_DELETED = 410;
// Enough for dozens of deletes, sent three at a time, and still an end if the server hangs.
const SIGN_OUT_COMMIT_WAIT_MS = 10_000;

const t = i18n.t;

let msalClient;

const SYNTHETIC_USER = {
  id: 'local-dev-user',
  name: 'Local Dev',
  email: 'dev@localhost',
  createdAt: new Date().toISOString(),
};

// One-way: a user without a saved language keeps the active one until choosing in settings.
function applyProfile(user) {
  if (user.language && user.language !== i18n.getLocale()) i18n.setLanguage(user.language);
}

async function devSignIn() {
  try {
    const response = await fetch(`${API_BASE}/api/v1/me`);
    if (await sessionEndedBy(response)) return;
    state.user = response.ok ? await response.json() : SYNTHETIC_USER;
  } catch {
    // Dev mode only: no backend to reach (the frontend alone, or opened from file://).
    state.user = SYNTHETIC_USER;
  }
  state.loadingTours = true;
  renderNavAuth();
  renderSidebar();
  resumeKeptDraft();
  const loading = Promise.all([loadTours(), loadPlans(), loadCollections(), openLinkedAdminPage()]);
  applyProfile(state.user);
  await loading;
}

async function signInSilently() {
  rememberSilentSignIn();
  await msalClient.loginRedirect({ ...LOGIN_REQUEST, prompt: 'none' });
}

// The page as the bridge (app.js): hands the identity provider's answer to the window that asked.
export async function relayAuthResponse() {
  // The way back to a tour's address (#/tour/…) changes only the hash, which loads no page.
  window.addEventListener('hashchange', () => window.location.reload());
  await window.msalRedirectBridge.broadcastResponseToMainFrame();
}

export async function initAuth() {
  if (AUTH_CONFIG.useDevAuth) {
    if (isDevSignedOut()) {
      renderNavAuth();
      return;
    }
    await devSignIn();
    return;
  }
  msalClient = await createAuthClient();
  const silentSignInTried = takeSilentSignInFlag();
  let result;
  try {
    result = await msalClient.handleRedirectPromise();
  } catch (error) {
    // A silent sign-in that found no Entra session, or an interactive one that failed.
    console.warn(error);
    if (silentSignInTried) return endLapsedSession();
    renderNavAuth();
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

async function restoreSession(silentSignInTried) {
  const account = cachedAccount();
  if (account) await bindToAccount(account);
  const step = startupStep({
    hasAccount: Boolean(account),
    sessionUsable: Boolean(account) && (await isSessionUsable()),
    wasSignedIn: wasSignedIn(),
    silentSignInTried,
  });
  if (step === 'restore') {
    state.user = userFromAccount(account);
    return startSignedIn();
  }
  if (step === 'silent-sign-in') return signInSilently();
  if (step === 'session-ended') return endLapsedSession();
  renderNavAuth();
}

function startSignedIn() {
  rememberSignedIn();
  return renderSignedIn();
}

// Signing in again would need the user's hand; the next load must not try silently again.
function endLapsedSession() {
  forgetSignedIn();
  renderNavAuth();
  offerSignIn();
}

export async function signIn() {
  if (AUTH_CONFIG.useDevAuth) {
    forgetDevSignOut();
    await devSignIn();
    return;
  }
  // A redirect, not a popup: no popup blocker, and the answer comes back through the bridge.
  try {
    await msalClient.loginRedirect(LOGIN_REQUEST);
  } catch (error) {
    console.error(error);
    toast(t('toast.signInError'), { type: 'error' });
  }
}

/** Signs out whoever has no account here, now or any more; resolves to whether it did. */
async function sessionEndedBy(response) {
  if (response.status === ACCOUNT_DELETED) {
    await signOutDeletedAccount();
    return true;
  }
  if (response.status !== REFUSED) return false;
  const error = parseErrorMessage(await response.text(), '');
  // Any other 403, as Azure's own for a stopped app, says nothing about a rider's place.
  if (!NO_PLACE_ERRORS.includes(error)) return false;
  await signOutRefusedRider(error);
  return true;
}

// The account is being deleted: its identity is gone within a day, so the session ends now.
async function signOutDeletedAccount() {
  toast(t('errors.accountDeleted'), { type: 'error' });
  await endLocalSession();
}

// BikeBuddy is full or paused. Microsoft keeps the sign-in account, so the way to delete it stays.
async function signOutRefusedRider(error) {
  const deleteSignInAccount = await prepareAccountDeletion();
  await endLocalSession();
  showRefusal({ reason: i18n.tApi(error), deleteSignInAccount });
}

/**
 * Ends the session in this browser only, so the page and its message stay; the provider's cookie
 * may outlive it (account deletion, whose directory user is gone within a day).
 */
export async function endLocalSession() {
  if (AUTH_CONFIG.useDevAuth) {
    rememberDevSignOut();
  } else {
    forgetSignedIn();
    await forgetAccounts();
  }
  // With the account or the token gone, a delete could only fail later on.
  discardAllPending();
  clearSignedInState();
  dropUnsavedWork();
}

// For the next person at this browser, nothing of it stays.
function dropUnsavedWork() {
  discardPlan();
  dropUnsavedCollection();
}

// While there is still a token to send them with, or a deleted tour is back at the next sign-in.
async function sendPendingDeletes() {
  // A second press would not wait for those already on their way.
  signOutButton.disabled = true;
  await commitAllPending({ waitAtMostMs: SIGN_OUT_COMMIT_WAIT_MS });
  signOutButton.disabled = false;
}

export async function signOut() {
  const confirmed = (await mayDropPlan()) && (await mayDropCollection());
  // A session that ended behind the question answered it with no, and is not to be renewed.
  if (confirmed || !state.user) forgetSignedIn();
  if (!confirmed) return;
  // Now, as an answer still on its way could end the session first and keep it for a next sign-in.
  dropUnsavedWork();
  await sendPendingDeletes();
  if (AUTH_CONFIG.useDevAuth) return endLocalSession();
  // A plan begun meanwhile goes too.
  dropUnsavedWork();
  await whenHistorySettled();
  try {
    await signOutAtProvider();
  } catch (error) {
    // The local session ends regardless; only the provider's cookie may outlive it.
    console.warn(error);
    await endLocalSession();
  }
}

function clearSignedInState() {
  state.user = null;
  state.tours = [];
  state.plans = [];
  state.plansLoaded = false;
  state.plansLoadFailed = false;
  state.sidebarTab = DEFAULT_TAB;
  state.selectedTourId = null;
  clearSelection();
  closeAllModals();
  forgetCollections();
  announce(PLANS_CHANGED);
  clearRouteLayer();
  clearPins();
  hideElement(pinToggle);
  hideElement(detailPanel);
  renderSidebar();
  renderNavAuth();
}

function offerSignIn() {
  toast(t('errors.unauthorized'), {
    type: 'error',
    action: { label: t('nav.signIn'), onClick: signIn },
  });
}

// Mid-session the sign-in waits for the toast's button: a redirect would drop unsaved work.
function askToSignInAgain() {
  if (!state.user) return;
  keepUnsavedDraft();
  clearSignedInState();
  discardSavedPlan();
  offerSignIn();
}

whenAnnounced(SESSION_EXPIRED, askToSignInAgain);

// Whoever asks for its address: the server tells everybody but the admin that it is not for them.
async function openLinkedAdminPage() {
  if (consumeAdminLink()) await openAdminPage();
}

// Renders before awaiting, so the Sign In prompt never lingers behind the tours request.
async function renderSignedIn() {
  state.loadingTours = true;
  renderNavAuth();
  renderSidebar();
  // Before anything loads, so its rider cannot have begun another plan.
  resumeKeptDraft();
  await Promise.all([
    loadTours(),
    loadPlans(),
    loadCollections(),
    refreshUser(),
    openLinkedAdminPage(),
  ]);
}

// Token claims can lack the name right after sign-up; a failure keeps the token's values.
export async function refreshUser() {
  const { response, networkError } = await apiRequest('/api/v1/me');
  if (networkError) return;
  if (await sessionEndedBy(response)) return;
  if (!response.ok) {
    console.warn(`GET /api/v1/me answered ${response.status}`);
    return;
  }
  const profile = await response.json();
  // Signed out while the answer was on its way.
  if (!state.user) return;
  state.user = { ...state.user, ...profile };
  renderNavAuth();
  applyProfile(state.user);
}

export function renderNavAuth() {
  const signedIn = !!state.user;
  setVisible(signInButton, !signedIn);
  setVisible(userMenu, signedIn);
  // Hidden, not disabled: signed out it could only explain itself in a tooltip touch never shows.
  setVisible(uploadButton, signedIn);
  if (!signedIn) return;
  const avatarInitials = initials(state.user.name || state.user.email);
  profileButton.textContent = avatarInitials;
  profileButton.setAttribute('aria-label', `${avatarInitials}, ${t('nav.profileAria')}`);
  profileButton.classList.add('btn-avatar');
  profileButton.title = state.user.name || state.user.email || t('common.account');
}
