const byId = (id) => document.getElementById(id);

export const showElement = (element) => element.classList.remove('hidden');
export const hideElement = (element) => element.classList.add('hidden');
export const setVisible = (element, isVisible) => element.classList.toggle('hidden', !isVisible);
export const isHidden = (element) => element.classList.contains('hidden');

export const appLayout = byId('app-layout');
export const sidebar = byId('sidebar');
export const toastContainer = byId('toasts');

// The rail, on a phone the bar
export const mainNav = byId('main-nav');
export const placeButtons = [...mainNav.querySelectorAll('[data-place]')];
export const newButton = byId('btn-new');
export const profileButton = byId('btn-profile');
/** Each of them reloads the page, or opens the help. */
export const reloadButtons = ['btn-brand-reload', 'btn-reload-profile'].map(byId);
export const helpButtons = ['btn-help', 'btn-help-profile', 'btn-help-signin'].map(byId);

// What the + offers
export const newMenu = byId('new-menu');
export const closeNewMenuButton = byId('btn-close-new-menu');
export const uploadButton = byId('btn-upload');
export const planRouteButton = byId('btn-plan-route');
export const planRouteLabel = planRouteButton.querySelector('.new-menu-name');

// The list column and the places in it (places.js)
export const toursPage = byId('tours-page');
export const collectionsPage = byId('collections-page');
export const sidebarTabs = byId('sidebar-tabs');
export const plannedTab = byId('tab-planned');
export const doneTab = byId('tab-done');
export const plannedPanel = byId('planned-panel');
export const donePanel = byId('done-panel');
export const tourCountBadge = byId('tour-count');
export const toursFailedMark = byId('tours-failed');
export const listStatus = byId('list-status');
export const selectModeButton = byId('btn-select-mode');
export const authPrompt = byId('auth-prompt');
/** On the page of who is not signed in, and in the planner, which the end of a session leaves open. */
export const signInButtons = ['btn-login-sidebar', 'btn-login-planner'].map(byId);
export const signedOutLanguageSelect = byId('signed-out-language');
export const tourLoading = byId('tour-loading');
export const tourControls = byId('tour-controls');
export const searchButtons = [...document.querySelectorAll('[data-opens-search]')];
export const searchScreen = byId('search-screen');
export const searchInput = byId('search-input');
export const sortMenu = byId('sort-menu');
export const sortMenuButton = byId('btn-sort-menu');
export const sortMenuList = byId('sort-menu-list');
export const statsButton = byId('btn-stats');
export const selectionBar = byId('selection-bar');
export const selectionCount = byId('selection-count');
export const deleteSelectedButton = byId('btn-delete-selected');
export const cancelSelectButton = byId('btn-cancel-select');
export const yearAgo = byId('year-ago');
export const yearAgoButton = byId('btn-year-ago');
export const hideYearAgoButton = byId('btn-hide-year-ago');
export const tourList = byId('tour-list');
export const tourPager = byId('tour-pager');
export const tourPagerPreviousButton = byId('tour-pager-prev');
export const tourPagerLabel = byId('tour-pager-label');
export const tourPagerNextButton = byId('tour-pager-next');
export const showAllButton = byId('btn-show-all');
export const noToursState = byId('no-tours');
export const sidebarUploadButton = byId('btn-upload-sidebar');
export const toursOffline = byId('tours-offline');
export const tourLoadError = byId('tour-load-error');
export const retryToursButton = byId('btn-retry-tours');

// Map
export const mapContainer = byId('map-container');
export const inViewToggle = byId('filter-in-view-toggle');
export const inViewCheckbox = byId('filter-in-view-input');
export const pinToggle = byId('pin-toggle');
export const pinToggleCheckbox = byId('pin-toggle-input');
export const lineStyleControl = byId('line-style-wrap');
export const lineStyleButton = byId('btn-line-style');
export const lineStyleMenu = byId('line-style-menu');
export const closeLineStyleButton = byId('btn-close-line-style');
export const lineStyleColorInput = byId('line-style-color');
export const lineStyleWidthInput = byId('line-style-width');
export const lineStyleWidthValue = byId('line-style-width-value');
export const lineStyleOpacityInput = byId('line-style-opacity');
export const lineStyleOpacityValue = byId('line-style-opacity-value');
export const lineStyleResetButton = byId('btn-line-style-reset');
export const mapExpandButton = byId('btn-map-expand');
export const mapGrip = byId('map-grip');
export const mapExpandIcon = byId('map-expand-icon');
export const mapEmptyOverlay = byId('map-empty');
export const mapEmptyText = byId('map-empty-text');
export const mapUploadButton = byId('btn-upload-map');
export const mapLoadErrorOverlay = byId('map-load-error');
export const mapLoadErrorReason = byId('map-load-error-reason');
export const retryMapButton = byId('btn-retry-map');
export const mapLoadingOverlay = byId('map-loading');

