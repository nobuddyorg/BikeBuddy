// The elements of the collections, of the line chooser and of the picture to share; dom.js holds
// the others.
const byId = (id) => document.getElementById(id);

// Ways into a collection
export const collectSelectedButton = byId('btn-collect-selected');
export const collectTourButton = byId('btn-collect-tour');
export const collectPlanButton = byId('btn-collect-plan');
export const collectShownPlanButton = byId('btn-collect-shown-plan');
export const tourCollections = byId('detail-collections');

// The page of all of them (collectionsPage.js), and the ways to a new one
export const collectionsCount = byId('collections-count');
export const collectionsTitle = byId('collections-title');
export const collectionsFilter = byId('collections-filter');
export const filterButtons = [...collectionsFilter.querySelectorAll('[data-filter]')];
export const collectionsControls = byId('collections-controls');
export const collectionsSort = byId('collections-sort');
export const collectionsSortButton = byId('btn-collections-sort');
export const collectionsSortList = byId('collections-sort-list');
export const collectionsStatus = byId('collections-status');
export const collectionsOffline = byId('collections-offline');
export const collectionsLoading = byId('collections-loading');
export const collectionsLoadError = byId('collections-load-error');
export const tripSuggestion = byId('trip-suggestion');
export const tripSuggestionText = byId('trip-suggestion-text');
export const collectSuggestionButton = byId('btn-collect-suggestion');
export const refuseSuggestionButton = byId('btn-refuse-suggestion');
export const years = byId('years');
export const yearCards = byId('year-cards');
export const retryCollectionsButton = byId('btn-retry-collections');
export const noCollections = byId('no-collections');
export const collectionCards = byId('collection-cards');
export const archive = byId('archive');
export const archiveTitle = byId('archive-title');
export const archivedCards = byId('archived-cards');
/** In the menu, and on the page without a collection. */
export const newCollectionButtons = ['btn-new-collection', 'btn-collection-first'].map(byId);
export const newTripButton = byId('btn-new-trip');
export const tripFromSelectedButton = byId('btn-trip-from-selected');

// Collection panel
export const collectionPanel = byId('collection-panel');
export const closeCollectionButton = byId('btn-close-collection');
export const collectionTitle = byId('collection-title');
export const collectionDates = byId('collection-dates');
export const collectionFigures = byId('collection-figures');
export const collectionProgress = byId('collection-progress');
export const collectionDescription = byId('collection-description');
export const collectionToursTitle = byId('collection-tours-title');
export const addItemsButton = byId('btn-add-items');
export const collectionMenu = byId('collection-menu');
export const collectionMenuButton = byId('btn-collection-menu');
export const collectionMenuList = byId('collection-menu-list');
export const editCollectionButton = byId('btn-edit-collection');
export const sortCollectionButton = byId('btn-sort-collection');
export const chooseCoverButton = byId('btn-choose-cover');
export const archiveCollectionButton = byId('btn-archive-collection');
export const deleteCollectionButton = byId('btn-delete-collection');
export const collectionSaveStatus = byId('collection-save-status');
export const collectionStatus = byId('collection-status');
export const collectionRule = byId('collection-rule');
export const collectionRuleText = byId('collection-rule-text');
export const collectionRuleLeftOut = byId('collection-rule-left-out');
export const leftOutCount = byId('collection-rule-left-out-count');
export const leftOutList = byId('collection-rule-left-out-list');
export const collectionRuleButton = byId('btn-collection-rule');
export const collectionLoading = byId('collection-loading');
export const collectionLoadError = byId('collection-load-error');
export const retryCollectionButton = byId('btn-retry-collection');
export const collectionEmpty = byId('collection-empty');
export const collectionContent = byId('collection-content');
export const collectionHighlights = byId('collection-highlights');
export const chooseHighlightsButton = byId('btn-choose-highlights');
export const collectionHighlightList = byId('collection-highlight-list');
export const collectionTourList = byId('collection-tour-list');

// The menu of a tour in a collection
export const collectionTourMenu = byId('collection-tour-menu');
export const openCollectionTourButton = byId('btn-collection-tour-open');
export const rideCollectionPlanButton = byId('btn-collection-tour-ridden');
export const writeCollectionTourButton = byId('btn-collection-tour-write');
export const shareCollectionTourButton = byId('btn-collection-tour-share');
export const moveCollectionTourEarlierButton = byId('btn-collection-tour-earlier');
export const moveCollectionTourLaterButton = byId('btn-collection-tour-later');
export const removeCollectionTourButton = byId('btn-collection-tour-remove');

