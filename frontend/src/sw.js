'use strict';

// The network comes first, so a deploy needs no bump; a new name only drops the old cache.
const CACHE_PREFIX = 'bikebuddy-shell-';
const CACHE_NAME = `${CACHE_PREFIX}v25`;

const PRECACHE_URLS = [
  './',
  'index.html',
  'app.js',
  'theme-boot.js',
  'config.js',
  'css/base.css',
  'css/controls.css',
  'css/start.css',
  'css/frame.css',
  'css/top-row.css',
  'css/dialogs.css',
  'css/new-menu.css',
  'css/tours-and-map.css',
  'css/panels.css',
  'css/planner.css',
  'css/planner-stops.css',
  'css/planner-view.css',
  'css/plans.css',
  'css/collections-page.css',
  'css/search.css',
  'css/collections.css',
  'css/collection-tours.css',
  'css/collection-dialogs.css',
  'css/look-back.css',
  'css/story.css',
  'css/ridden.css',
  'css/trips.css',
  'css/trip-days.css',
  'css/trip-wide.css',
  'css/trip-open-day.css',
  'css/stays.css',
  'css/trip-dialogs.css',
  'css/trip-text.css',
  'css/weather.css',
  'css/line-selection.css',
  'css/trip-map.css',
  'css/fuel.css',
  'css/offline.css',
  'css/rides.css',
  'css/waiting.css',
  'css/first-draft.css',
  'css/nearby.css',
  'css/trip-lists.css',
  'css/loops.css',
  'css/today.css',
  'css/rain-map.css',
  'css/replay.css',
  'css/take-along.css',
  'css/photo-book.css',
  'css/year.css',
  'css/share.css',
  'css/profile.css',
  'css/you.css',
  'css/admin.css',
  'css/photos.css',
  'css/feedback.css',
  'css/responsive.css',
  'css/language-and-utilities.css',
  'css/print.css',
  'icons.svg',
  'manifest.webmanifest',
  'favicon.png',
  'logo.svg',
  'icon-192-v2.png',
  'icon-512-v2.png',
  'icon-512-maskable-v2.png',
  'vendor/leaflet/leaflet.js',
  'vendor/leaflet/leaflet.css',
  'vendor/leaflet/images/layers.png',
  'vendor/leaflet/images/layers-2x.png',
  'vendor/leaflet/images/marker-icon.png',
  'vendor/leaflet/images/marker-icon-2x.png',
  'vendor/leaflet/images/marker-shadow.png',
  'vendor/msal-browser.min.js',
  'vendor/msal-redirect-bridge.min.js',
  'vendor/fonts/archivo-700.woff2',
  'lib/apiErrors.js',
  'lib/askInTurn.js',
  'lib/authConfig.js',
  'lib/authFlow.js',
  'lib/batchUpload.js',
  'lib/bestDeparture.js',
  'lib/bookingContact.js',
  'lib/bookingDates.js',
  'lib/bookingFit.js',
  'lib/bookingNights.js',
  'lib/bookingText.js',
  'lib/bookingTimes.js',
  'lib/bookingWords.js',
  'lib/calendarFile.js',
  'lib/closedRoads.js',
  'lib/cardShelves.js',
  'lib/collectionItems.js',
  'lib/collectionRule.js',
  'lib/collectionRuleWords.js',
  'lib/collectionSummaries.js',
  'lib/collectionUndo.js',
  'lib/collectionView.js',
  'lib/collectionWords.js',
  'lib/collections.js',
  'lib/concurrency.js',
  'lib/darkTiles.js',
  'lib/dayLine.js',
  'lib/dayLoad.js',
  'lib/dayOffers.js',
  'lib/dayPlaces.js',
  'lib/dayPlan.js',
  'lib/daySchedule.js',
  'lib/dayTimes.js',
  'lib/dayWeather.js',
  'lib/debounce.js',
  'lib/detour.js',
  'lib/dryOrder.js',
  'lib/dryStart.js',
  'lib/earthDistance.js',
  'lib/files.js',
  'lib/firstDraft.js',
  'lib/foldText.js',
  'lib/forecastKeeper.js',
  'lib/forecastReach.js',
  'lib/forecastRequest.js',
  'lib/format.js',
  'lib/fuelRange.js',
  'lib/gestures.js',
  'lib/gpxText.js',
  'lib/helperWords.js',
  'lib/hideHome.js',
  'lib/hills.js',
  'lib/holidays.js',
  'lib/holidayTable.js',
  'lib/i18n.js',
  'lib/images.js',
  'lib/itineraryCheck.js',
  'lib/itineraryJson.js',
  'lib/itineraryLine.js',
  'lib/itineraryPlaces.js',
  'lib/itineraryQuestion.js',
  'lib/itineraryText.js',
  'lib/itineraryWords.js',
  'lib/joinedProfile.js',
  'lib/layout.js',
  'lib/lineColours.js',
  'lib/lineDiscs.js',
  'lib/lineHeights.js',
  'lib/linePicking.js',
  'lib/lineShape.js',
  'lib/lineStyle.js',
  'lib/lineSvg.js',
  'lib/localDates.js',
  'lib/lookBack.js',
  'lib/lookBackForOthers.js',
  'lib/lookBackWords.js',
  'lib/loopRoads.js',
  'lib/loopSuggestion.js',
  'lib/mapData.js',
  'lib/mapSizes.js',
  'lib/markup.js',
  'lib/navigationLinks.js',
  'lib/nearbyPlaces.js',
  'lib/nightMoves.js',
  'lib/nightPush.js',
  'lib/offlineTrip.js',
  'lib/onThisDay.js',
  'lib/otherRoads.js',
  'lib/packingList.js',
  'lib/pausableTimer.js',
  'lib/pendingActions.js',
  'lib/photoBook.js',
  'lib/photoWaiting.js',
  'lib/pinLayout.js',
  'lib/placeArea.js',
  'lib/placeChain.js',
  'lib/planRides.js',
  'lib/planner.js',
  'lib/plans.js',
  'lib/rainAdvice.js',
  'lib/rainOnRoute.js',
  'lib/rainPictures.js',
  'lib/rainPixels.js',
  'lib/rainRide.js',
  'lib/rainSection.js',
  'lib/records.js',
  'lib/replayTimeline.js',
  'lib/requestLane.js',
  'lib/ridden.js',
  'lib/riddenHalf.js',
  'lib/riddenRoads.js',
  'lib/riddenWay.js',
  'lib/riddenYears.js',
  'lib/riderPace.js',
  'lib/riders.js',
  'lib/roadBook.js',
  'lib/roadMarks.js',
  'lib/roadWords.js',
  'lib/routeQueue.js',
  'lib/routeSection.js',
  'lib/routes.js',
  'lib/ruleForm.js',
  'lib/safeLink.js',
  'lib/sasCache.js',
  'lib/saveQueue.js',
  'lib/search.js',
  'lib/searchDates.js',
  'lib/searchMatch.js',
  'lib/searchText.js',
  'lib/session.js',
  'lib/shapes.js',
  'lib/shareColours.js',
  'lib/shareDiscs.js',
  'lib/shareFigures.js',
  'lib/shareLayout.js',
  'lib/shareGraticule.js',
  'lib/shareLines.js',
  'lib/shareTiles.js',
  'lib/shortcuts.js',
  'lib/sidebarView.js',
  'lib/stats.js',
  'lib/stayForm.js',
  'lib/storyPage.js',
  'lib/sunTimes.js',
  'lib/takeAlongFiles.js',
  'lib/themeChoice.js',
  'lib/todayView.js',
  'lib/tourDetail.js',
  'lib/tourMatching.js',
  'lib/tours.js',
  'lib/trackFiles.js',
  'lib/trackSplit.js',
  'lib/trimMarks.js',
  'lib/tripBlocks.js',
  'lib/tripChanges.js',
  'lib/tripCopies.js',
  'lib/tripCostLines.js',
  'lib/tripCosts.js',
  'lib/tripDayOperations.js',
  'lib/tripDays.js',
  'lib/tripDrafts.js',
  'lib/tripFigures.js',
  'lib/tripFile.js',
  'lib/tripGpx.js',
  'lib/tripHelperOperations.js',
  'lib/tripHelperShape.js',
  'lib/tripHints.js',
  'lib/tripHistory.js',
  'lib/tripHotels.js',
  'lib/tripImport.js',
  'lib/tripLimits.js',
  'lib/tripListRows.js',
  'lib/tripNames.js',
  'lib/tripOperations.js',
  'lib/tripParts.js',
  'lib/tripPicture.js',
  'lib/tripRides.js',
  'lib/tripRoadOperations.js',
  'lib/tripRoutes.js',
  'lib/tripShape.js',
  'lib/tripStayOperations.js',
  'lib/tripStopOperations.js',
  'lib/tripSuggestion.js',
  'lib/tripSummaries.js',
  'lib/tripTurning.js',
  'lib/tripWithoutHome.js',
  'lib/tripWords.js',
  'lib/upload.js',
  'lib/url.js',
  'lib/videoPlan.js',
  'lib/wayInTime.js',
  'lib/weatherHints.js',
  'lib/weatherHours.js',
  'lib/weatherPlaces.js',
  'lib/weatherWords.js',
  'lib/xmlText.js',
  'lib/yearView.js',
  'lib/yearWords.js',
  'lib/zipFile.js',
  'ui/admin.js',
  'ui/adminEntry.js',
  'ui/api.js',
  'ui/archiving.js',
  'ui/auth.js',
  'ui/calendarKept.js',
  'ui/chooseRide.js',
  'ui/clickGuard.js',
  'ui/closureAnswers.js',
  'ui/collectionChoice.js',
  'ui/collectionCreation.js',
  'ui/collectionData.js',
  'ui/collectionDom.js',
  'ui/collectionForms.js',
  'ui/collectionHead.js',
  'ui/collectionHighlights.js',
  'ui/collectionItemRemoval.js',
  'ui/collectionKept.js',
  'ui/collectionList.js',
  'ui/collectionLookBack.js',
  'ui/collectionMap.js',
  'ui/collectionMenu.js',
  'ui/collectionPanel.js',
  'ui/collectionPhotos.js',
  'ui/collectionPicker.js',
  'ui/collectionRemoval.js',
  'ui/collectionRequests.js',
  'ui/collectionRides.js',
  'ui/collectionSaving.js',
  'ui/collectionShare.js',
  'ui/collectionSummaries.js',
  'ui/collectionThumb.js',
  'ui/collectionTourMenu.js',
  'ui/collectionsOfTour.js',
  'ui/collectionsPage.js',
  'ui/confirm.js',
  'ui/connection.js',
  'ui/dayRides.js',
  'ui/dayStory.js',
  'ui/deletedRides.js',
  'ui/deviceList.js',
  'ui/deviceStorage.js',
  'ui/dialogTalk.js',
  'ui/dom.js',
  'ui/draftPlace.js',
  'ui/editForm.js',
  'ui/emergencyCard.js',
  'ui/events.js',
  'ui/everyFrame.js',
  'ui/figureList.js',
  'ui/firstDraft.js',
  'ui/firstDraftDays.js',
  'ui/firstDraftForm.js',
  'ui/foundPins.js',
  'ui/fuelLine.js',
  'ui/gallery.js',
  'ui/heldDocuments.js',
  'ui/helperDom.js',
  'ui/highlightPicker.js',
  'ui/hills.js',
  'ui/holidayNote.js',
  'ui/i18n.js',
  'ui/imageUpload.js',
  'ui/keptDraft.js',
  'ui/keyedList.js',
  'ui/knownRides.js',
  'ui/lastSearches.js',
  'ui/lightbox.js',
  'ui/lineChooser.js',
  'ui/lineDialog.js',
  'ui/lineDisc.js',
  'ui/lineLook.js',
  'ui/linePicker.js',
  'ui/linePointing.js',
  'ui/lineSelection.js',
  'ui/lineStyleStorage.js',
  'ui/listControls.js',
  'ui/listFocus.js',
  'ui/listRow.js',
  'ui/localToday.js',
  'ui/lookBack.js',
  'ui/lookBackData.js',
  'ui/lookBackDom.js',
  'ui/lookBackEntry.js',
  'ui/lookBackToPassOn.js',
  'ui/loopDialog.js',
  'ui/makeDialog.js',
  'ui/map.js',
  'ui/mapExpand.js',
  'ui/mapGrip.js',
  'ui/mapServices.js',
  'ui/markAsRidden.js',
  'ui/matchTours.js',
  'ui/menuSheet.js',
  'ui/menus.js',
  'ui/modal.js',
  'ui/moneyField.js',
  'ui/moveNight.js',
  'ui/navigate.js',
  'ui/needsNetwork.js',
  'ui/newRide.js',
  'ui/newTrip.js',
  'ui/newTripDom.js',
  'ui/newTripMap.js',
  'ui/offlineCopy.js',
  'ui/offlineState.js',
  'ui/offlineStore.js',
  'ui/paceHint.js',
  'ui/panelFrame.js',
  'ui/ownCover.js',
  'ui/panelMenu.js',
  'ui/panelScroll.js',
  'ui/pasteBooking.js',
  'ui/photoBook.js',
  'ui/photoRemoval.js',
  'ui/pins.js',
  'ui/placeField.js',
  'ui/placeMenu.js',
  'ui/placeNames.js',
  'ui/placeSearch.js',
  'ui/places.js',
  'ui/placesOnTheWay.js',
  'ui/planAsDay.js',
  'ui/planAsRide.js',
  'ui/planCard.js',
  'ui/planCardEntry.js',
  'ui/planCardMenu.js',
  'ui/planData.js',
  'ui/planList.js',
  'ui/planRemoval.js',
  'ui/planStoring.js',
  'ui/plannedVsRidden.js',
  'ui/planner.js',
  'ui/plannerEditing.js',
  'ui/plannerEntry.js',
  'ui/plannerLineDrag.js',
  'ui/plannerMap.js',
  'ui/plannerName.js',
  'ui/plannerOrderHint.js',
  'ui/plannerRequests.js',
  'ui/plannerResult.js',
  'ui/plannerReturn.js',
  'ui/plannerSave.js',
  'ui/plannerScroll.js',
  'ui/plannerSearch.js',
  'ui/plannerSelection.js',
  'ui/plannerSettings.js',
  'ui/plannerStopDrag.js',
  'ui/plannerStops.js',
  'ui/plannerUndo.js',
  'ui/popover.js',
  'ui/position.js',
  'ui/profile.js',
  'ui/profileBox.js',
  'ui/profileEntry.js',
  'ui/progressLine.js',
  'ui/pushNight.js',
  'ui/quickNote.js',
  'ui/rainDom.js',
  'ui/rainLayer.js',
  'ui/rainLoading.js',
  'ui/rainMap.js',
  'ui/rainMapEntry.js',
  'ui/recordsBox.js',
  'ui/refusal.js',
  'ui/replay.js',
  'ui/replayMap.js',
  'ui/replayVideo.js',
  'ui/riddenDom.js',
  'ui/rideSearch.js',
  'ui/riddenLayer.js',
  'ui/riddenPlans.js',
  'ui/riddenQuestion.js',
  'ui/riddenTours.js',
  'ui/rideFiles.js',
  'ui/rideHeights.js',
  'ui/rideUpload.js',
  'ui/rider.js',
  'ui/ridesDom.js',
  'ui/roadBands.js',
  'ui/roadBook.js',
  'ui/roadChooser.js',
  'ui/router.js',
  'ui/routes.js',
  'ui/rowDrag.js',
  'ui/rowGestures.js',
  'ui/rowMenu.js',
  'ui/ruleBox.js',
  'ui/ruleDialog.js',
  'ui/saveFile.js',
  'ui/saveStatus.js',
  'ui/screens.js',
  'ui/searchDom.js',
  'ui/searchOutcome.js',
  'ui/searchQuery.js',
  'ui/searchResults.js',
  'ui/searchScreen.js',
  'ui/selectMode.js',
  'ui/selectedPlansMap.js',
  'ui/shareChoices.js',
  'ui/shareDialog.js',
  'ui/sharePicture.js',
  'ui/shareShift.js',
  'ui/shareTiles.js',
  'ui/shareTour.js',
  'ui/shareTrip.js',
  'ui/sharedFile.js',
  'ui/sidebar.js',
  'ui/sidebarTabs.js',
  'ui/signInMemory.js',
  'ui/slideShow.js',
  'ui/sortMenu.js',
  'ui/spaceBar.js',
  'ui/startSession.js',
  'ui/state.js',
  'ui/statsModal.js',
  'ui/stayCompare.js',
  'ui/stayDialog.js',
  'ui/stayDom.js',
  'ui/stayMoves.js',
  'ui/stayNote.js',
  'ui/stopNames.js',
  'ui/storyFile.js',
  'ui/storyText.js',
  'ui/styles.js',
  'ui/suggestionBox.js',
  'ui/takeAlong.js',
  'ui/takeAlongWords.js',
  'ui/takeAlongZip.js',
  'ui/tellSomeone.js',
  'ui/theme.js',
  'ui/thumbnail.js',
  'ui/toast.js',
  'ui/todayDom.js',
  'ui/todayEntry.js',
  'ui/todayHotel.js',
  'ui/todayNext.js',
  'ui/todayPanel.js',
  'ui/todayStops.js',
  'ui/todayWay.js',
  'ui/tourData.js',
  'ui/tourList.js',
  'ui/tourPanel.js',
  'ui/tourRemoval.js',
  'ui/tripChoice.js',
  'ui/tripClosures.js',
  'ui/tripCopies.js',
  'ui/tripCopy.js',
  'ui/tripCosts.js',
  'ui/tripDayActions.js',
  'ui/tripDayAdvice.js',
  'ui/tripDayCard.js',
  'ui/tripDayDetails.js',
  'ui/tripDayFiles.js',
  'ui/tripDaySettings.js',
  'ui/tripDayWeather.js',
  'ui/tripDays.js',
  'ui/tripCoverPicker.js',
  'ui/tripDom.js',
  'ui/tripDrag.js',
  'ui/tripElements.js',
  'ui/tripExport.js',
  'ui/tripForms.js',
  'ui/tripFromGpx.js',
  'ui/tripFromPlans.js',
  'ui/tripFromText.js',
  'ui/tripHead.js',
  'ui/tripHintBox.js',
  'ui/tripIdeas.js',
  'ui/tripKnown.js',
  'ui/tripLineMenu.js',
  'ui/tripList.js',
  'ui/tripLoads.js',
  'ui/tripMaking.js',
  'ui/tripMap.js',
  'ui/tripMenus.js',
  'ui/tripMoves.js',
  'ui/tripNaming.js',
  'ui/tripNews.js',
  'ui/tripNightRow.js',
  'ui/tripNotice.js',
  'ui/tripPanel.js',
  'ui/tripPapers.js',
  'ui/tripPins.js',
  'ui/tripPlaces.js',
  'ui/tripRequests.js',
  'ui/tripRoad.js',
  'ui/tripRoads.js',
  'ui/tripRouteLoading.js',
  'ui/tripRoutes.js',
  'ui/tripPhotos.js',
  'ui/tripScreens.js',
  'ui/tripSelection.js',
  'ui/tripSentences.js',
  'ui/tripStopActions.js',
  'ui/tripStopRow.js',
  'ui/tripStore.js',
  'ui/tripTalk.js',
  'ui/tripTextCheck.js',
  'ui/tripTextPlace.js',
  'ui/tripView.js',
  'ui/tripWeather.js',
  'ui/undoableAction.js',
  'ui/uploadBatch.js',
  'ui/uploadModal.js',
  'ui/uploadRequest.js',
  'ui/uploadedRides.js',
  'ui/videoMaking.js',
  'ui/videoPicture.js',
  'ui/videoSupport.js',
  'ui/waitingDom.js',
  'ui/waitingKept.js',
  'ui/waitingList.js',
  'ui/waitingPhotos.js',
  'ui/weatherData.js',
  'ui/weatherDom.js',
  'ui/yearAgo.js',
  'ui/yearCards.js',
  'ui/yearMonths.js',
  'ui/yearPage.js',
  'locales/de.json',
  'locales/en.json',
  'locales/es.json',
  'locales/fr.json',
  'locales/it.json',
  'locales/nl.json',
  'locales/pt.json',
];

