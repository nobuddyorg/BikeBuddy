import { describe, it, expect } from 'vitest';
import {
  accessTokenFor,
  accountsBeside,
  hasAuthResponse,
  needsSignIn,
  onlyAccount,
  requireCached,
  startupStep,
} from '../src/lib/authFlow.js';

const msalError = (errorCode) => Object.assign(new Error(errorCode), { errorCode });

describe('needsSignIn', () => {
  it.each([
    'interaction_required',
    'login_required',
    // A silent iframe that never answered: before, this left the page half signed in.
    'timed_out',
    'no_tokens_found',
  ])('asks for a sign-in after %s', (code) => {
    expect(needsSignIn(msalError(code))).toBe(true);
  });

  it.each(['no_network_connectivity', 'post_request_failed', 'get_request_failed'])(
    'treats %s as offline, not signed out',
    (code) => {
      expect(needsSignIn(msalError(code))).toBe(false);
    },
  );

  it('leaves errors that are not MSAL errors to surface as bugs', () => {
    expect(needsSignIn(new TypeError('x is undefined'))).toBe(false);
    expect(needsSignIn({ errorCode: 42 })).toBe(false);
    expect(needsSignIn(undefined)).toBe(false);
  });
});

describe('the accounts this browser holds', () => {
  const rider = { homeAccountId: 'rider.tenant' };
  const other = { homeAccountId: 'other.tenant' };

  it('gives one to go on with only while there is no choice', () => {
    expect(onlyAccount([rider])).toBe(rider);
    expect(onlyAccount([])).toBeUndefined();
    expect(onlyAccount([rider, other])).toBeUndefined();
  });

  it('tells those that are not the account, whichever object it comes as', () => {
    expect(accountsBeside([rider, other], { ...rider })).toEqual([other]);
    expect(accountsBeside([rider], rider)).toEqual([]);
  });

  it('are enough for a token only if the account is among them', () => {
    expect(() => requireCached([other, rider], { ...rider })).not.toThrow();
  });

  it.each([
    ['signed out', []],
    ['replaced', [other]],
  ])('ask for a sign-in once another tab has %s the account', (_title, cached) => {
    let refusal;
    try {
      requireCached(cached, rider);
    } catch (error) {
      refusal = error;
    }
    expect(refusal).toMatchObject({
      message: 'Another tab has ended the session of this account',
      errorCode: 'account_mismatch',
    });
    expect(needsSignIn(refusal)).toBe(true);
  });
});

describe('accessTokenFor', () => {
  const rider = { homeAccountId: 'rider.tenant', username: 'rider@example.com' };
  const answerFor = (account) => ({ account, accessToken: 'token' });

  it('gives the token of the same account', () => {
    expect(accessTokenFor(rider, answerFor({ homeAccountId: 'rider.tenant' }))).toBe('token');
  });

  it.each([
    ['another account', { homeAccountId: 'other.tenant' }],
    ['no account', null],
  ])('refuses the token of %s, which only a sign-in resolves', (_title, account) => {
    let refusal;
    try {
      accessTokenFor(rider, answerFor(account));
    } catch (error) {
      refusal = error;
    }
    expect(refusal).toMatchObject({
      message: 'The identity provider answered for another account',
      errorCode: 'account_mismatch',
    });
    expect(needsSignIn(refusal)).toBe(true);
  });
});

describe('hasAuthResponse', () => {
  it('finds the answer in the fragment, where MSAL asks for it', () => {
    expect(hasAuthResponse({ search: '', hash: '#code=abc&state=xyz' })).toBe(true);
  });

  it('finds state as the first parameter, past the # or ?', () => {
    expect(hasAuthResponse({ search: '', hash: '#state=xyz&code=abc' })).toBe(true);
    expect(hasAuthResponse({ search: '?state=xyz&code=abc', hash: '' })).toBe(true);
  });

  it('finds the answer in the query', () => {
    expect(hasAuthResponse({ search: '?code=abc&state=xyz', hash: '' })).toBe(true);
  });

  it('finds an error answer, which carries state too', () => {
    expect(hasAuthResponse({ search: '', hash: '#error=login_required&state=xyz' })).toBe(true);
  });

  it("never mistakes the app's own URLs for one", () => {
    expect(hasAuthResponse({ search: '', hash: '' })).toBe(false);
    expect(
      hasAuthResponse({
        search: '?sort=date-desc&search=state',
        hash: '#/tour/abc',
      }),
    ).toBe(false);
    expect(hasAuthResponse({ search: '?q', hash: '#/tour/state' })).toBe(false);
  });
});

describe('startupStep', () => {
  const facts = {
    hasAccount: true,
    sessionUsable: true,
    wasSignedIn: true,
    silentSignInTried: false,
  };

  it('restores a session that still gives a token', () => {
    expect(startupStep(facts)).toBe('restore');
  });

  it('renews a lapsed session silently, once per tab', () => {
    expect(startupStep({ ...facts, sessionUsable: false })).toBe('silent-sign-in');
    expect(startupStep({ ...facts, sessionUsable: false, silentSignInTried: true })).toBe(
      'session-ended',
    );
  });

  it('renews silently after a browser restart dropped the cached account', () => {
    expect(startupStep({ ...facts, hasAccount: false, sessionUsable: false })).toBe(
      'silent-sign-in',
    );
    expect(
      startupStep({
        ...facts,
        hasAccount: false,
        sessionUsable: false,
        silentSignInTried: true,
      }),
    ).toBe('session-ended');
  });

  it('asks to sign in when a cached account lapsed without the signed-in flag', () => {
    expect(startupStep({ ...facts, sessionUsable: false, wasSignedIn: false })).toBe(
      'session-ended',
    );
  });

  it('stays signed out for someone who never signed in', () => {
    expect(
      startupStep({
        hasAccount: false,
        sessionUsable: false,
        wasSignedIn: false,
        silentSignInTried: false,
      }),
    ).toBe('signed-out');
    expect(
      startupStep({
        hasAccount: false,
        sessionUsable: false,
        wasSignedIn: false,
        silentSignInTried: true,
      }),
    ).toBe('signed-out');
  });

  it('never restores without an account, even if asked about its session', () => {
    expect(startupStep({ ...facts, hasAccount: false })).toBe('silent-sign-in');
  });
});