// Tour detail panel
export const detailPanel = byId('detail-panel');
export const detailHead = byId('detail-head');
export const closeDetailButton = byId('btn-close-detail');
export const detailName = byId('detail-name');
export const detailDate = byId('detail-date');
export const detailDistance = byId('detail-distance');
export const detailElevationGain = byId('detail-elevation-gain');
export const detailDuration = byId('detail-duration');
export const detailAverageSpeed = byId('detail-avg-speed');
export const detailMovingTime = byId('detail-moving-time');
export const detailElevationLoss = byId('detail-elevation-loss');
export const detailMinElevation = byId('detail-min-elevation');
export const detailMaxElevation = byId('detail-max-elevation');
export const detailDescription = byId('detail-description');
export const imageGrid = byId('tour-image-grid');
export const addPhotosButton = byId('btn-add-photos');
export const imageDropzone = byId('image-dropzone');
export const imageFileInput = byId('image-file');
export const imageError = byId('image-error');
export const photosHostingLink = byId('link-hosting-photos');
export const tourMenu = byId('tour-menu');
export const tourMenuButton = byId('btn-tour-menu');
export const tourMenuList = byId('tour-menu-list');
export const editTourButton = byId('btn-edit-tour');
export const downloadGpxButton = byId('btn-download-gpx');
export const deleteTourButton = byId('btn-delete-tour');

// The card of a saved plan
export const planCard = byId('plan-card');
export const closePlanCardButton = byId('btn-close-plan-card');
export const planCardName = byId('plan-card-name');
export const planCardState = byId('plan-card-state');
export const planCardFigures = byId('plan-card-figures');
export const planCardDistance = byId('plan-card-distance');
export const planCardDuration = byId('plan-card-duration');
export const planCardPlaces = byId('plan-card-places');
export const planCardEditButton = byId('btn-edit-plan');
export const planCardDownloadButton = byId('btn-download-plan');
export const planCardMenu = byId('plan-card-menu');
export const planCardMenuButton = byId('btn-plan-card-menu');
export const planCardMenuList = byId('plan-card-menu-list');
export const planCardUploadRideButton = byId('btn-plan-card-upload-ride');
export const planCardMarkDoneButton = byId('btn-plan-card-mark-done');
export const planCardDeleteButton = byId('btn-plan-card-delete');
export const planCardAsDayButton = byId('btn-plan-card-as-day');

// Help modal
export const helpModal = byId('help-modal');
export const closeHelpButton = byId('btn-close-help');

// Profile modal
export const profileModal = byId('profile-modal');
export const closeProfileButton = byId('btn-close-profile');
export const profileAvatar = byId('profile-avatar');
export const profileTitle = byId('profile-modal-title');
export const profileEmail = byId('profile-email');
export const profileMemberSince = byId('profile-since');
export const profileSpace = byId('profile-space');
export const profileSpaceUsed = byId('profile-space-used');
export const profileSpaceBar = byId('profile-space-bar');
export const languageSwitcher = byId('lang-switcher');
export const languageButton = byId('btn-lang');
export const languageMenu = byId('lang-menu');
export const languageSearchInput = byId('lang-search');
export const languageList = byId('lang-list');
export const profileNameForm = byId('profile-name-form');
export const profileNameInput = byId('profile-name-input');
export const saveProfileNameButton = byId('btn-save-profile-name');
export const profileNameError = byId('profile-name-error');
export const adminButton = byId('btn-admin');
export const signOutButton = byId('btn-logout');
export const exportDataButton = byId('btn-export-data');
export const deleteAccountButton = byId('btn-delete-account');

// Upload modal
export const uploadModal = byId('upload-modal');
export const closeUploadButton = byId('btn-close-upload');
export const uploadForm = byId('upload-form');
export const uploadPlanHint = byId('upload-plan-hint');
export const uploadNameInput = byId('upload-name');
export const uploadDescriptionInput = byId('upload-description');
export const gpxDropzone = byId('dropzone');
export const gpxFileInput = byId('upload-file');
export const uploadSingleFields = byId('upload-single-fields');
export const uploadBatchList = byId('upload-batch');
export const gpxDropzoneFilename = byId('dropzone-filename');
export const uploadProgress = byId('upload-progress');
export const uploadProgressBar = byId('upload-progress-bar');
export const uploadError = byId('upload-error');
export const uploadHostingLink = byId('link-hosting-upload');
export const submitUploadButton = byId('btn-submit-upload');

