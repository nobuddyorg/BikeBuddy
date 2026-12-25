import * as i18n from './ui/i18n.js';
import { state } from './ui/state.js';
import {
  map,
  isMobileLayout,
  refreshMapSize,
  moveMapIntoDetailPanel,
  restoreMapToAppLayout,
  whenLayoutChanges,
} from './ui/map.js';
import * as dom from './ui/dom.js';
import { signIn, signOut, initAuth, relayAuthResponse } from './ui/auth.js';
import { wakeApi } from './ui/api.js';
import { hasAuthResponse } from './lib/authFlow.js';
import {
  openProfile,
  saveProfileName,
  updateSaveNameState,
  downloadMyData,
  deleteMyAccount,
  closeProfile,
  openDeleteAccountModal,
  closeDeleteAccountModal,
  updateDeleteAccountConfirmState,
} from './ui/profile.js';
import { openStatsModal, closeStatsModal } from './ui/statsModal.js';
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
import { openUpload, closeUpload, submitUpload, selectFiles } from './ui/uploadModal.js';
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
import { escapePlanner, setupPlanner } from './ui/planner.js';
import { debounce } from './lib/debounce.js';
import { mapExpandControl, mapExpandTransition } from './lib/layout.js';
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
  trapFocus,
  wireModalClose,
  currentOpenModal,
  openModalCount,
  wireDropzone,
} from './ui/modal.js';
import { cancelConfirm } from './ui/confirm.js';
import { toast } from './ui/toast.js';
import { readInitialUrl, initHistory, openLayers, pushLayer, releaseLayer } from './ui/router.js';

const t = i18n.t;

const DEBOUNCE_MS = 200;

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
    if (isMapExpanded()) dom.mapExpandButton.click();
    selectTour(tourId);
  });
  whenLayoutChanges(moveMapToLayout);
}

function wireAccount() {
  dom.signInButton.addEventListener('click', signIn);
  dom.sidebarSignInButton.addEventListener('click', signIn);
  dom.signOutButton.addEventListener('click', signOut);
  dom.profileButton.addEventListener('click', openProfile);
  dom.profileNameForm.addEventListener('submit', saveProfileName);
  dom.profileNameInput.addEventListener('input', updateSaveNameState);
  dom.exportDataButton.addEventListener('click', downloadMyData);
  dom.deleteAccountButton.addEventListener('click', openDeleteAccountModal);
  dom.deleteAccountInput.addEventListener('input', updateDeleteAccountConfirmState);
  dom.deleteAccountConfirmButton.addEventListener('click', deleteMyAccount);
}

function wireStats() {
  dom.statsButton.addEventListener('click', openStatsModal);
  dom.statsLongestButton.addEventListener('click', () => {
    const tourId = dom.statsLongestButton.dataset.tourId;
    if (!tourId) return;
    closeStatsModal();
    selectTour(tourId);
  });
}

