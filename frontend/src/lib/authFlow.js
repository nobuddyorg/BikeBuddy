// @ts-check

// MSAL's codes for a request that never reached the identity provider: offline, not signed out.
const NETWORK_ERROR_CODES = new Set([
  'no_network_connectivity',
  'post_request_failed',
  'get_request_failed',
  'network_error',
  // The tenant's metadata could not be read, which MSAL asks for before any token.
  'endpoints_resolution_error',
]);

/** @param {unknown} error */
const codeOf = (error) => /** @type {{ errorCode?: unknown } | undefined} */ (error)?.errorCode;

/** Whether the identity provider was not reached at all. @param {unknown} error */
export const isUnreachable = (error) => NETWORK_ERROR_CODES.has(String(codeOf(error)));

/**
 * Whether only a sign-in gives a token again. Every MSAL error counts (an expired refresh token, a
 * silent iframe that timed out), except a network failure; anything else is a bug, not a session.
 *
 * @param {unknown} error
 */
export function needsSignIn(error) {
  return typeof codeOf(error) === 'string' && !isUnreachable(error);
}

// With an errorCode like MSAL's own, so needsSignIn counts it.
class AccountMismatchError extends Error {
  /** @param {string} message */
  constructor(message) {
    super(message);
    this.errorCode = 'account_mismatch';
  }
}

/** @typedef {{ homeAccountId: string }} Account */

/**
 * The account to go on with; none if there are several, as MSAL lists them in no fixed order.
 *
 * @param {Account[]} cached
 */
export const onlyAccount = (cached) => (cached.length === 1 ? cached[0] : undefined);

/**
 * @param {Account[]} cached
 * @param {Account} account
 */
export const accountsBeside = (cached, { homeAccountId }) =>
  cached.filter((other) => other.homeAccountId !== homeAccountId);

/**
 * Another tab has signed this account out, or someone else in, once it is gone from the shared
 * cache; the hidden iframe would bring it back.
 *
 * @param {Account[]} cached
 * @param {Account} account
 */
export function requireCached(cached, { homeAccountId }) {
  if (cached.some((account) => account.homeAccountId === homeAccountId)) return;
  throw new AccountMismatchError('Another tab has ended the session of this account');
}

/**
 * The token, only if it is for this account: the hidden iframe answers for whoever is signed in at
 * the provider by now, and that rider's token must not act on this one's page.
 *
 * @param {Account} account
 * @param {{ account: Account | null, accessToken: string }} answer
 */
export function accessTokenFor({ homeAccountId }, { account, accessToken }) {
  if (account?.homeAccountId !== homeAccountId) {
    throw new AccountMismatchError('The identity provider answered for another account');
  }
  return accessToken;
}

/**
 * The identity provider's answer carries `state`, in the fragment or the query; the app's own URLs
 * never do. Such a page load is the redirect bridge, not the app.
 *
 * @param {{ search: string, hash: string }} url
 */
export function hasAuthResponse({ search, hash }) {
  return [search, hash].some((part) => new URLSearchParams(part.slice(1)).has('state'));
}

/**
 * What this browser knows of a rider's session: 'none' without an account in it, 'unreachable' while
 * nothing answers that could tell, neither yes nor no.
 *
 * @typedef {'usable' | 'lapsed' | 'none' | 'unreachable'} Session
 */

/**
 * What a page load does once any redirect answer is handled. One silent (prompt=none) redirect
 * per tab renews a session the 24-hour refresh token, or a browser restart, has ended.
 *
 * @param {{ session: Session, wasSignedIn: boolean, silentSignInTried: boolean }} facts
 * @returns {'restore' | 'wait' | 'silent-sign-in' | 'session-ended' | 'signed-out'} 'wait' for a network
 */
export function startupStep({ session, wasSignedIn, silentSignInTried }) {
  if (session === 'usable') return 'restore';
  if (session === 'unreachable') return 'wait';
  if (wasSignedIn && !silentSignInTried) return 'silent-sign-in';
  return wasSignedIn || session === 'lapsed' ? 'session-ended' : 'signed-out';
}
