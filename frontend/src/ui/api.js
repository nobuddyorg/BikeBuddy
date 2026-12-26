import { resolveAuthConfig } from '../lib/authConfig.js';
import {
  accessTokenFor,
  accountsBeside,
  needsSignIn,
  onlyAccount,
  requireCached,
} from '../lib/authFlow.js';
import { createAuthedFetch, createTokenSource, withBearer } from '../lib/session.js';
import { announce, OFFLINE_CHANGED, SESSION_EXPIRED, whenAnnounced } from './events.js';
import { offline } from './offlineState.js';

const msal = window.msal;

// Set by the classic config.js <script>, which index.html loads before this module.
export const AUTH_CONFIG = resolveAuthConfig(window.BIKEBUDDY_CONFIG || {});
export const API_BASE = AUTH_CONFIG.apiBase;
const LOGIN_REQUEST = { scopes: AUTH_CONFIG.loginScopes };

// The browser sets none, and MSAL shares one request among all who ask meanwhile.
const PROVIDER_LIMIT_MS = 10_000;
const HEALTH_LIMIT_MS = 10_000;

let msalClient;
// Whose page this is. The cache cannot tell: another tab may have signed in someone else since.
let account;

const noAnswer = (cause) =>
  Object.assign(new Error('No answer', { cause }), { errorCode: 'no_network_connectivity' });

/** @template T @param {Promise<T>} asked @param {number} limitMs @returns {Promise<T>} which fails like a missing network once it is too late */
export function within(asked, limitMs) {
  let timer;
  const isLate = new Promise((_resolve, reject) => {
    timer = setTimeout(() => reject(noAnswer()), limitMs);
  });
  return Promise.race([asked, isLate]).finally(() => clearTimeout(timer));
}

/** MSAL's own requests, with an end. */
const askProvider =
  (method) =>
  async (url, { headers, body } = {}) => {
    try {
      const signal = AbortSignal.timeout(PROVIDER_LIMIT_MS);
      const response = await fetch(url, { method, headers, body, signal });
      return {
        headers: Object.fromEntries(response.headers),
        status: response.status,
        body: await response.json(),
      };
    } catch (error) {
      throw noAnswer(error);
    }
  };

/** @returns {Promise<void>} once the client can say who is signed in */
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
    system: {
      networkClient: {
        sendGetRequestAsync: askProvider('GET'),
        sendPostRequestAsync: askProvider('POST'),
      },
    },
  });
  await msalClient.initialize();
}

/** What the provider answered to a redirect of an earlier page, null without one. */
export const takeRedirectAnswer = () => msalClient.handleRedirectPromise();

/** Leaves the page for the provider's sign-in. @param {{ prompt?: string }} [options] */
export const signInAtProvider = (options = {}) =>
  msalClient.loginRedirect({ ...LOGIN_REQUEST, ...options });

/** Whether a redirect would get anywhere, and not to the browser's own page for a missing network. */
export async function isProviderThere(limitMs) {
  const url = `${AUTH_CONFIG.authority}v2.0/.well-known/openid-configuration`;
  try {
    await fetch(url, { mode: 'no-cors', signal: AbortSignal.timeout(limitMs) });
    return true;
  } catch {
    return false;
  }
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

/** @type {Date | undefined} */
let lastAnswer;
/** When the API answered anything last; undefined while it has not. */
export const answeredAt = () => lastAnswer;

let hearUnanswered = () => {};
/** @param {() => void} listener hears of each request that got no answer */
export const whenUnanswered = (listener) => {
  hearUnanswered = listener;
};

/** Any answer counts, as a server in trouble is reached. It carries nothing and needs no token. */
export async function isApiAnswering() {
  try {
    const signal = AbortSignal.timeout(HEALTH_LIMIT_MS);
    await fetch(`${API_BASE}/api/v1/health`, { cache: 'no-store', signal });
    lastAnswer = new Date();
    return true;
  } catch (error) {
    console.warn(error);
    return false;
  }
}

// Starts a cold Function App while the page loads, so it is not awaited.
export function wakeApi() {
  if (!AUTH_CONFIG.useDevAuth) isApiAnswering();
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
 * Whether the cached session still gives a token.
 *
 * @param {number} limitMs @returns {Promise<import('../lib/authFlow.js').Session>}
 */
export async function checkSession(limitMs) {
  try {
    await within(acquireSilently({ forceRefresh: false }), limitMs);
    return 'usable';
  } catch (error) {
    if (needsSignIn(error)) return 'lapsed';
    console.warn(error);
    return 'unreachable';
  }
}

// Without a network the copy stays on the screen, whatever an old request learns.
const endSession = () => {
  if (!offline.since()) announce(SESSION_EXPIRED);
};
const tokens = createTokenSource({
  acquireSilently,
  needsInteraction: needsSignIn,
  onSessionExpired: endSession,
});
const authedFetch = createAuthedFetch({
  tokens,
  fetch: askApi,
  onSessionExpired: endSession,
});

async function askApi(url, options) {
  try {
    const response = await fetch(url, options);
    lastAnswer = new Date();
    return response;
  } catch (error) {
    hearUnanswered();
    throw error;
  }
}

/** How to end what is still asked for, once the page goes on without a network. */
const givingUp = new Set();
whenAnnounced(OFFLINE_CHANGED, () => {
  if (offline.since()) givingUp.forEach((giveUp) => giveUp(new Error('errors.network')));
});

/** Asks nothing while the page is offline: without a token a request would only end the session. */
function whileOnline(ask) {
  if (offline.since()) {
    hearUnanswered();
    return Promise.reject(new Error('errors.network'));
  }
  return new Promise((resolve, reject) => {
    givingUp.add(reject);
    ask()
      .then(resolve, reject)
      .finally(() => givingUp.delete(reject));
  });
}

// Throws SessionExpiredError when only a sign-in would give one; each upload attempt asks anew.
export const getAccessToken = () => whileOnline(tokens.token);

// No response at all (offline, a blocked token popup) is its own outcome, not an exception.
export async function apiRequest(path, options = {}) {
  try {
    return { response: await apiFetch(path, options) };
  } catch (networkError) {
    if (offline.since()) console.warn(networkError);
    else console.error(networkError);
    return { networkError };
  }
}

/** For what the rider did not ask for: answers nothing where it fails, and ends no session. */
export async function askQuietly(path) {
  if (offline.since()) return {};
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

export const apiFetch = (path, options = {}) =>
  whileOnline(() => authedFetch(API_BASE + path, options));
