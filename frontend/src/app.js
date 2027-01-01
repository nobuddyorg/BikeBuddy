import * as i18n from './ui/i18n.js';
import { state } from './ui/state.js';
import { isMapShown, isMobileLayout, map, whenLayoutChanges } from './ui/map.js';
import { collapseMap, isPhoneMapOpen, setupMapExpand } from './ui/mapExpand.js';
import { setupMapGrip } from './ui/mapGrip.js';
import * as dom from './ui/dom.js';
import { signIn, signOut } from './ui/auth.js';
import { initAuth, relayAuthResponse } from './ui/startSession.js';
import { wakeApi } from './ui/api.js';
import { SHARED_FILE_CACHE } from './ui/offlineStore.js';
import { hasAuthResponse } from './lib/authFlow.js';
import {
  closeDetailPanel,
  moveMapToLayout,
  selectTour,
  openEdit,
  closeEdit,
  retryDetail,
  submitEdit,
  downloadSelectedGpx,
} from './ui/tourPanel.js';
import { deleteSelectedTour } from './ui/tourRemoval.js';
import { uploadImages } from './ui/imageUpload.js';
import {
  closeLightbox,
  showPreviousPhoto,
  showNextPhoto,
  retryLightboxImage,
} from './ui/lightbox.js';
import { renderGallery } from './ui/gallery.js';
import { renderSidebar, renderListControls, loadTours } from './ui/sidebar.js';
import {
  whenAnnounced,
  TOURS_CHANGED,
  PLACE_CHANGED,
  PLANS_CHANGED,
  COLLECTIONS_CHANGED,
  PHOTO_LOCATIONS_CHANGED,
  GALLERY_CHANGED,
} from './ui/events.js';
import {
  keepFit,
  renderAllRoutes,
  renderSelectedToursRoutes,
  whenRouteTapped,
} from './ui/routes.js';
import { explainHiddenPins, renderPins } from './ui/pins.js';
import { renderPlans, setupPlanList } from './ui/planList.js';
import { setupListControls } from './ui/listControls.js';
import { setupSidebarTabs } from './ui/sidebarTabs.js';
import { setupCollections } from './ui/collectionList.js';
import { shareTourButton } from './ui/collectionDom.js';
import { leavePlace, setupPlaces } from './ui/places.js';
import { wirePanelMenu } from './ui/panelMenu.js';
import { loadPlanCard, showPlan } from './ui/planCardEntry.js';
import { escapePlanner, loadPlanner, setupPlannerEntry } from './ui/plannerEntry.js';
import { loadProfile } from './ui/profileEntry.js';
import { lazily, openOnTap } from './ui/screens.js';
import { debounce } from './lib/debounce.js';
import { isSelectAllShortcut } from './lib/shortcuts.js';
import { tickAllShown } from './ui/selectMode.js';
import {
  setupLanguageSwitcher,
  setupSignedOutLanguage,
  setupLineStyleMenu,
  setupThemeSwitcher,
} from './ui/menus.js';
import { initTheme } from './ui/theme.js';
import {
  openModal,
  closeAllModals,
  closeModal,
  closeTopModal,
  trapFocus,
  wireModalClose,
  currentOpenModal,
  wireDropzone,
  wirePageDrop,
} from './ui/modal.js';
import { toast } from './ui/toast.js';
import { readInitialUrl, initHistory, openLayers } from './ui/router.js';

const t = i18n.t;

const DEBOUNCE_MS = 200;
// The tours are painted by then, and the map has its lines.
const PRELOAD_DELAY_MS = 1000;

function subscribeRenderers() {
  whenAnnounced(TOURS_CHANGED, renderSidebar);
  whenAnnounced(PLANS_CHANGED, () => {
    // First, as a search may leave some of the plans out.
    renderListControls();
    renderPlans();
  });
  // The rides of a trip are not in the list, and the search goes through them too.
  whenAnnounced(COLLECTIONS_CHANGED, renderSidebar);
  whenAnnounced(PHOTO_LOCATIONS_CHANGED, renderPins);
  whenAnnounced(GALLERY_CHANGED, () => {
    const tour = state.tours.find((candidate) => candidate.id === state.selectedTourId);
    if (tour) renderGallery(tour);
  });
}

// Before anything renders, so the controls show the URL's state rather than HTML defaults.
function restoreControlsFromUrl() {
  readInitialUrl();
  dom.searchInput.value = state.search;
  // The browser restores checkboxes on reload while state starts fresh.
  dom.inViewCheckbox.checked = state.filterInView;
  dom.pinToggleCheckbox.checked = state.showPins;
  initHistory();
}