const PAGE_URL = new URL('./', self.location).href;
// config.js is generated per deployment and gitignored, so a dev checkout may lack it.
const OPTIONAL_URL = 'config.js';
// One bar in the mountains sends requests and never brings an answer.
const SLOW_AFTER_MS = 2000;
// The page itself loads first.
const REFRESH_AFTER_MS = 5000;

// What the deploy consists of: each file with a hash of its content (functions/scripts/stamp-release.js).
const RELEASE_URL = 'release.json';
const RELEASE_META = /<meta name="release" content="([^"]+)"/;
const NOT_STAMPED = { release: '', files: {} };
// GitHub Pages refuses an address that asks for too much at once.
const FILES_AT_ONCE = 10;
const HASH_LENGTH = 16;

const isPageUrl = (url) => ['./', 'index.html'].includes(url);

// Only the head has arrived with the response, and the network may go before the rest.
async function inFull(response) {
  await response.clone().arrayBuffer();
  return response;
}

async function hashOf(response) {
  const digest = await crypto.subtle.digest('SHA-256', await response.clone().arrayBuffer());
  const hex = Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0'));
  return hex.join('').slice(0, HASH_LENGTH);
}

/** The release that a page names, '' for one that no deploy has stamped. */
const releaseOf = async (page) => RELEASE_META.exec(await page.clone().text())?.[1] ?? '';

