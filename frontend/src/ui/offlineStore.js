// What this device keeps for a rider on the road, in IndexedDB, until they sign out: here only, sent
// nowhere, and never a token. Everything may be missing at any time, as a browser clears it when space is
// short, and every call may reject, as storage can be blocked or full.

const DATABASE = 'bikebuddy-road';
// Raise it for another store or another shape of a record. What is there then goes, and that may be photos
// and changes that are nowhere else: turn those into the new shape in `upgradeneeded`.
const VERSION = 1;
const STORES = ['trips', 'changes', 'photos'];
/** Holds one record, `{ id: OWNER, riderId }`: whose device this is. */
const DEVICE = 'device';
const OWNER = 'rider';

/** Where the worker (sw.js) puts a file that another app shared. */
export const SHARED_FILE_CACHE = 'bikebuddy-shared-file';
/** The rider's breakdown and insurance numbers, and the navigation app they chose. */
/** The last searches (lastSearches.js), and rides that are not the planned route they fit. */
export const LAST_SEARCHES_KEY = 'bb-last-searches';
export const NOT_THE_PLAN_KEY = 'bb-not-the-plan';
export const NOT_A_TRIP_KEY = 'bb-not-a-trip';
export const YEAR_AGO_HIDDEN_KEY = 'bb-year-ago-hidden';
const LOCAL_KEYS = [
  ...['bb-emergency-numbers', 'bb-navigation-app'],
  ...[LAST_SEARCHES_KEY, NOT_THE_PLAN_KEY, NOT_A_TRIP_KEY, YEAR_AGO_HIDDEN_KEY],
];
/** The dates that went into a calendar (calendarKept.js), under a key for each trip. */
export const CALENDAR_KEY_PREFIX = 'bikebuddy-calendar-';
// Another tab may be reading; a sign-out does not wait for it for ever.
const FORGET_LIMIT_MS = 5000;

/** @typedef {{ id: string, riderId: string } & Record<string, any>} KeptRecord `riderId` says whose it is; nobody else is shown it */

/** @template T @param {IDBRequest<T>} request @returns {Promise<T>} */
const settled = (request) =>
  new Promise((resolve, reject) => {
    request.addEventListener('success', () => resolve(request.result));
    request.addEventListener('error', () => reject(request.error));
  });

function open() {
  const request = indexedDB.open(DATABASE, VERSION);
  request.addEventListener('upgradeneeded', () => {
    const database = request.result;
    [...database.objectStoreNames].forEach((name) => database.deleteObjectStore(name));
    [...STORES, DEVICE].forEach((name) => database.createObjectStore(name, { keyPath: 'id' }));
  });
  return settled(request);
}

/**
 * Resolves with what `work` answers, once it is on the disk and not only asked for.
 *
 * @param {string[]} names @param {IDBTransactionMode} mode
 * @param {(stores: IDBObjectStore[]) => Promise<any>} work which rejects to take all of it back
 */
async function inStores(names, mode, work) {
  const database = await open();
  try {
    const transaction = database.transaction(names, mode);
    const isDone = new Promise((resolve, reject) => {
      transaction.addEventListener('complete', resolve);
      transaction.addEventListener('abort', () => reject(transaction.error));
    });
    const working = work(names.map((name) => transaction.objectStore(name)));
    const [answer] = await Promise.all([working, isDone]);
    return answer;
  } finally {
    // Another tab, or a sign-out, may want to delete it.
    database.close();
  }
}

const inStore = (name, mode, ask) => inStores([name], mode, ([store]) => settled(ask(store)));

/**
 * Only for the rider whose device this is: another tab may have signed them out meanwhile, or somebody
 * else in, and nothing of theirs is to come back then.
 *
 * @param {string} name @param {KeptRecord} record
 */
const putOwn = (name, record) =>
  inStores([name, DEVICE], 'readwrite', async ([store, device]) => {
    const owner = await settled(device.get(OWNER));
    if (owner?.riderId !== record.riderId) {
      store.transaction.abort();
      throw new Error('This device keeps nothing for this rider any more');
    }
    return settled(store.put(record));
  });

const storeOf = (name) => ({
  /** @param {string} riderId @returns {Promise<KeptRecord[]>} */
  async of(riderId) {
    const records = await inStore(name, 'readonly', (store) => store.getAll());
    return records.filter((record) => record.riderId === riderId);
  },

  /** In the place of one with the same id. Rejects unless `claim` was called for its rider. @param {KeptRecord} record */
  put: (record) => putOwn(name, record),

  /** @param {string} id */
  remove: (id) => inStore(name, 'readwrite', (store) => store.delete(id)),
});

export const offlineStore = {
  /** A trip as it was last read, with its routes and forecast. */
  trips: storeOf('trips'),
  /** What was changed in a trip and is not saved yet. */
  changes: storeOf('changes'),
  /** Photos that wait for the ride of their day. */
  photos: storeOf('photos'),

  /** Whose things are here, before anybody is signed in; '' for nobody's. */
  async riderId() {
    const owner = await inStore(DEVICE, 'readonly', (store) => store.get(OWNER));
    return owner?.riderId ?? '';
  },

  /** Whether there is any trip, without reading it. */
  hasTrips: async () => (await inStore('trips', 'readonly', (store) => store.count())) > 0,

  /** From now on it keeps the things of this rider, who has signed in. @param {string} riderId */
  claim: (riderId) => inStore(DEVICE, 'readwrite', (store) => store.put({ id: OWNER, riderId })),

  /** All of it, for good; nothing is kept again before the next `claim`. */
  clear: () => settled(indexedDB.deleteDatabase(DATABASE)),
};

function forgetCalendars() {
  const keys = Object.keys(localStorage).filter((key) => key.startsWith(CALENDAR_KEY_PREFIX));
  for (const key of keys) localStorage.removeItem(key);
}

/**
 * Nothing that the road has left on this device stays: at a sign-out, with the account, and when
 * another rider signs in.
 */
export async function forgetDevice() {
  const steps = [
    async () => offlineStore.clear(),
    async () => caches.delete(SHARED_FILE_CACHE),
    ...LOCAL_KEYS.map((key) => async () => localStorage.removeItem(key)),
    async () => forgetCalendars(),
  ];
  const isLate = new Promise((_resolve, reject) => {
    setTimeout(() => reject(new Error('Forgetting took too long')), FORGET_LIMIT_MS);
  });
  const outcomes = await Promise.allSettled(steps.map((step) => Promise.race([step(), isLate])));
  // Where storage is blocked, nothing was kept in it.
  for (const { reason } of outcomes) if (reason) console.warn(reason);
}
