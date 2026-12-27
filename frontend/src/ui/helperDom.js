// The elements of what helps to plan a trip. Each screen has its own below its heading.
const byId = (id) => document.getElementById(id);

// First draft (firstDraft.js), in the panel of a new trip.
export const firstDraft = byId('first-draft');
export const firstDraftTitle = byId('first-draft-title');
export const firstDraftForm = byId('first-draft-form');
export const firstDraftStart = byId('first-draft-start');
export const firstDraftStartSearch = byId('first-draft-start-search');
export const draftUseLocationButton = byId('btn-draft-use-location');
export const firstDraftRoundTrip = byId('first-draft-round-trip');
export const firstDraftEndBox = byId('first-draft-end-box');
export const firstDraftEnd = byId('first-draft-end');
export const firstDraftEndSearch = byId('first-draft-end-search');
export const firstDraftWishesHint = byId('first-draft-wishes-hint');
export const firstDraftWishes = byId('first-draft-wishes');
export const firstDraftWishesSearch = byId('first-draft-wishes-search');
export const draftAddPlaceButton = byId('btn-draft-add-place');
export const firstDraftDivision = byId('first-draft-division');
export const firstDraftHours = byId('first-draft-hours');
export const firstDraftDayCount = byId('first-draft-day-count');
export const showDraftButton = byId('btn-show-draft');
export const firstDraftStatus = byId('first-draft-status');
export const firstDraftProblem = byId('first-draft-problem');
export const solveDraftButton = byId('btn-draft-solve');
export const firstDraftResult = byId('first-draft-result');
export const firstDraftSummary = byId('first-draft-summary');
export const firstDraftDays = byId('first-draft-days');
export const firstDraftFerry = byId('first-draft-ferry');
export const firstDraftNights = byId('first-draft-nights');
export const firstDraftTowns = byId('first-draft-towns');
export const firstDraftError = byId('first-draft-error');
export const createDraftButton = byId('btn-create-draft');
export const changeDraftButton = byId('btn-change-draft');

// Places on the way (placesOnTheWay.js).
export const nearbyModal = byId('nearby-modal');
export const closeNearbyButton = byId('btn-close-nearby');
export const nearbyForm = byId('nearby-form');
export const nearbyKind = byId('nearby-kind');
export const nearbyWhere = byId('nearby-where');
export const nearbyWhereLabel = byId('nearby-where-label');
export const nearbyKm = byId('nearby-km');
export const nearbyKmValue = byId('nearby-km-value');
export const nearbyStatus = byId('nearby-status');
export const nearbyList = byId('nearby-list');

// Packing list (tripList.js).
export const listModal = byId('trip-list-modal');
export const closeListButton = byId('btn-close-trip-list');
export const listProgress = byId('trip-list-progress');
export const listGroups = byId('trip-list-groups');
export const listEmpty = byId('trip-list-empty');
export const startListButton = byId('btn-start-list');
export const listAddForm = byId('trip-list-add');
export const listAddText = byId('trip-list-add-text');
export const listAddGroupField = byId('trip-list-add-group-field');
export const listAddGroup = byId('trip-list-add-group');
export const listGroupNames = byId('trip-list-group-names');
export const newListGroupButton = byId('btn-new-list-group');
export const listNewGroup = byId('trip-list-new-group');
export const listTakeOver = byId('trip-list-take-over');
export const takeOverListButton = byId('btn-take-over-list');
export const listSources = byId('trip-list-sources');
export const listSourcesHint = byId('trip-list-sources-hint');
export const listSourceChoices = byId('trip-list-source-choices');
export const listMessage = byId('trip-list-message');
export const listForms = byId('trip-list-forms');
export const listEditForm = byId('trip-list-edit');
export const listEditLabel = byId('trip-list-edit-label');
export const listEditText = byId('trip-list-edit-text');
export const listEditGroup = byId('trip-list-edit-group');
export const cancelListItemButton = byId('btn-cancel-list-item');
export const removeListItemButton = byId('btn-remove-list-item');
export const listRenameForm = byId('trip-list-rename');
export const listRenameLabel = byId('trip-list-rename-label');
export const listRenameName = byId('trip-list-rename-name');
export const cancelListGroupButton = byId('btn-cancel-list-group');

// Costs (tripCosts.js).
export const costsModal = byId('trip-costs-modal');
export const closeCostsButton = byId('btn-close-trip-costs');
export const costsTotal = byId('trip-costs-total');
export const costSums = byId('trip-costs-sums');
export const costCurrencies = byId('trip-costs-currencies');
export const costsWithoutPrice = byId('trip-costs-without-price');
export const costRows = byId('trip-cost-rows');
export const costsEmpty = byId('trip-costs-empty');
export const addCostButton = byId('btn-add-cost');
export const newCost = byId('trip-cost-new');
export const costForms = byId('trip-cost-forms');
export const costForm = byId('trip-cost-form');
export const costNameField = byId('trip-cost-name-field');
export const costName = byId('trip-cost-name');
export const costPlanned = byId('trip-cost-planned');
export const costPaid = byId('trip-cost-paid');
export const cancelCostButton = byId('btn-cancel-cost');
export const removeCostButton = byId('btn-remove-cost');
export const costSettings = byId('trip-cost-settings');
export const costSettingsForm = byId('trip-cost-settings-form');
export const costFuelMissing = byId('trip-cost-fuel-missing');
export const costLitres = byId('trip-cost-litres');
export const costLitrePrice = byId('trip-cost-litre-price');
export const costPeople = byId('trip-cost-people');

// Papers and links (tripPapers.js).
export const papersModal = byId('trip-papers-modal');
export const closePapersButton = byId('btn-close-trip-papers');
export const paperRows = byId('trip-paper-rows');
export const papersEmpty = byId('trip-papers-empty');
export const addPaperButton = byId('btn-add-paper');
export const newPaper = byId('trip-paper-new');
export const paperForms = byId('trip-paper-forms');
export const paperForm = byId('trip-paper-form');
export const paperName = byId('trip-paper-name');
export const paperUrl = byId('trip-paper-url');
export const cancelPaperButton = byId('btn-cancel-paper');
export const removePaperButton = byId('btn-remove-paper');

// Loop from the hotel (loopDialog.js).
export const loopModal = byId('loop-modal');
export const loopTitle = byId('loop-title');
export const loopForm = byId('loop-form');
export const loopHours = byId('loop-hours');
export const findLoopsButton = byId('btn-find-loops');
export const loopStatus = byId('loop-status');
export const loopList = byId('loop-list');
export const closeLoopButton = byId('btn-close-loop');