// 'reload' skips the HTTP cache, which could hand back the previous deploy's file.
const fetchAnew = (url) => fetch(new Request(url, { cache: 'reload' }));

async function readRelease() {
  const response = await fetchAnew(RELEASE_URL);
  if (response.status === 404) return NOT_STAMPED;
  if (!response.ok) throw new Error(`${RELEASE_URL} answered ${response.status}`);
  return response.json();
}

/** With its hash known, what the page has just loaded is taken from the HTTP cache without a request. */
async function fetchFile(url, hash) {
  if (hash) {
    const response = await fetch(new Request(url, { cache: 'default' }));
    if (response.ok && (await hashOf(response)) === hash) return response;
  }
  const response = await inFull(await fetchAnew(url));
  if (!response.ok && url !== OPTIONAL_URL) throw new Error(`${url} answered ${response.status}`);
  if (hash && (await hashOf(response)) !== hash) throw new Error(`${url} is of another deploy`);
  return response;
}

async function fetchPage(url, release) {
  const page = await fetchFile(url);
  if (release && (await releaseOf(page)) !== release)
    throw new Error(`${url} is of another deploy`);
  return page;
}

/** A few at a time, and none after the first that fails: a server that refuses one is asked no more. */
async function fetchAll(urls, fetchOne) {
  const waiting = [...urls];
  const files = [];
  const fetchInTurn = async () => {
    while (waiting.length > 0) {
      const url = waiting.shift();
      try {
        files.push({ url, response: await fetchOne(url) });
      } catch (error) {
        waiting.length = 0;
        throw error;
      }
    }
  };
  await Promise.all(Array.from({ length: FILES_AT_ONCE }, fetchInTurn));
  return files;
}

