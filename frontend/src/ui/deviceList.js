// Short lists that belong to this device. A sign-out forgets them (LOCAL_KEYS in offlineStore.js).

/** @param {string} key @returns {string[]} none where storage is blocked */
export function readList(key) {
  try {
    return JSON.parse(localStorage.getItem(key)) ?? [];
  } catch (error) {
    console.warn(error);
    return [];
  }
}

/** @param {string} key @param {string[]} list */
export function writeList(key, list) {
  try {
    localStorage.setItem(key, JSON.stringify(list));
  } catch (error) {
    console.warn(error); // then it lasts as long as nobody asks for it again
  }
}
