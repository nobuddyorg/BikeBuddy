// @ts-check

// MSAL's codes for a request that never reached the identity provider: offline, not signed out.
const NETWORK_ERROR_CODES = new Set([
  'no_network_connectivity',
  'post_request_failed',
  'get_request_failed',
]);

/**
 * Whether only a sign-in gives a token again. Every MSAL error counts (an expired refresh token, a
 * silent iframe that timed out), except a network failure; anything else is a bug, not a session.
 *
 * @param {unknown} error
 */
export function needsSignIn(error) {
  const code = /** @type {{ errorCode?: unknown } | undefined} */ (error)?.errorCode;
  return typeof code === 'string' && !NETWORK_ERROR_CODES.has(code);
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
 * What a page load does once any redirect answer is handled. One silent (prompt=none) redirect
 * per tab renews a session the 24-hour refresh token, or a browser restart, has ended.
 *
 * @param {{ hasAccount: boolean, sessionUsable: boolean, wasSignedIn: boolean,
 *   silentSignInTried: boolean }} facts
 * @returns {'restore' | 'silent-sign-in' | 'session-ended' | 'signed-out'}
 */
export function startupStep({ hasAccount, sessionUsable, wasSignedIn, silentSignInTried }) {
  if (hasAccount && sessionUsable) return 'restore';
  if (wasSignedIn && !silentSignInTried) return 'silent-sign-in';
  return wasSignedIn || hasAccount ? 'session-ended' : 'signed-out';
}
