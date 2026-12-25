import { resolveAuthConfig } from '../lib/authConfig.js';
import {
  accessTokenFor,
  accountsBeside,
  needsSignIn,
  onlyAccount,
  requireCached,
} from '../lib/authFlow.js';
import { createAuthedFetch, createTokenSource, withBearer } from '../lib/session.js';
import { announce, SESSION_EXPIRED } from './events.js';

const msal = window.msal;

// Set by the classic config.js <script>, which index.html loads before this module.
export const AUTH_CONFIG = resolveAuthConfig(window.BIKEBUDDY_CONFIG || {});
export const API_BASE = AUTH_CONFIG.apiBase;
export const LOGIN_REQUEST = { scopes: AUTH_CONFIG.loginScopes };

let msalClient;
// Whose page this is. The cache cannot tell: another tab may have signed in someone else since.
let account;

export async function createAuthClient() {
  // The page itself, already registered in Entra; app.js makes it the redirect bridge too.
  const appUrl = window.location.origin + window.location.pathname;
  msalClient = new msal.PublicClientApplication({
    auth: {
      clientId: AUTH_CONFIG.clientId,
      authority: AUTH_CONFIG.authority,
      knownAuthorities: AUTH_CONFIG.knownAuthorities,
      redirectUri: appUrl,
      postLogoutRedirectUri: appUrl,
    },
    // localStorage, not sessionStorage: the session survives closing the tab (not the browser).
    cache: { cacheLocation: 'localStorage' },
  });
  await msalClient.initialize();
  return msalClient;
}

export const cachedAccount = () => onlyAccount(msalClient.getAllAccounts());

/** Makes this page the account's, and the account the only one this browser holds tokens for. */
export async function bindToAccount(signedIn) {
  account = signedIn;
  for (const other of accountsBeside(msalClient.getAllAccounts(), signedIn)) {
    await msalClient.clearCache({ account: other });
  }
}

export async function forgetAccounts() {
  account = undefined;
  await msalClient.clearCache();
}

/** Leaves the page for the provider's sign-out, with no account left in this browser. */
export async function signOutAtProvider() {
  if (account) await bindToAccount(account);
  await msalClient.logoutRedirect({ account });
}

// Starts a cold Function App while the page loads; its answer carries nothing, so it is not awaited.
export function wakeApi() {
  if (AUTH_CONFIG.useDevAuth) return;
  fetch(`${API_BASE}/api/v1/health`).catch((error) => console.warn(error));
}

async function acquireSilently({ forceRefresh }) {
  // Never bound in dev auth, nor before a sign-in.
  if (!account) return '';
  requireCached(msalClient.getAllAccounts(), account);
  const answer = await msalClient.acquireTokenSilent({ ...LOGIN_REQUEST, account, forceRefresh });
  // Signed out while the token was on its way: nothing is sent with it any more.
  return account ? accessTokenFor(account, answer) : '';
}

/**
 * Whether the cached session still gives a token, asked once on load. Offline counts as usable:
 * the requests that follow report it.
 */
export async function isSessionUsable() {
  try {
    await acquireSilently({ forceRefresh: false });
    return true;
  } catch (error) {
    if (needsSignIn(error)) return false;
    console.warn(error);
    return true;
  }
}

const endSession = () => announce(SESSION_EXPIRED);
const tokens = createTokenSource({
  acquireSilently,
  needsInteraction: needsSignIn,
  onSessionExpired: endSession,
});
const authedFetch = createAuthedFetch({
  tokens,
  fetch: (url, options) => fetch(url, options),
  onSessionExpired: endSession,
});

// Throws SessionExpiredError when only a sign-in would give one; each upload attempt asks anew.
export const getAccessToken = tokens.token;

// No response at all (offline, a blocked token popup) is its own outcome, not an exception.
export async function apiRequest(path, options = {}) {
  try {
    return { response: await apiFetch(path, options) };
  } catch (networkError) {
    console.error(networkError);
    return { networkError };
  }
}

/** For what the rider did not ask for: answers nothing where it fails, and ends no session. */
export async function askQuietly(path) {
  try {
    const token = await acquireSilently({ forceRefresh: false });
    const response = await fetch(API_BASE + path, withBearer({}, token));
    return response.ok ? await response.json() : {};
  } catch (error) {
    console.warn(error);
    return {};
  }
}

/**
 * The request that deletes the account, for a rider this browser is about to sign out: it takes
 * its token along. Without one the API answers 401, which the caller shows.
 */
export async function prepareAccountDeletion() {
  const token = await getAccessToken().catch((error) => {
    console.warn(error);
    return '';
  });
  return () => fetch(`${API_BASE}/api/v1/account`, withBearer({ method: 'DELETE' }, token));
}

export function apiFetch(path, options = {}) {
  return authedFetch(API_BASE + path, options);
}