/** The files of the list that differ from the copy, or are not in it. */
async function filesToFetch(cache, { files }) {
  const keptRelease = await cache.match(RELEASE_URL);
  const kept = keptRelease ? (await keptRelease.json()).files : {};
  const isThere = await Promise.all(
    PRECACHE_URLS.map(
      async (url) => files[url] && files[url] === kept[url] && (await cache.match(url)),
    ),
  );
  return PRECACHE_URLS.filter((url, index) => !isPageUrl(url) && !isThere[index]);
}

/** Takes a deploy into the cache as a whole or not at all, so that it never holds files of two. */
async function keepDeploy() {
  const cache = await caches.open(CACHE_NAME);
  const release = await readRelease();
  const pages = await fetchAll(PRECACHE_URLS.filter(isPageUrl), (url) =>
    fetchPage(url, release.release),
  );
  const files = await fetchAll(await filesToFetch(cache, release), (url) =>
    fetchFile(url, release.files[url]),
  );
  // Cut short from here on, the next deploy is loaded whole: nothing says what the copy consists of.
  await cache.delete(RELEASE_URL);
  // The page last: until it is there, the next load finds the cache old and starts again.
  for (const { url, response } of [...files, ...pages]) {
    if (response.ok) await cache.put(url, response);
  }
  if (release.release) await cache.put(RELEASE_URL, new Response(JSON.stringify(release)));
}

