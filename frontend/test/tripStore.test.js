import { beforeEach, describe, expect, it, vi } from 'vitest';
import { setDefaults, setStartDate } from '../src/lib/tripChanges.js';
import { smallTrip } from './smallTrip.js';

const { api, toast, pending } = vi.hoisted(() => ({
  api: { request: undefined },
  toast: vi.fn(),
  pending: new Set(),
}));
vi.mock('../src/ui/api.js', () => ({ apiRequest: (...request) => api.request(...request) }));
vi.mock('../src/ui/i18n.js', () => ({
  t: (key, params = {}) => [key, ...Object.values(params)].join(' '),
  tApi: (key) => key,
}));
vi.mock('../src/ui/confirm.js', () => ({ confirmDialog: vi.fn() }));
vi.mock('../src/ui/toast.js', () => ({ toast }));
vi.mock('../src/ui/undoableAction.js', () => ({ pendingKeys: () => pending }));

const TRIP_ID = 'aaaaaaaa-0000-4000-8000-000000000001';
const SAVE_DELAY_MS = 800;
const [RIDE_OUT, , , RIDE_HOME] = smallTrip().days.map(({ id }) => id);

const answerOf = (body, status = 200) => ({
  response: new Response(JSON.stringify(body), { status }),
});

/** Stores one trip as the API does; a route is named after its day and the version it came with. */
function createServer() {
  let stored = {
    ...smallTrip(),
    id: TRIP_ID,
    revision: 1,
    createdAt: '2027-01-01T00:00:00.000Z',
    updatedAt: 'version 1',
  };
  const dayRoutes = () => [
    { dayId: RIDE_OUT, routeId: `out-${stored.defaults.motorwayKm}` },
    { dayId: RIDE_HOME, routeId: 'line' },
  ];
  const saves = [];
  const store = (collection) => {
    const { id, createdAt } = stored;
    const revision = stored.revision + 1;
    stored = { ...collection, id, createdAt, revision, updatedAt: `version ${revision}` };
  };
  return {
    saves,
    stored: () => stored,
    changeElsewhere: (changes) => store({ ...stored, ...changes }),
    async request(_path, { method = 'GET', body } = {}) {
      if (method === 'GET') {
        const routes = [{ routeId: 'line', distanceKm: 90, durationSeconds: 5400 }];
        return answerOf({ collection: stored, dayRoutes: dayRoutes(), routes });
      }
      const save = JSON.parse(body);
      saves.push(save);
      if (save.revision !== stored.revision) {
        return answerOf({ error: 'errors.collectionChanged' }, 409);
      }
      store(save.collection);
      const { id, revision, updatedAt } = stored;
      return answerOf({ id, revision, updatedAt, dayRoutes: dayRoutes() });
    },
  };
}

/** The page anew: modules without what they held, the storage of the tab as it was. */
async function openPage() {
  vi.resetModules();
  const [store, { state }, events] = await Promise.all([
    import('../src/ui/tripStore.js'),
    import('../src/ui/state.js'),
    import('../src/ui/events.js'),
  ]);
  state.user = { id: 'rider' };
  state.openCollectionId = TRIP_ID;
  const heard = vi.fn();
  events.whenAnnounced(events.TRIP_CHANGED, heard);
  return { store, state, heard };
}

async function openTrip() {
  const server = createServer();
  api.request = server.request;
  const page = await openPage();
  await page.store.holdTrip(TRIP_ID);
  return { ...page, server };
}

const passTime = () => vi.advanceTimersByTimeAsync(SAVE_DELAY_MS);

function stubStorage() {
  const items = new Map();
  vi.stubGlobal('sessionStorage', {
    getItem: (key) => items.get(key) ?? null,
    setItem: (key, value) => items.set(key, value),
    removeItem: (key) => items.delete(key),
  });
}

beforeEach(() => {
  vi.useFakeTimers();
  toast.mockClear();
  pending.clear();
  stubStorage();
  vi.stubGlobal('document', Object.assign(new EventTarget(), { visibilityState: 'visible' }));
});

const rename = (name) => ({ kind: 'rename', name });
const RENAMED = { label: 'Renamed' };