function wireTourActions() {
  dom.closeDetailButton.addEventListener('click', closeDetailPanel);
  dom.deleteTourButton.addEventListener('click', deleteSelectedTour);
  dom.editTourButton.addEventListener('click', openEdit);
  dom.downloadGpxButton.addEventListener('click', downloadSelectedGpx);
  dom.uploadButton.addEventListener('click', openUpload);
  dom.sidebarUploadButton.addEventListener('click', openUpload);
  dom.editForm.addEventListener('submit', submitEdit);
  dom.uploadForm.addEventListener('submit', submitUpload);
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

const isMapExpanded = () => dom.appLayout.classList.contains('map-expanded');
const isPhoneMapOpen = () => isMobileLayout() && isMapExpanded();

function describeMapExpandButton() {
  const { icon, labelKey } = mapExpandControl({
    expanded: isMapExpanded(),
    mobile: isMobileLayout(),
  });
  dom.mapExpandIcon.setAttribute('href', `icons.svg#${icon}`);
  dom.mapExpandButton.setAttribute('aria-label', t(labelKey));
  dom.mapExpandButton.title = t(labelKey);
}

// The expanded map hides .detail-panel, so a map previewed inside it moves out and back.
function wireMapExpand() {
  dom.mapExpandButton.addEventListener('click', () => {
    restoreMapToAppLayout();
    const expanded = dom.appLayout.classList.toggle('map-expanded');
    describeMapExpandButton();
    const { intoDetail, showFab } = mapExpandTransition({
      expanded,
      tourOpen: !dom.isHidden(dom.detailPanel),
      mobile: isMobileLayout(),
    });
    if (intoDetail) moveMapIntoDetailPanel();
    dom.setVisible(dom.mobileMapButton, showFab);
    // The pressed button is hidden or moved now; the other one is the way back.
    const showsMapButton = showFab && isMobileLayout();
    (showsMapButton ? dom.mobileMapButton : dom.mapExpandButton).focus();
    refreshMapSize();
    if (!expanded) releaseLayer(closeMobileMap);
    else if (isMobileLayout()) pushLayer(closeMobileMap);
  });

  const closeMobileMap = () => {
    if (isMapExpanded()) dom.mapExpandButton.click();
  };
  // A turned phone changes what the button does, and may only now owe the map its Back step, which
  // comes after those of the dialogs in front of it.
  whenLayoutChanges(() => {
    describeMapExpandButton();
    if (!isPhoneMapOpen() || openLayers().includes(closeMobileMap)) return;
    pushLayer(closeMobileMap, { below: openModalCount() });
  });
  dom.mobileMapButton.addEventListener('click', () => {
    dom.mapExpandButton.click();
    // Mobile's map was display:none until now, so its last fitBounds measured a zero-size box.
    renderSelectedToursRoutes();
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
  wireModalClose({
    modal: dom.profileModal,
    closeButton: dom.closeProfileButton,
    onClose: closeProfile,
  });
  // Form dialogs ignore the backdrop: a stray click must not throw typed text away (#778).
  dom.closeEditButton.addEventListener('click', closeEdit);
  dom.closeUploadButton.addEventListener('click', closeUpload);
  wireModalClose({
    modal: dom.statsModal,
    closeButton: dom.closeStatsButton,
    onClose: closeStatsModal,
  });
  wireModalClose({
    modal: dom.deleteAccountModal,
    closeButton: dom.closeDeleteAccountButton,
    onClose: closeDeleteAccountModal,
  });
  wireModalClose({
    modal: dom.lightboxModal,
    closeButton: dom.closeLightboxButton,
    onClose: closeLightbox,
  });
  wireDropzone({ zone: dom.imageDropzone, input: dom.imageFileInput, onFiles: uploadImages });
  wireDropzone({
    zone: dom.gpxDropzone,
    input: dom.gpxFileInput,
    onFiles: selectFiles,
  });
  dom.lightboxPreviousButton.addEventListener('click', showPreviousPhoto);
  dom.lightboxNextButton.addEventListener('click', showNextPhoto);
  dom.lightboxRetryButton.addEventListener('click', retryLightboxImage);
}

function handleEscape(openModalElement) {
  if (!openModalElement && isPhoneMapOpen()) return dom.mapExpandButton.click();
  if (!openModalElement) return escapePlanner();
  if (openModalElement === dom.lightboxModal) return closeLightbox();
  if (openModalElement === dom.confirmModal) return cancelConfirm();
  return closeModal(openModalElement);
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
wireMapExpand();
wireModals();
document.addEventListener('keydown', handleModalKey);

// Floating promises in event handlers end up here; the user hears about them too.
function reportUnexpectedError(error) {
  console.error(error);
  toast(t('toast.unexpectedError'), { type: 'error' });
}
window.addEventListener('unhandledrejection', (event) => reportUnexpectedError(event.reason));

async function start() {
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
  setupPlanner();
  setupPlanList();
  setupListControls();
  setupSidebarTabs();
  await initAuth();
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