function wireMapEvents() {
  // 'moveend' fires in bursts (inertia, pinch then pan) and covers zoom as well as pan.
  const renderInViewList = debounce(() => {
    if (state.filterInView) renderSidebar();
  }, DEBOUNCE_MS);
  map.on('moveend', renderInViewList);
  // Pins are placed for the view alone (#580), so a pan needs them as much as a zoom.
  map.on('moveend', debounce(renderPins, DEBOUNCE_MS));
  whenRouteTapped((tourId) => {
    // The enlarged map hides the panel the tour opens in.
    collapseMap();
    selectTour(tourId);
  });
  whenLayoutChanges(moveMapToLayout);
  // Off-screen until now, it had no size to fit the routes into.
  whenAnnounced(PLACE_CHANGED, () => {
    if (isMobileLayout() && isMapShown()) renderSelectedToursRoutes();
  });
}

function wireAccount() {
  dom.signInButtons.forEach((button) => button.addEventListener('click', signIn));
  dom.signOutButton.addEventListener('click', signOut);
  dom.profileButton.addEventListener('click', () =>
    openOnTap({ name: 'profile', load: loadProfile, open: ({ openProfile }) => openProfile() }),
  );
}

const loadSearch = lazily(async () => {
  const { loadStyles } = await import('./ui/styles.js');
  await loadStyles('search');
  return import('./ui/searchScreen.js');
});
const loadStats = lazily(() => import('./ui/statsModal.js'));
const loadUpload = lazily(() => import('./ui/uploadModal.js'));

function wireStats() {
  dom.statsButton.addEventListener('click', () =>
    openOnTap({ name: 'stats', load: loadStats, open: ({ openStatsModal }) => openStatsModal() }),
  );
}

function wireSearch() {
  for (const button of dom.searchButtons) {
    const open = ({ openSearch }) => openSearch(button);
    button.addEventListener('click', () => openOnTap({ name: 'search', load: loadSearch, open }));
  }
  // Beside the rail it is there already; what was typed or ticked before it has loaded counts.
  dom.searchScreen.addEventListener('focusin', loadSearch);
  dom.searchScreen.addEventListener('input', loadSearch);
  dom.searchScreen.addEventListener('submit', (event) => event.preventDefault());
}

const openUpload = () =>
  openOnTap({ name: 'upload', load: loadUpload, open: (screen) => screen.openUpload() });

async function takeDroppedFiles(files) {
  const takeFiles = ({ openUploadWith }) => openUploadWith(files);
  // Beside the field of the open dialog they count as dropped on it.
  if (currentOpenModal() === dom.uploadModal) takeFiles(await loadUpload());
  else await openOnTap({ name: 'upload', load: loadUpload, open: takeFiles });
}

function wireTourActions() {
  dom.closeDetailButton.addEventListener('click', closeDetailPanel);
  dom.retryDetailButton.addEventListener('click', retryDetail);
  wirePanelMenu({
    trigger: dom.tourMenuButton,
    menu: dom.tourMenuList,
    container: dom.tourMenu,
  });
  dom.deleteTourButton.addEventListener('click', deleteSelectedTour);
  dom.editTourButton.addEventListener('click', openEdit);
  dom.downloadGpxButton.addEventListener('click', downloadSelectedGpx);
  shareTourButton.addEventListener('click', async () => {
    const { shareSelectedTour } = await import('./ui/shareTour.js');
    await shareSelectedTour();
  });
  dom.uploadButton.addEventListener('click', openUpload);
  dom.sidebarUploadButton.addEventListener('click', openUpload);
  dom.mapUploadButton.addEventListener('click', openUpload);
  wirePageDrop({ takesFiles: () => Boolean(state.user), onFiles: takeDroppedFiles });
  dom.editForm.addEventListener('submit', submitEdit);
  dom.showAllButton.addEventListener('click', async () => {
    closeDetailPanel();
    await renderAllRoutes();
  });
  dom.retryToursButton.addEventListener('click', loadTours);
  dom.retryMapButton.addEventListener('click', async () => {
    await loadTours();
    // The phone layout leaves the routes to its open map.
    if (isMobileLayout() && isMapShown()) await renderSelectedToursRoutes();
  });
  dom.pinToggleCheckbox.addEventListener('change', () => {
    const refit = keepFit();
    state.showPins = dom.pinToggleCheckbox.checked;
    refit();
    renderPins();
    explainHiddenPins();
  });
}

function wireModals() {
  for (const button of dom.helpButtons) {
    button.addEventListener('click', () => openModal(dom.helpModal));
  }
  for (const button of dom.reloadButtons) {
    button.addEventListener('click', () => window.location.reload());
  }
  wireModalClose({
    modal: dom.helpModal,
    closeButton: dom.closeHelpButton,
    onClose: () => closeModal(dom.helpModal),
  });
  // No backdrop here: a stray click must not throw typed text away (#778).
  dom.closeEditButton.addEventListener('click', closeEdit);
  wireModalClose({
    modal: dom.lightboxModal,
    closeButton: dom.closeLightboxButton,
    onClose: closeLightbox,
  });
  wireDropzone({ zone: dom.imageDropzone, input: dom.imageFileInput, onFiles: uploadImages });
  dom.addPhotosButton.addEventListener('click', () => dom.imageFileInput.click());
  dom.lightboxPreviousButton.addEventListener('click', showPreviousPhoto);
  dom.lightboxNextButton.addEventListener('click', showNextPhoto);
  dom.lightboxRetryButton.addEventListener('click', retryLightboxImage);
}

