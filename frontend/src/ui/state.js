import { DEFAULT_SORT } from '../lib/tours.js';
import { DEFAULT_TAB } from '../lib/sidebarView.js';
import { DEFAULT_PLACE } from '../lib/url.js';
import { loadLineStyle } from './lineStyleStorage.js';

export const state = {
  user: null,
  tours: [],
  // Saved plans, newest first; never among the tours, which count as ridden.
  plans: [],
  plansLoaded: false,
  plansLoadFailed: false,
  // As the API lists them: { id, name, tourIds, planIds, coverUrl?, archived?, updatedAt }, the newest change first.
  collections: [],
  // From the same answer, kept apart: { id, kind, name, startDate?, dayCount, ridesByDay, distanceKm?, places, coverUrl?, archived?, updatedAt }.
  trips: [],
  collectionsLoaded: false,
  collectionsLoadFailed: false,
  // A collection's or a trip's, also while a tour opened from it lies on top; '' without one.
  openCollectionId: '',
  // The selected day of the open trip; '' for none.
  openDayId: '',
  // What the open trip shows: '' for its plan, 'today' or 'look-back' (tripView.js); in the URL.
  tripView: '',
  // 'tours', 'collections' or, on a phone, 'map' (places.js); in the URL.
  place: DEFAULT_PLACE,
  // View state only: neither stored nor in the URL.
  sidebarTab: DEFAULT_TAB,
  // Of the cards on the page of collections: 'all', 'trip' or 'collection' (lib/cardShelves.js); likewise.
  cardFilter: 'all',
  selectedTourId: null,
  // The saved plan whose card is open beside the lists, with its line once that is there (planCard.js).
  openPlan: { id: '', points: [] },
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
  // Rides and plans that the search leaves out of the two lists (searchScreen.js).
  leftOut: new Set(),
  filterInView: false,
  // The planner owns the map: tours and pins that finish loading meanwhile are not drawn.
  planning: false,
  // What was tapped last and still loads (screens.js): it opens unless the rider goes on.
  awaitedScreen: { name: '' },
  selectMode: false,
  // Checked in the done tab and in the planned one, and drawn on the map; the plans in this order.
  selectedIds: new Set(),
  selectedPlanIds: new Set(),
};