self.addEventListener('install', (event) => {
  // The cache may be in use already: the worker before this one has the same.
  event.waitUntil(keepDeploy().then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((names) =>
        Promise.all(
          names
            // The other apps on this origin keep theirs here too.
            .filter((name) => name.startsWith(CACHE_PREFIX) && name !== CACHE_NAME)
            .map((name) => caches.delete(name)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

// Always asks the server (a 304 for an unchanged file): the HTTP cache may mix two deploys' files.
const fetchCurrent = (request) => fetch(request, { cache: 'no-cache' });

// The app at any query, but not the privacy notice, which is a page of its own.
const isAppPage = ({ mode, url }) =>
  mode === 'navigate' && [PAGE_URL, `${PAGE_URL}index.html`].includes(url.split(/[?#]/)[0]);

async function cachedCopy(request) {
  const cache = await caches.open(CACHE_NAME);
  return cache.match(isAppPage(request) ? 'index.html' : request);
}

/** The answer, or a rejection once it is too late for a page that is to be there soon. */
function soon(answer) {
  let timer;
  const isSlow = new Promise((_resolve, reject) => {
    timer = setTimeout(() => reject(new Error('No answer yet')), SLOW_AFTER_MS);
  });
  return Promise.race([answer, isSlow]).finally(() => clearTimeout(timer));
}

// The page loads of the very release that is here, and those that met a file without an answer. Were each
// file to wait for itself, every level of imports would wait again; and what still came would be mixed
// with the files of an older deploy.
const loadsFromCache = new Set();

// GitHub Pages refuses an address for some minutes, with a page of its own; a server may be out of order.
const isRefused = ({ status }) => status === 429 || status >= 500;

/** @param {Request} request @param {{ load: string, ask?: (request: Request) => Promise<Response> }} how */
async function answerFile(request, { load, ask = fetchCurrent }) {
  if (loadsFromCache.has(load)) return (await cachedCopy(request)) ?? ask(request);
  const answer = ask(request);
  const response = await soon(answer).catch(() => undefined);
  if (response && !isRefused(response)) return response;
  const copy = await cachedCopy(request);
  // Nothing is here, so all that is left is the network, however slow.
  if (!copy) return answer;
  answer.catch(() => {});
  loadsFromCache.add(load);
  return copy;
}

const keptPage = async () => (await caches.open(CACHE_NAME)).match('index.html');

/** Whether the copy is exactly the release that this page belongs to. */
async function isKept(page) {
  const release = await releaseOf(page);
  const kept = release && (await keptPage());
  return Boolean(kept) && (await releaseOf(kept)) === release;
}

// Of a page that no deploy has stamped.
const tagOf = (response) =>
  response?.headers.get('ETag') ?? response?.headers.get('Last-Modified') ?? '';

const isAsKept = async (page) =>
  (await releaseOf(page)) ? isKept(page) : tagOf(page) === tagOf(await keptPage());

let isRefreshing = false;

/** After a load that brought another page than the cache holds. */
async function refreshCache(page, load) {
  if (isRefreshing) return;
  isRefreshing = true;
  try {
    if (await isAsKept(page)) return;
    await new Promise((resolve) => setTimeout(resolve, REFRESH_AFTER_MS));
    if (loadsFromCache.has(load)) return;
    // A new worker, of a deploy with other files, fills the same cache.
    if (self.registration.installing || (await isAsKept(page))) return;
    await keepDeploy();
  } catch (error) {
    console.warn(error); // a file is missing, or the network has gone: the cache stays the older deploy's
  } finally {
    isRefreshing = false;
  }
}

async function answerPage(event) {
  const { request, resultingClientId: load } = event;
  // In full, as it is read here.
  const ask = async (wanted) => inFull(await fetchCurrent(wanted));
  const page = await answerFile(request, { load, ask });
  if (!page.ok || loadsFromCache.has(load)) return page;
  // One question for the page tells that all the other files are here.
  if (await isKept(page)) loadsFromCache.add(load);
  else event.waitUntil(refreshCache(page.clone(), load));
  return page;
}

// A GPX file from another app's share sheet (manifest.webmanifest, share_target). Any website can send
// such a form too, so the file only waits for the page, which only shows it in the upload dialog.
const SHARED_CACHE = 'bikebuddy-shared-file';
const SHARE_URL = `${PAGE_URL}?shared-file`;
const MAX_SHARED_BYTES = 10 * 1024 * 1024;

async function sharedFiles(request) {
  try {
    return (await request.formData()).getAll('gpx');
  } catch {
    return []; // not such a form
  }
}

async function takeSharedFile(request) {
  const [file, ...others] = await sharedFiles(request);
  const isOneFile = file instanceof File && others.length === 0;
  if (!isOneFile || file.size > MAX_SHARED_BYTES) return Response.redirect(PAGE_URL, 303);
  const cache = await caches.open(SHARED_CACHE);
  const headers = { 'X-File-Name': encodeURIComponent(file.name) };
  await cache.put('shared-file', new Response(file, { headers }));
  return Response.redirect(`${PAGE_URL}#shared-file`, 303);
}

// GitHub Pages' ten minutes would let this tab run old modules, unasked, with the next deploy's page.
function askedForAgain(response) {
  // A new response would lose where a redirect led, and must not have the body of a 204.
  if (response.status !== 200 || response.redirected) return response;
  const { body, status, statusText } = response;
  const headers = new Headers(response.headers);
  headers.set('Cache-Control', 'no-cache');
  return new Response(body, { status, statusText, headers });
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method === 'POST' && request.mode === 'navigate' && request.url === SHARE_URL) {
    event.respondWith(takeSharedFile(request));
    return;
  }
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return; // map tiles: network only, never cached
  // The API is same-origin behind Static Web Apps; its responses are never served from cache.
  if (url.pathname.startsWith('/api/')) return;

  const load = event.resultingClientId || event.clientId;
  const answer = isAppPage(request) ? answerPage(event) : answerFile(request, { load });
  event.respondWith(answer.then(askedForAgain));
});