function wireNewMenu() {
  const close = () => closeModal(dom.newMenu);
  dom.newButton.addEventListener('click', () => {
    // What it opens needs the page "You" gone.
    closeAllModals();
    dom.newButton.focus();
    openModal(dom.newMenu);
  });
  wireModalClose({ modal: dom.newMenu, closeButton: dom.closeNewMenuButton, onClose: close });
  // Before the item's own listener, which opens a screen only where no dialog is open.
  dom.newMenu.addEventListener(
    'click',
    ({ target }) => target.closest('.new-menu-item') && close(),
    { capture: true },
  );
}

// Such a field has an Escape of its own: a search empties, a date closes its calendar.
const FIELDS = 'input:not([type="checkbox"], [type="radio"], [type="range"]), select, textarea';

/** What stands over or in place of the lists goes as its close button takes it, but a place stays. */
function escapePanel({ target }) {
  const close = openLayers().at(-1);
  if (close && close !== leavePlace && !target.matches(FIELDS)) close();
}

function handleEscape(event, openModalElement) {
  if (openModalElement) return closeTopModal();
  if (isPhoneMapOpen()) return collapseMap();
  return state.planning ? escapePlanner() : escapePanel(event);
}

function tickAllByKey(event) {
  if (!isSelectAllShortcut(event) || event.target.matches(FIELDS)) return;
  if (tickAllShown()) event.preventDefault();
}

function handleModalKey(event) {
  const openModalElement = currentOpenModal();
  if (event.defaultPrevented) return;
  if (event.key === 'Escape') return handleEscape(event, openModalElement);
  if (!openModalElement) return tickAllByKey(event);
  if (openModalElement === dom.lightboxModal && event.key === 'ArrowLeft')
    return showPreviousPhoto();
  if (openModalElement === dom.lightboxModal && event.key === 'ArrowRight') return showNextPhoto();
  return trapFocus(event, openModalElement);
}

subscribeRenderers();
restoreControlsFromUrl();
// Ahead of what fits the map anew when the phone is turned.
setupMapGrip();
wireMapEvents();
wireAccount();
wireSearch();
wireStats();
wireTourActions();
setupMapExpand();
setupPlaces();
wireNewMenu();
wireModals();
document.addEventListener('keydown', handleModalKey);

// Floating promises in event handlers end up here; the user hears about them too.
function reportUnexpectedError(error) {
  console.error(error);
  toast(t('toast.unexpectedError'), { type: 'error' });
}
window.addEventListener('unhandledrejection', (event) => reportUnexpectedError(event.reason));

// Ahead of their first use, so that a tap opens them at once.
async function preloadScreens() {
  const screens = [loadPlanner, loadPlanCard, loadUpload, loadProfile, loadStats, loadSearch];
  const loads = screens.map((load) => load());
  for (const { reason } of await Promise.allSettled(loads)) {
    // A tap tries again, and says so if that fails too.
    if (reason) console.warn(reason);
  }
}

/** A file that another app shared (sw.js) is only for the page that opens with it. */
async function receiveSharedFile() {
  const screen = await import('./ui/sharedFile.js');
  await screen.receiveSharedFile();
}
const forgetSharedFile = () =>
  window.caches?.delete(SHARED_FILE_CACHE).catch((error) => console.warn(error));

async function start() {
  // Now, as the address follows what is on the screen.
  const isForSharedFile = location.hash === '#shared-file';
  wakeApi();
  initTheme();
  try {
    await i18n.init();
  } finally {
    // i18n.init() reveals the page itself; a failure there must not leave the skeleton up.
    document.body.classList.remove('i18n-loading');
  }
  setupLanguageSwitcher();
  setupThemeSwitcher();
  setupSignedOutLanguage();
  setupLineStyleMenu();
  setupPlannerEntry({ showPlan });
  setupPlanList();
  setupListControls();
  setupSidebarTabs();
  setupCollections({ openPlan: showPlan });
  // From the address, together with the lists it goes through.
  if (state.search) loadSearch();
  await initAuth();
  if (isForSharedFile) await receiveSharedFile();
  else forgetSharedFile();
  if (state.user) setTimeout(preloadScreens, PRELOAD_DELAY_MS);
}

function registerServiceWorker() {
  if (!('serviceWorker' in navigator)) return;
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('sw.js').catch((error) => console.warn(error));
  });
}

// MSAL's redirect URI is this page: a load carrying the sign-in answer only relays it.
if (hasAuthResponse(location)) {
  relayAuthResponse().catch(reportUnexpectedError);
} else {
  start().catch(reportUnexpectedError);
  registerServiceWorker();
}
