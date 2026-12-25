'use strict';

// Every file is fetched network-first, so a deploy needs no bump; a new name only drops the old cache.
const CACHE_PREFIX = 'bikebuddy-shell-';
const CACHE_NAME = `${CACHE_PREFIX}v18`;

const PRECACHE_URLS = [
  './',
  'index.html',
  'app.js',
  'config.js',
  'css/base.css',
  'css/tours-and-map.css',
  'css/panels.css',
  'css/planner.css',
  'css/planner-stops.css',
  'css/planner-view.css',
  'css/plans.css',
  'css/collections.css',
  'css/collection-tours.css',
  'css/collection-dialogs.css',
  'css/line-selection.css',
  'css/share.css',
  'css/profile.css',
  'css/admin.css',
  'css/photos.css',
  'css/feedback.css',
  'css/responsive.css',
  'css/language-and-utilities.css',
  'icons.svg',
  'manifest.webmanifest',
  'favicon.png',
  'logo.svg',
  'icon-192.png',
  'icon-512.png',
  'icon-512-maskable.png',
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
  'lib/authConfig.js',
  'lib/authFlow.js',
  'lib/batchUpload.js',
  'lib/bookingContact.js',
  'lib/bookingDates.js',
  'lib/bookingFit.js',
  'lib/bookingNights.js',
  'lib/bookingText.js',
  'lib/bookingTimes.js',
  'lib/bookingWords.js',
  'lib/calendarFile.js',
  'lib/collections.js',
  'lib/collectionSummaries.js',
  'lib/collectionUndo.js',
  'lib/collectionView.js',
  'lib/concurrency.js',
  'lib/dayLoad.js',
  'lib/daySchedule.js',
  'lib/debounce.js',
  'lib/detour.js',
  'lib/earthDistance.js',
  'lib/files.js',
  'lib/foldText.js',
  'lib/format.js',
  'lib/gestures.js',
  'lib/gpxText.js',
  'lib/hideHome.js',
  'lib/i18n.js',
  'lib/images.js',
  'lib/itineraryJson.js',
  'lib/itineraryLine.js',
  'lib/itineraryPlaces.js',
  'lib/itineraryQuestion.js',
  'lib/itineraryText.js',
  'lib/itineraryWords.js',
  'lib/layout.js',
  'lib/lineColours.js',
  'lib/lineDiscs.js',
  'lib/lineHeights.js',
  'lib/linePicking.js',
  'lib/lineShape.js',
  'lib/lineStyle.js',
  'lib/localDates.js',
  'lib/mapData.js',
  'lib/pausableTimer.js',
  'lib/pendingActions.js',
  'lib/markup.js',
  'lib/pinLayout.js',
  'lib/placeChain.js',
  'lib/planner.js',
  'lib/plans.js',
  'lib/riders.js',
  'lib/routeQueue.js',
  'lib/routeSection.js',
  'lib/routes.js',
  'lib/safeLink.js',
  'lib/sasCache.js',
  'lib/saveQueue.js',
  'lib/session.js',
  'lib/shareColours.js',
  'lib/shareDiscs.js',
  'lib/shareFigures.js',
  'lib/shareLayout.js',
  'lib/shareLines.js',
  'lib/shortcuts.js',
  'lib/sidebarView.js',
  'lib/stats.js',
  'lib/sunTimes.js',
  'lib/tourDetail.js',
  'lib/tours.js',
  'lib/trackSplit.js',
  'lib/trimMarks.js',
  'lib/tripBlocks.js',
  'lib/tripChanges.js',
  'lib/tripCopies.js',
  'lib/tripDayOperations.js',
  'lib/tripDays.js',
  'lib/tripFigures.js',
  'lib/tripFile.js',
  'lib/tripGpx.js',
  'lib/tripHints.js',
  'lib/tripHistory.js',
  'lib/tripImport.js',
  'lib/tripLimits.js',
  'lib/tripNames.js',
  'lib/tripOperations.js',
  'lib/tripParts.js',
  'lib/tripRides.js',
  'lib/tripRoutes.js',
  'lib/tripShape.js',
  'lib/tripStayOperations.js',
  'lib/tripStopOperations.js',
  'lib/tripSummaries.js',
  'lib/tripTurning.js',
  'lib/tripWithoutHome.js',
  'lib/tripWords.js',
  'lib/upload.js',
  'lib/url.js',
  'lib/xmlText.js',
  'ui/admin.js',
  'ui/adminEntry.js',
  'ui/api.js',
  'ui/auth.js',
  'ui/clickGuard.js',
  'ui/collectionData.js',
  'ui/collectionDom.js',
  'ui/collectionForms.js',
  'ui/collectionHead.js',
  'ui/collectionHighlights.js',
  'ui/collectionKept.js',
  'ui/collectionList.js',
  'ui/collectionMap.js',
  'ui/collectionMenu.js',
  'ui/collectionPanel.js',
  'ui/collectionPhotos.js',
  'ui/collectionPicker.js',
  'ui/collectionRequests.js',
  'ui/collectionRides.js',
  'ui/collectionRows.js',
  'ui/collectionSaving.js',
  'ui/collectionsOfTour.js',
  'ui/collectionSummaries.js',
  'ui/collectionThumb.js',
  'ui/collectionTourMenu.js',
  'ui/confirm.js',
  'ui/dom.js',
  'ui/events.js',
  'ui/gallery.js',
  'ui/heldDocuments.js',
  'ui/highlightPicker.js',
  'ui/i18n.js',
  'ui/imageUpload.js',
  'ui/keptDraft.js',
  'ui/lightbox.js',
  'ui/lineChooser.js',
  'ui/lineDisc.js',
  'ui/linePicker.js',
  'ui/lineSelection.js',
  'ui/lineStyleStorage.js',
  'ui/listControls.js',
  'ui/listRow.js',
  'ui/map.js',
  'ui/mapExpand.js',
  'ui/menus.js',
  'ui/modal.js',
  'ui/panelFrame.js',
  'ui/photoRemoval.js',
  'ui/pins.js',
  'ui/popover.js',
  'ui/placeMenu.js',
  'ui/planData.js',
  'ui/planList.js',
  'ui/planRemoval.js',
  'ui/planStoring.js',
  'ui/planner.js',
  'ui/plannerEditing.js',
  'ui/plannerEntry.js',
  'ui/plannerMap.js',
  'ui/plannerName.js',
  'ui/plannerRequests.js',
  'ui/plannerResult.js',
  'ui/plannerSave.js',
  'ui/plannerScroll.js',
  'ui/plannerSearch.js',
  'ui/plannerSelection.js',
  'ui/plannerSettings.js',
  'ui/plannerStopDrag.js',
  'ui/plannerStops.js',
  'ui/plannerUndo.js',
  'ui/profile.js',
  'ui/profileEntry.js',
  'ui/refusal.js',
  'ui/router.js',
  'ui/routes.js',
  'ui/screens.js',
  'ui/rowDrag.js',
  'ui/saveFile.js',
  'ui/selectMode.js',
  'ui/shareChoices.js',
  'ui/shareDialog.js',
  'ui/sharePicture.js',
  'ui/shareShift.js',
  'ui/shareTour.js',
  'ui/sidebar.js',
  'ui/sidebarTabs.js',
  'ui/signInMemory.js',
  'ui/spaceBar.js',
  'ui/state.js',
  'ui/stopNames.js',
  'ui/statsModal.js',
  'ui/styles.js',
  'ui/toast.js',
  'ui/tourData.js',
  'ui/rowGestures.js',
  'ui/saveStatus.js',
  'ui/tourList.js',
  'ui/tourPanel.js',
  'ui/tourRemoval.js',
  'ui/tripRequests.js',
  'ui/tripStore.js',
  'ui/undoableAction.js',
  'ui/uploadBatch.js',
  'ui/uploadModal.js',
  'ui/uploadRequest.js',
  'locales/de.json',
  'locales/en.json',
  'locales/es.json',
  'locales/fr.json',
  'locales/it.json',
  'locales/nl.json',
  'locales/pt.json',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) =>
        Promise.all(
          PRECACHE_URLS.map((url) => {
            // 'reload' skips the HTTP cache, which could hand back the previous deploy's file.
            const added = cache.add(new Request(url, { cache: 'reload' }));
            // config.js is generated per deployment and gitignored, so a dev checkout may lack it.
            return url === 'config.js' ? added.catch(() => {}) : added;
          }),
        ),
      )
      .then(() => self.skipWaiting()),
  );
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

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return; // map tiles: network only, never cached
  // The API is same-origin behind Static Web Apps; its responses are never served from cache.
  if (url.pathname.startsWith('/api/')) return;

  if (request.mode === 'navigate') {
    event.respondWith(
      fetchCurrent(request).catch(() =>
        caches.match('index.html').then((cached) => cached || caches.match('./')),
      ),
    );
    return;
  }

  // Network-first, so the page and its modules come from one deploy; the cache is the offline copy.
  event.respondWith(
    fetchCurrent(request).then(
      (response) => {
        if (response.ok) {
          const copy = response.clone();
          event.waitUntil(caches.open(CACHE_NAME).then((cache) => cache.put(request, copy)));
        }
        return response;
      },
      (networkError) =>
        caches.match(request).then((cached) => cached || Promise.reject(networkError)),
    ),
  );
});