// Lightbox
export const lightboxModal = byId('lightbox');
export const lightboxDeleteButton = byId('btn-lightbox-delete');
export const closeLightboxButton = byId('btn-close-lightbox');
export const lightboxStage = byId('lightbox-stage');
export const lightboxImage = byId('lightbox-img');
export const lightboxError = byId('lightbox-error');
export const lightboxRetryButton = byId('btn-lightbox-retry');
export const lightboxNavbar = byId('lightbox-navbar');
export const lightboxPreviousButton = byId('btn-lightbox-prev');
export const lightboxCounter = byId('lightbox-counter');
export const lightboxNextButton = byId('btn-lightbox-next');

// Edit modal
export const editModal = byId('edit-modal');
export const closeEditButton = byId('btn-close-edit');
export const submitEditButton = byId('btn-submit-edit');
export const editForm = byId('edit-form');
export const editNameInput = byId('edit-name');
export const editDateInput = byId('edit-date');
export const editDescriptionInput = byId('edit-description');
export const editError = byId('edit-error');

// Route planner
export const plannerPanel = byId('planner-panel');
export const plannerSignedOut = byId('planner-signed-out');
export const closePlannerButton = byId('btn-close-planner');
export const plannerTitle = byId('planner-title');
export const plannerMenu = byId('planner-menu');
export const plannerMenuButton = byId('btn-planner-menu');
export const plannerMenuList = byId('planner-menu-list');
export const newPlanButton = byId('btn-planner-new');
export const plannerHint = byId('planner-hint');
export const plannerSearchForm = byId('planner-search');
export const plannerSearchInput = byId('planner-search-input');
export const plannerSearchButton = byId('btn-planner-search');
export const plannerSearchStatus = byId('planner-search-status');
export const plannerPlaces = byId('planner-places');
export const plannerStops = byId('planner-stops');
export const plannerOrderHint = byId('planner-order-hint');
export const plannerFind = byId('planner-find');
export const plannerSelected = byId('planner-selected');
export const plannerSelectedText = byId('planner-selected-text');
export const plannerStopUpButton = byId('btn-planner-stop-up');
export const plannerStopDownButton = byId('btn-planner-stop-down');
export const plannerSelectedDoneButton = byId('btn-planner-selected-done');
export const plannerReverseButton = byId('btn-planner-reverse');
export const plannerFull = byId('planner-full');
export const plannerStopStatus = byId('planner-stop-status');
export const plannerAddCentreButton = byId('btn-planner-add-centre');
export const plannerOptionsNow = byId('planner-options-now');
export const plannerMotorwayInput = byId('planner-motorway');
export const plannerMotorwayValue = byId('planner-motorway-value');
export const plannerRoundTripInput = byId('planner-round-trip');
export const plannerCurvyInput = byId('planner-curvy');
export const plannerCurvyHint = byId('planner-curvy-hint');
export const plannerOutcome = byId('planner-outcome');
export const plannerBusy = byId('planner-busy');
export const plannerResult = byId('planner-result');
export const plannerDistance = byId('planner-distance');
export const plannerDuration = byId('planner-duration');
export const plannerMotorway = byId('planner-motorway-used');
export const plannerMotorwayFigure = byId('planner-motorway-figure');
export const plannerOverLimit = byId('planner-over-limit');
export const plannerRetryButton = byId('btn-planner-retry');
export const plannerError = byId('planner-error');
export const plannerSaveForm = byId('planner-save');
export const plannerNameInput = byId('planner-name');
export const plannerSaveButton = byId('btn-planner-save');
export const plannerSaveAsNewButton = byId('btn-planner-save-as-new');
export const plannerDownloadButton = byId('btn-planner-download');
export const plannerSaveStatus = byId('planner-save-status');
export const plannerSaveError = byId('planner-save-error');
export const plannerUploadRideButton = byId('btn-planner-upload-ride');
export const plannerMarkDoneButton = byId('btn-planner-mark-done');
export const planAsDayButton = byId('btn-plan-as-day');
export const deletePlanButton = byId('btn-planner-delete');

// Saved plans, in the sidebar's planned tab
export const planCountBadge = byId('plan-count');
export const plansFailedMark = byId('plans-failed');
export const plansLoading = byId('plans-loading');
export const noPlansState = byId('no-plans');
export const planList = byId('plan-list');
export const plansLoadError = byId('plans-load-error');
export const retryPlansButton = byId('btn-retry-plans');

