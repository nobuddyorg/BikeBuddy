// The elements of the collections, of the line chooser and of the picture to share; dom.js holds
// the others.
const byId = (id) => document.getElementById(id);

// Ways into a collection
export const collectSelectedButton = byId('btn-collect-selected');
export const collectTourButton = byId('btn-collect-tour');

// The group on top of the ridden tab
export const collectionGroup = byId('collection-group');
export const newCollectionButton = byId('btn-new-collection');
export const collectionsLoadError = byId('collections-load-error');
export const retryCollectionsButton = byId('btn-retry-collections');

// Collection panel
export const collectionPanel = byId('collection-panel');
export const closeCollectionButton = byId('btn-close-collection');
export const collectionTitle = byId('collection-title');
export const shareCollectionButton = byId('btn-share-collection');
export const chooseHighlightsButton = byId('btn-choose-highlights');

// Dialogs of a collection
export const collectionPickerModal = byId('collection-picker-modal');
export const closeCollectionPickerButton = byId('btn-close-collection-picker');
export const collectionPickerList = byId('collection-picker-list');
export const highlightModal = byId('highlight-modal');
export const closeHighlightsButton = byId('btn-close-highlights');
export const highlightNone = byId('highlight-none');
export const highlightTours = byId('highlight-tours');

// Lines on the map
export const linesHereButton = byId('btn-lines-here');
export const lineChooser = byId('line-chooser');
export const lineChooserList = byId('line-chooser-list');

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
export const shareHomeRadiusField = byId('share-home-radius-field');
export const shareHomeRadiusSelect = byId('share-home-radius');
export const shareHomeHint = byId('share-home-hint');
export const shareStatus = byId('share-status');
export const shareError = byId('share-error');
export const shareButton = byId('btn-share');
