import { DEFAULT_SORT } from '../lib/tours.js';
import { DEFAULT_TAB } from '../lib/sidebarView.js';
import { loadLineStyle } from './lineStyleStorage.js';

export const state = {
  user: null,
  tours: [],
  // Saved plans, newest first; never among the tours, which count as ridden.
  plans: [],
  plansLoaded: false,
  plansLoadFailed: false,
  // As the API lists them: { id, name, tourIds, coverUrl?, updatedAt }, the newest change first.
  collections: [],
  // From the same answer, kept apart: { id, kind, name, startDate?, dayCount, updatedAt }.
  trips: [],
  collectionsLoadFailed: false,
  // A collection's or a trip's, also while a tour opened from it lies on top; '' without one.
  openCollectionId: '',
  // The selected day of the open trip; '' for none.
  openDayId: '',
  // Whether the open trip shows Today instead of its plan.
  todayOpen: false,
  // View state only: neither stored nor in the URL.
  sidebarTab: DEFAULT_TAB,
  selectedTourId: null,
  // Photo uploads wait for this; the gallery render it ends with would wipe their tiles.
  detailLoading: Promise.resolve(),
  routeLayer: null,
  lineStyle: loadLineStyle(),
  pinLayer: null,
  showPins: false,
  // In the URL while it is open.
  adminPage: false,
  loadingTours: false,
  toursLoadFailed: false,
  sort: DEFAULT_SORT,
  search: '',
  filterInView: false,
  page: 1,
  // The planner owns the map: tours and pins that finish loading meanwhile are not drawn.
  planning: false,
  // What was tapped last and still loads (screens.js): it opens unless the rider goes on.
  awaitedScreen: { name: '' },
  selectMode: false,
  // Checked in the done tab, drawn on the map; the planned tab's are not.
  selectedIds: new Set(),
  selectedPlanIds: new Set(),
};
