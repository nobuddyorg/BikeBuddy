// What this device keeps. Storage can be blocked (privacy settings, a sandboxed frame), and then even naming it throws.

/** @param {string} key @returns {string} '' for nothing, also where storage is blocked */
export function readStored(key) {
  try {
    return localStorage.getItem(key) ?? '';
  } catch {
    return '';
  }
}

/** @param {string} key @param {string} value @returns {boolean} whether it outlasts this visit */
export function store(key, value) {
  try {
    localStorage.setItem(key, value);
    return true;
  } catch {
    return false;
  }
}