describe('the open trip', () => {
  it('is there once it was read, with its place in the list of trips and in no other', async () => {
    const { store, state, heard } = await openTrip();

    expect(store.trip()).toMatchObject({ id: TRIP_ID, name: 'To the Vosges' });
    expect(state.trips).toEqual([
      {
        id: TRIP_ID,
        kind: 'trip',
        name: 'To the Vosges',
        startDate: '2027-06-04',
        dayCount: 4,
        ridesByDay: [[], []],
        places: ['Trier', 'Metz', 'Rest', 'Hotel Sonne', 'Beispielweg 1, Colmar'],
        tourCount: 0,
        tourIds: [],
        updatedAt: 'version 1',
      },
    ]);
    expect(state.collections).toEqual([]);
    expect(heard).toHaveBeenCalled();
  });

  it('is none while a collection is open', async () => {
    const { store, state } = await openTrip();
    const { holdCollection } = await import('../src/ui/collectionSaving.js');
    const collection = {
      id: 'another',
      kind: 'collection',
      name: 'Summer',
      tourIds: [],
      planIds: [],
      highlights: [],
      dismissedImages: [],
      revision: 1,
    };
    const highlights = { chosen: [], suggested: [] };
    api.request = async () => answerOf({ collection, tours: [], plans: [], highlights });
    await holdCollection(collection.id);
    state.openCollectionId = collection.id;

    expect(store.trip()).toBeUndefined();
    expect(store.routes()).toEqual(new Map());
    expect(store.undoLabel()).toBe('');
    expect(store.change(rename('Alps'), RENAMED)).toEqual({ refused: 'gone' });
  });

  it('is dropped once the API no longer knows it', async () => {
    const { store, state, heard } = await openTrip();
    api.request = async () => answerOf({ error: 'errors.collectionNotFound' }, 404);
    store.change(rename('Alps'), RENAMED);
    heard.mockClear();

    await passTime();

    expect(store.trip()).toBeUndefined();
    expect(state.trips).toEqual([]);
    expect(heard).toHaveBeenCalled();
    expect(toast).toHaveBeenCalledWith('toast.problemWith Alps errors.collectionNotFound', {
      type: 'error',
    });
  });
});

describe('a change', () => {
  it('shows at once and is saved by itself', async () => {
    const { store, state, server, heard } = await openTrip();
    heard.mockClear();

    expect(store.change(rename('Alps'), RENAMED)).toEqual({ refused: '' });

    expect(store.trip().name).toBe('Alps');
    expect(state.trips[0].name).toBe('Alps');
    expect(heard).toHaveBeenCalledTimes(1);
    expect(store.saving().state).toBe('open');
    expect(server.saves).toHaveLength(0);

    await passTime();

    expect(server.stored().name).toBe('Alps');
    expect(server.saves[0].collection).not.toHaveProperty('id');
    expect(store.saving()).toMatchObject({ state: 'saved', mergeKey: '' });
    expect(state.trips[0].updatedAt).toBe('version 2');
  });

  it('is refused with the reason, and leaves nothing to take back', async () => {
    const { store } = await openTrip();

    expect(store.change({ refused: 'noName' }, RENAMED)).toEqual({ refused: 'noName' });
    expect(store.change(rename(' '), RENAMED)).toEqual({ refused: 'noName' });
    expect(store.change(rename('To the Vosges'), RENAMED)).toEqual({ refused: 'nothingToDo' });

    expect(store.undoLabel()).toBe('');
    expect(store.saving().state).toBe('saved');
  });

  it('is kept for this tab until it is saved, and saved by the page after it', async () => {
    const { store, server } = await openTrip();
    api.request = async () => ({ networkError: new Error('offline') });
    store.change(rename('Alps'), RENAMED);
    await passTime();

    api.request = server.request;
    const later = await openPage();
    await later.store.holdTrip(TRIP_ID);
    await vi.advanceTimersByTimeAsync(0);

    expect(later.store.trip().name).toBe('Alps');
    expect(server.stored().name).toBe('Alps');
    expect(JSON.parse(sessionStorage.getItem('bb-changed-collections'))).toBeNull();
  });

  it('is joined with what another device changed, and says so', async () => {
    const { store, server } = await openTrip();
    server.changeElsewhere({ description: 'With a tent' });
    store.change(rename('Alps'), RENAMED);
    await passTime();

    expect(server.stored()).toMatchObject({ name: 'Alps', description: 'With a tent' });
    expect(store.saving().mergeKey).toBe('collection.alsoChanged');
  });

  it('does not bring a trip back into the list that is being deleted', async () => {
    const { store, state } = await openTrip();
    pending.add(`collection:${TRIP_ID}`);
    state.trips = [];

    store.change(rename('Alps'), RENAMED);

    expect(state.trips).toEqual([]);
  });
});