// Confirm modal
export const confirmModal = byId('confirm-modal');
export const confirmTitle = byId('confirm-modal-title');
export const confirmMessage = byId('confirm-modal-message');
export const confirmCancelButton = byId('btn-confirm-cancel');
export const confirmOkButton = byId('btn-confirm-ok');

// Delete-account modal
export const deleteAccountModal = byId('delete-account-modal');
export const closeDeleteAccountButton = byId('btn-close-delete-account');
export const deleteAccountHint = byId('delete-account-hint');
export const deleteAccountInput = byId('delete-account-input');
export const deleteAccountConfirmButton = byId('btn-delete-account-confirm');

// Refusal modal: no place, or no new riders
export const refusalModal = byId('refusal-modal');
export const closeRefusalButton = byId('btn-close-refusal');
export const refusalReason = byId('refusal-reason');
export const refusalAccount = byId('refusal-account');
export const refusalStatus = byId('refusal-status');
export const refusalError = byId('refusal-error');
export const refusalDeleteButton = byId('btn-refusal-delete');

// The admin's page
export const adminModal = byId('admin-modal');
export const closeAdminButton = byId('btn-close-admin');
export const adminTitle = byId('admin-modal-title');
export const adminLoading = byId('admin-loading');
export const adminProblem = byId('admin-problem');
export const adminProblemText = byId('admin-problem-text');
export const adminRetryButton = byId('btn-admin-retry');
export const adminContent = byId('admin-content');
export const adminLimitsForm = byId('admin-limits-form');
export const adminRiderLimitInput = byId('admin-rider-limit');
export const adminSpaceLimitInput = byId('admin-space-limit');
export const adminPauseInput = byId('admin-pause');
export const adminPlaces = byId('admin-places');
export const adminRiders = byId('admin-riders');

// Stats modal
export const statsModal = byId('stats-modal');
export const closeStatsButton = byId('btn-close-stats');
export const statsTotalDistance = byId('stats-total-distance');
export const statsTotalCount = byId('stats-total-count');
export const statsThisYear = byId('stats-this-year');
export const statsLastYear = byId('stats-last-year');
export const statsAverage = byId('stats-average');
export const statsLongestButton = byId('btn-stats-longest');
export const statsLongestDetail = byId('stats-longest-detail');
export const statsEmpty = byId('stats-empty');
export const statsPerYear = byId('stats-per-year');

// textContent only: names are user-supplied or come from OpenStreetMap.
/** @param {string} name a symbol of icons.svg */
export function createIcon(name) {
  const icon = createDrawing('svg', { 'aria-hidden': 'true' });
  icon.append(createDrawing('use', { href: `icons.svg#${name}` }));
  return icon;
}

/** @param {string} tag of SVG @param {Record<string, string | number>} attributes */
export function createDrawing(tag, attributes) {
  const element = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [name, value] of Object.entries(attributes)) element.setAttribute(name, String(value));
  return element;
}

export function createTextSpan(className, text) {
  const span = document.createElement('span');
  span.className = className;
  span.textContent = text;
  return span;
}

// Focus targets in the sidebar's lists, for the moments a re-render or a closing panel would drop focus.
const isRendered = (element) => element.offsetParent !== null;
const rowContents = (list) => [...list.querySelectorAll('.tour-item-content')];

// Where the focus goes when its row is not in sight: behind the planned tab, filtered out, or in another place.
const elsewhere = () =>
  [
    sidebarTabs.querySelector('[aria-selected="true"]'),
    mainNav.querySelector('[aria-current="page"]'),
  ].find(isRendered);

export function focusTourRow(tourId) {
  const id = CSS.escape(tourId);
  // In its list, or among what a search has found, which takes the place of the lists.
  const rows = document.querySelectorAll(
    `#tour-item-${id} .tour-item-content, .search-row[data-hit-id="${id}"]`,
  );
  ([...rows].find(isRendered) ?? elsewhere())?.focus();
}

/** Where the first of these tours or plans sits in its rendered list, or -1. */
export function rowIndex(list, ids) {
  return rowContents(list).findIndex((row) =>
    ids.some((id) => row.parentElement.id === `tour-item-${id}`),
  );
}

// The row that took that place, else the last row, else the empty list's upload, else the tab in
// front of them. Not the search: a delete would leave Ctrl+Z to its text.
export function focusRowAt(list, index) {
  const rows = rowContents(list);
  const candidates = [rows[index], rows.at(-1), sidebarUploadButton, elsewhere()];
  candidates.find((candidate) => candidate && isRendered(candidate))?.focus();
}
