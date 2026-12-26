import * as i18n from './ui/i18n.js';
import { state } from './ui/state.js';
import { map, whenLayoutChanges } from './ui/map.js';
import { collapseMap, isPhoneMapOpen, setupMapExpand } from './ui/mapExpand.js';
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
  PLANS_CHANGED,
  PHOTO_LOCATIONS_CHANGED,
  GALLERY_CHANGED,
} from './ui/events.js';
import { renderAllRoutes, renderSelectedToursRoutes, whenRouteTapped } from './ui/routes.js';
import { explainHiddenPins, renderPins } from './ui/pins.js';
import { renderPlans, setupPlanList } from './ui/planList.js';
import { setupListControls } from './ui/listControls.js';
import { setupSidebarTabs } from './ui/sidebarTabs.js';
import { setupCollections } from './ui/collectionList.js';
import { shareTourButton } from './ui/collectionDom.js';
import { escapePlanner, loadPlanner, setupPlannerEntry } from './ui/plannerEntry.js';
import { loadProfile } from './ui/profileEntry.js';
import { lazily, openOnTap } from './ui/screens.js';
import { debounce } from './lib/debounce.js';
import {
  populateSortSelect,
  setupLanguageSwitcher,
  setupSignedOutLanguage,
  setupSortMenu,
  setupLineStyleMenu,
} from './ui/menus.js';
import {
  openModal,
  closeModal,
  closeTopModal,
  trapFocus,
  wireModalClose,
  currentOpenModal,
  wireDropzone,
} from './ui/modal.js';
import { toast } from './ui/toast.js';
import { readInitialUrl, initHistory } from './ui/router.js';

const t = i18n.t;

const DEBOUNCE_MS = 200;
// The tours are painted by then, and the map has its lines.
const PRELOAD_DELAY_MS = 1000;

function subscribeRenderers() {
  whenAnnounced(TOURS_CHANGED, renderSidebar);
  whenAnnounced(PLANS_CHANGED, () => {
    renderPlans();
    renderListControls();
  });
  whenAnnounced(PHOTO_LOCATIONS_CHANGED, renderPins);
  whenAnnounced(GALLERY_CHANGED, () => {
    const tour = state.tours.find((candidate) => candidate.id === state.selectedTourId);
    if (tour) renderGallery(tour);
  });
}

// Before anything renders, so the controls show the URL's state rather than HTML defaults.
function restoreControlsFromUrl() {
  readInitialUrl();
  populateSortSelect();
  dom.tourSearchInput.value = state.search;
  dom.setVisible(dom.tourSearchClearButton, state.search.length > 0);
  dom.tourSortSelect.value = state.sort;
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
}

function wireAccount() {
  dom.signInButton.addEventListener('click', signIn);
  dom.sidebarSignInButton.addEventListener('click', signIn);
  dom.signOutButton.addEventListener('click', signOut);
  dom.profileButton.addEventListener('click', () =>
    openOnTap({ name: 'profile', load: loadProfile, open: ({ openProfile }) => openProfile() }),
  );
}

const loadStats = lazily(() => import('./ui/statsModal.js'));
const loadUpload = lazily(() => import('./ui/uploadModal.js'));

function wireStats() {
  dom.statsButton.addEventListener('click', () =>
    openOnTap({ name: 'stats', load: loadStats, open: ({ openStatsModal }) => openStatsModal() }),
  );
}

const openUpload = () =>
  openOnTap({ name: 'upload', load: loadUpload, open: (screen) => screen.openUpload() });

function wireTourActions() {
  dom.closeDetailButton.addEventListener('click', closeDetailPanel);
  dom.deleteTourButton.addEventListener('click', deleteSelectedTour);
  dom.editTourButton.addEventListener('click', openEdit);
  dom.downloadGpxButton.addEventListener('click', downloadSelectedGpx);
  shareTourButton.addEventListener('click', async () => {
    const { shareSelectedTour } = await import('./ui/shareTour.js');
    await shareSelectedTour();
  });
  dom.uploadButton.addEventListener('click', openUpload);
  dom.sidebarUploadButton.addEventListener('click', openUpload);
  dom.editForm.addEventListener('submit', submitEdit);
  dom.showAllButton.addEventListener('click', async () => {
    closeDetailPanel();
    await renderAllRoutes();
  });
  dom.retryToursButton.addEventListener('click', loadTours);
  dom.retryMapButton.addEventListener('click', async () => {
    await loadTours();
    // The phone layout leaves the routes to its open map.
    if (isPhoneMapOpen()) await renderSelectedToursRoutes();
  });
  dom.pinToggleCheckbox.addEventListener('change', () => {
    state.showPins = dom.pinToggleCheckbox.checked;
    renderPins();
    explainHiddenPins();
  });
}

function wireModals() {
  dom.helpButton.addEventListener('click', () => openModal(dom.helpModal));
  dom.brandReloadButton.addEventListener('click', () => window.location.reload());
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
  dom.lightboxPreviousButton.addEventListener('click', showPreviousPhoto);
  dom.lightboxNextButton.addEventListener('click', showNextPhoto);
  dom.lightboxRetryButton.addEventListener('click', retryLightboxImage);
}

function handleEscape(openModalElement) {
  if (!openModalElement && isPhoneMapOpen()) return collapseMap();
  if (!openModalElement) return escapePlanner();
  return closeTopModal();
}

function handleModalKey(event) {
  const openModalElement = currentOpenModal();
  if (event.defaultPrevented) return;
  if (event.key === 'Escape') return handleEscape(openModalElement);
  if (!openModalElement) return;
  if (openModalElement === dom.lightboxModal && event.key === 'ArrowLeft')
    return showPreviousPhoto();
  if (openModalElement === dom.lightboxModal && event.key === 'ArrowRight') return showNextPhoto();
  return trapFocus(event, openModalElement);
}

subscribeRenderers();
restoreControlsFromUrl();
wireMapEvents();
wireAccount();
wireStats();
wireTourActions();
setupMapExpand();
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
  const loads = [loadPlanner, loadUpload, loadProfile, loadStats].map((load) => load());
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
  try {
    await i18n.init();
  } finally {
    // i18n.init() reveals the page itself; a failure there must not leave the skeleton up.
    document.body.classList.remove('i18n-loading');
  }
  setupLanguageSwitcher();
  setupSignedOutLanguage();
  setupSortMenu();
  setupLineStyleMenu();
  setupPlannerEntry();
  setupPlanList();
  setupListControls();
  setupSidebarTabs();
  setupCollections();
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
