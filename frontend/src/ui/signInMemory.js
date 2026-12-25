// What this browser remembers of a session beside MSAL's own cache.

// Dev mode has no session to clear, so an explicit sign-out is remembered here.
const DEV_SIGNED_OUT_KEY = 'bb-dev-signed-out';
// Set while a session exists, so a load after it lapsed (24-hour refresh token, browser restart)
// renews it silently instead of showing a stranger's signed-out page.
const SIGNED_IN_KEY = 'bb-signed-in';
// The tab's one silent (prompt=none) sign-in redirect, so a failed one never loops.
const SILENT_SIGN_IN_KEY = 'bb-silent-sign-in';

// Functions, as with storage blocked even naming it throws.
const local = () => localStorage;
const session = () => sessionStorage;

// Storage can be blocked: the flags then stay unset, which only costs the silent renewal, and the
// dev session starts signed in.
function setFlag(storage, key) {
  try {
    storage().setItem(key, '1');
  } catch (error) {
    console.warn(error);
  }
}

function clearFlag(storage, key) {
  try {
    storage().removeItem(key);
  } catch (error) {
    console.warn(error);
  }
}

function readFlag(storage, key) {
  try {
    return Boolean(storage().getItem(key));
  } catch {
    return false;
  }
}

export const rememberDevSignOut = () => setFlag(local, DEV_SIGNED_OUT_KEY);
export const forgetDevSignOut = () => clearFlag(local, DEV_SIGNED_OUT_KEY);
export const isDevSignedOut = () => readFlag(local, DEV_SIGNED_OUT_KEY);

export const rememberSignedIn = () => setFlag(local, SIGNED_IN_KEY);
export const forgetSignedIn = () => clearFlag(local, SIGNED_IN_KEY);
export const wasSignedIn = () => readFlag(local, SIGNED_IN_KEY);

export const rememberSilentSignIn = () => setFlag(session, SILENT_SIGN_IN_KEY);

// Read once per load: the flag only guards the redirect that this load may start.
export function takeSilentSignInFlag() {
  const tried = readFlag(session, SILENT_SIGN_IN_KEY);
  clearFlag(session, SILENT_SIGN_IN_KEY);
  return tried;
}
