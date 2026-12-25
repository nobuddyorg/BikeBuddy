// What this browser remembers about the sign-in, beside MSAL's own cache.

// Dev mode has no session to clear, so an explicit sign-out is remembered here.
const DEV_SIGNED_OUT_KEY = 'bb-dev-signed-out';
// Set while a session exists, so a load after it lapsed (24-hour refresh token, browser restart)
// renews it silently instead of showing a stranger's signed-out page.
const SIGNED_IN_KEY = 'bb-signed-in';
// The tab's one silent (prompt=none) sign-in redirect, so a failed one never loops.
const SILENT_SIGN_IN_KEY = 'bb-silent-sign-in';

// Storage can be blocked: the flags then stay unset, which only costs the silent renewal, and a dev
// session starts signed in.
function setFlag(storage, key) {
  try {
    storage.setItem(key, '1');
  } catch (error) {
    console.warn(error);
  }
}

function clearFlag(storage, key) {
  try {
    storage.removeItem(key);
  } catch (error) {
    console.warn(error);
  }
}

function readFlag(storage, key) {
  try {
    return Boolean(storage.getItem(key));
  } catch {
    return false;
  }
}

export const isDevSignedOut = () => readFlag(localStorage, DEV_SIGNED_OUT_KEY);
export const rememberDevSignOut = () => setFlag(localStorage, DEV_SIGNED_OUT_KEY);
export const forgetDevSignOut = () => clearFlag(localStorage, DEV_SIGNED_OUT_KEY);

export const wasSignedIn = () => readFlag(localStorage, SIGNED_IN_KEY);
export const rememberSignedIn = () => setFlag(localStorage, SIGNED_IN_KEY);
export const forgetSignedIn = () => clearFlag(localStorage, SIGNED_IN_KEY);

export const rememberSilentSignIn = () => setFlag(sessionStorage, SILENT_SIGN_IN_KEY);

// Read once per load: the flag only guards the redirect that this load may start.
export function takeSilentSignInFlag() {
  const tried = readFlag(sessionStorage, SILENT_SIGN_IN_KEY);
  clearFlag(sessionStorage, SILENT_SIGN_IN_KEY);
  return tried;
}