describe('Undo', () => {
  it('names the last change and takes it back, one after the other', async () => {
    const { store, server } = await openTrip();
    store.change(rename('Alps'), RENAMED);
    store.change(setStartDate(store.trip(), { date: '2027-07-01' }), { label: 'Another date' });
    await passTime();

    expect(store.undoLabel()).toBe('Another date');
    expect(store.undo()).toEqual({ refused: '', label: 'Another date' });
    expect(store.trip()).toMatchObject({ name: 'Alps', startDate: '2027-06-04' });
    expect(store.undo()).toEqual({ refused: '', label: 'Renamed' });
    expect(store.trip().name).toBe('To the Vosges');
    expect(store.undo()).toEqual({ refused: 'nothingToDo', label: '' });

    await passTime();
    expect(server.stored()).toMatchObject({ name: 'To the Vosges', startDate: '2027-06-04' });
  });

  it('takes quick taps on one control back together', async () => {
    const { store } = await openTrip();
    for (const motorwayKm of [10, 20, 30]) {
      const operation = setDefaults(store.trip(), { defaults: { motorwayKm } });
      store.change(operation, { label: 'Motorway', group: 'motorway' });
    }

    store.undo();

    expect(store.trip().defaults.motorwayKm).toBe(0);
    expect(store.undoLabel()).toBe('');
  });

  it('ends where another device has changed the trip', async () => {
    const { store, server } = await openTrip();
    server.changeElsewhere({ description: 'With a tent' });
    store.change(rename('Alps'), RENAMED);
    await passTime();

    expect(store.undoLabel()).toBe('');
    expect(store.undo()).toEqual({ refused: 'changedElsewhere', label: '' });
    expect(store.trip().name).toBe('Alps');
  });

  it('is still there when the trip is opened again, unless it was changed elsewhere', async () => {
    const { store, server } = await openTrip();
    store.change(rename('Alps'), RENAMED);
    await passTime();

    await store.holdTrip(TRIP_ID);
    expect(store.undoLabel()).toBe('Renamed');

    server.changeElsewhere({ name: 'Dolomites' });
    await store.holdTrip(TRIP_ID);
    expect(store.trip().name).toBe('Dolomites');
    expect(store.undoLabel()).toBe('');
  });
});

describe('the routes', () => {
  const HOME = { routeId: 'line', distanceKm: 90, durationSeconds: 5400 };
  const OUT = { routeId: 'out-0', distanceKm: 210, durationSeconds: 14400, points: [[1, 2]] };

  it('are those of the days, one that is missing by its id', async () => {
    const { store } = await openTrip();

    expect(store.routes().get(RIDE_OUT)).toEqual({ routeId: 'out-0', route: undefined });
    expect(store.routes().get(RIDE_HOME)).toEqual({ routeId: 'line', route: HOME });
  });

  it('take in one that was asked for, and forget none when the trip is read again', async () => {
    const { store, heard } = await openTrip();
    heard.mockClear();

    store.learnRoute(TRIP_ID, OUT);
    await store.holdTrip(TRIP_ID);

    expect(heard).toHaveBeenCalled();
    expect(store.routes().get(RIDE_OUT).route).toEqual(OUT);
  });

  it('are asked for anew after a change that needs others, once it is saved', async () => {
    const { store } = await openTrip();
    store.learnRoute(TRIP_ID, OUT);

    store.change(setDefaults(store.trip(), { defaults: { motorwayKm: 30 } }), { label: 'Far' });
    expect(store.routes().get(RIDE_OUT)).toEqual({ routeId: '', route: undefined });
    await passTime();
    expect(store.routes().get(RIDE_OUT)).toEqual({ routeId: 'out-30', route: undefined });

    store.undo();
    expect(store.routes().get(RIDE_OUT).route).toEqual(OUT);
  });

  it('of a trip that is not open change nothing on screen', async () => {
    const { store, heard } = await openTrip();
    heard.mockClear();

    store.learnRoute('another', OUT);

    expect(heard).not.toHaveBeenCalled();
  });
});