// Dialogs of a collection
export const collectionPickerModal = byId('collection-picker-modal');
export const closeCollectionPickerButton = byId('btn-close-collection-picker');
export const collectionPickerTitle = byId('collection-picker-title');
export const collectionPickerCount = byId('collection-picker-count');
export const collectionPickerList = byId('collection-picker-list');
export const newCollectionForm = byId('collection-picker-new');
export const newCollectionLabel = byId('collection-picker-name-label');
export const newCollectionNameInput = byId('collection-picker-name');
export const createCollectionButton = byId('btn-create-collection');
export const collectionPickerStatus = byId('collection-picker-status');
export const collectionPickerError = byId('collection-picker-error');
export const collectionItemsModal = byId('collection-items-modal');
export const closeItemsButton = byId('btn-close-items');
export const collectionItemsCount = byId('collection-items-count');
export const itemsTabs = byId('items-tabs');
export const plannedItemsTab = byId('items-tab-planned');
export const riddenItemsTab = byId('items-tab-done');
export const itemsSearchInput = byId('items-search');
export const itemsPanel = byId('items-panel');
export const itemsList = byId('items-list');
export const itemsNone = byId('items-none');
export const itemsStatus = byId('items-status');
export const itemsError = byId('items-error');
export const collectionEditModal = byId('collection-edit-modal');
export const closeCollectionEditButton = byId('btn-close-collection-edit');
export const collectionEditTitle = byId('collection-edit-title');
export const collectionEditForm = byId('collection-edit-form');
export const collectionEditNameInput = byId('collection-edit-name');
export const collectionEditDescriptionInput = byId('collection-edit-description');
export const tourTextModal = byId('tour-text-modal');
export const closeTourTextButton = byId('btn-close-tour-text');
export const tourTextAbout = byId('tour-text-about');
export const tourTextForm = byId('tour-text-form');
export const tourTextHeadingInput = byId('tour-text-heading');
export const tourTextBodyInput = byId('tour-text-body');
export const tourTextQuoteInput = byId('tour-text-quote');
export const ruleModal = byId('rule-modal');
export const closeRuleButton = byId('btn-close-rule');
export const ruleForm = byId('rule-form');
export const ruleYearSelect = byId('rule-year');
export const ruleMonths = byId('rule-months');
export const ruleRegionSelect = byId('rule-region');
export const ruleRegionBefore = byId('rule-region-before');
export const ruleRegionMap = byId('rule-region-map');
export const ruleMinKmInput = byId('rule-min-km');
export const ruleMaxKmInput = byId('rule-max-km');
export const ruleNameInput = byId('rule-name');
export const ruleFitting = byId('rule-fitting');
export const endRuleButton = byId('btn-end-rule');
export const highlightModal = byId('highlight-modal');
export const closeHighlightsButton = byId('btn-close-highlights');
export const highlightStatus = byId('highlight-status');
export const highlightTitle = byId('highlight-title');
export const highlightHint = byId('highlight-hint');
export const highlightNone = byId('highlight-none');
export const highlightTours = byId('highlight-tours');
export const ownCover = byId('own-cover');
export const ownCoverPicture = byId('own-cover-picture');
export const uploadCoverButton = byId('btn-upload-cover');
export const removeCoverButton = byId('btn-remove-cover');
export const coverFileInput = byId('cover-file');
export const ownCoverStatus = byId('own-cover-status');

// What the lightbox offers instead of Delete when it was opened from a collection
export const lightboxMemory = byId('lightbox-memory');
export const lightboxStarButton = byId('btn-lightbox-star');
export const lightboxStarIcon = byId('lightbox-star-icon');
export const lightboxCoverButton = byId('btn-lightbox-cover');
export const lightboxCoverLabel = byId('lightbox-cover-label');
export const lightboxDismissButton = byId('btn-lightbox-dismiss');

// Lines on the map
export const linesHereButton = byId('btn-lines-here');
export const lineChooser = byId('line-chooser');
export const closeLineChooserButton = byId('btn-close-line-chooser');
export const lineChooserTitle = byId('line-chooser-title');
export const lineChooserList = byId('line-chooser-list');
export const lineChooserAllButton = byId('btn-line-chooser-all');

// Picture to share
export const shareTourButton = byId('btn-share-tour');
export const shareModal = byId('share-modal');
export const closeShareButton = byId('btn-close-share');
export const sharePreview = byId('share-preview');
export const shareForm = byId('share-form');
export const sharePhotoChoice = byId('share-photo-choice');
export const sharePhotos = byId('share-photos');
export const shareFigures = byId('share-figures');
export const shareHideHomeInput = byId('share-hide-home');
export const shareHideMapInput = byId('share-hide-map');
export const shareHomeRadiusField = byId('share-home-radius-field');
export const shareHomeRadiusSelect = byId('share-home-radius');
export const shareHomeHint = byId('share-home-hint');
export const shareStatus = byId('share-status');
export const shareError = byId('share-error');
export const shareButton = byId('btn-share');
