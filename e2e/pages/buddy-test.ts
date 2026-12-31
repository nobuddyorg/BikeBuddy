import test, { expect, Page } from '@playwright/test';
import { expectNoAxeViolations } from '../axe';
import { coverageEnabled, coverageReport, type Suite } from '../coverage';
import { initMainPage } from './main-page';
import { initTourList } from './tour-list';
import { initDetailPanel } from './detail-panel';
import { initMapView } from './map-view';
import { initMenuSheet } from './menu-sheet';
import { initPlaces } from './places';
import { initPlanCard } from './plan-card';
import { initPlanList } from './plan-list';
import { initCollectionList } from './collection-list';
import { initCollectionPanel } from './collection-panel';
import { initCollectionDialogs } from './collection-dialogs';
import { initCollectionRule } from './collection-rule';
import { initTripList } from './trip-list';
import { initTripPanel } from './trip-panel';
import { initTripDay, initTripNight } from './trip-day';
import { initThisDevice } from './this-device';
import { initTripRides } from './trip-rides';
import { initTripWeather } from './trip-weather';
import { initTodayView } from './today-view';
import { initLookBack } from './look-back';
import { initTripMap } from './trip-map';
import { initClosedRoad } from './closed-road';
import { initRainMap } from './rain-map';
import { initMoveNight } from './move-night';
import { initFirstDraft } from './first-draft';
import { initOnTheWay } from './on-the-way';
import { initTripLists } from './trip-lists';
import { initTripIdeas } from './trip-ideas';
import { initStayDialog } from './stay-dialog';
import { initTripImport } from './trip-import';
import { initTripExport } from './trip-export';
import { initLineChooser } from './line-chooser';
import { initSearchScreen } from './search-screen';
import { initShareDialog } from './share-dialog';
import { initSidebarTabs } from './sidebar-tabs';
import { initRoadNote } from './road-note';
import { initRoutePlanner } from './route-planner';
import { initUploadModal } from './upload-modal';
import { initProfileModal } from './profile-modal';
import { initEditModal } from './edit-modal';
import { initHelpModal } from './help-modal';
import { initStatsModal } from './stats-modal';
import { initConfirmModal } from './confirm-modal';
import { initLightbox } from './lightbox';
import { initPrivacyPage } from './privacy-page';
import { initAdminPage } from './admin-page';
import { initRefusalModal } from './refusal-modal';
import { initRiddenDialogs } from './ridden-dialogs';

// A transparent 1x1 PNG: map tiles never leave the machine.
const BLANK_TILE = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+M8AAAMBAQDJ/pLvAAAAAElFTkSuQmCC',
  'base64',
);

/** The free services a rider's own browser asks; a test that reached one would use up their patience. */
const REAL_SERVICES =
  /^https:\/\/(api\.open-meteo\.com|maps\.dwd\.de|(www|maps)\.google\.com|maps\.app\.goo\.gl|maps\.apple\.com|www\.openstreetmap\.org)\//;

// Lazy getters: only the page objects a test actually touches get constructed.
function createPageTree(page: Page) {
  return {
    // WCAG 2.x A/AA scan of the page as it is now (e2e/axe.ts).
    a11y: {
      check: (context: string) => expectNoAxeViolations(page, context),
    },
    get main() {
      return initMainPage(page);
    },
    get list() {
      return initTourList(page);
    },
    get detail() {
      return initDetailPanel(page);
    },
    get map() {
      return initMapView(page);
    },
    get menuSheet() {
      return initMenuSheet(page);
    },
    get tabs() {
      return initSidebarTabs(page);
    },
    get places() {
      return initPlaces(page);
    },
    get search() {
      return initSearchScreen(page);
    },
    get plans() {
      return initPlanList(page);
    },
    get planCard() {
      return initPlanCard(page);
    },
    get collections() {
      return initCollectionList(page);
    },
    get collection() {
      return initCollectionPanel(page);
    },
    get collectionRule() {
      return initCollectionRule(page);
    },
    get trips() {
      return initTripList(page);
    },
    get trip() {
      return initTripPanel(page);
    },
    tripDay: (number: number) => initTripDay(page, number),
    tripNight: (number: number) => initTripNight(page, number),
    get device() {
      return initThisDevice(page);
    },
    get tripRides() {
      return initTripRides(page);
    },
    get tripWeather() {
      return initTripWeather(page);
    },
    get today() {
      return initTodayView(page);
    },
    get lookBack() {
      return initLookBack(page);
    },
    get tripMap() {
      return initTripMap(page);
    },
    get closedRoad() {
      return initClosedRoad(page);
    },
    get rainMap() {
      return initRainMap(page);
    },
    get roadNote() {
      return initRoadNote(page);
    },
    get moveNight() {
      return initMoveNight(page);
    },
    get firstDraft() {
      return initFirstDraft(page);
    },
    get onTheWay() {
      return initOnTheWay(page);
    },
    get tripLists() {
      return initTripLists(page);
    },
    get tripIdeas() {
      return initTripIdeas(page);
    },
    get stay() {
      return initStayDialog(page);
    },
    get tripImport() {
      return initTripImport(page);
    },
    get tripExport() {
      return initTripExport(page);
    },
    get lineChooser() {
      return initLineChooser(page);
    },
    get planner() {
      return initRoutePlanner(page);
    },
    get privacy() {
      return initPrivacyPage(page);
    },
    get admin() {
      return initAdminPage(page);
    },
    get modal() {
      return {
        get upload() {
          return initUploadModal(page);
        },
        get profile() {
          return initProfileModal(page);
        },
        get edit() {
          return initEditModal(page);
        },
        get help() {
          return initHelpModal(page);
        },
        get stats() {
          return initStatsModal(page);
        },
        get collection() {
          return initCollectionDialogs(page);
        },
        get share() {
          return initShareDialog(page);
        },
        get confirm() {
          return initConfirmModal(page);
        },
        get refusal() {
          return initRefusalModal(page);
        },
        get ridden() {
          return initRiddenDialogs(page);
        },
        get lightbox() {
          return initLightbox(page);
        },
      };
    },
  };
}

// `on(page)` is the entry into the page-object tree, e.g. on(page).list.row(name).do.tap().
interface BuddyFixtures {
  on: typeof createPageTree;
  /** Console errors a test causes on purpose (e.g. a mocked 500), matched against text and URL. */
  allowedConsoleErrors: { matching: RegExp[] };
  jsCoverage: void;
  offlineBasemap: void;
  noRealServices: void;
  failOnPageErrors: void;
}

export const buddyTest = test.extend<BuddyFixtures>({
  on: async ({}, use) => {
    await use((page: Page) => createPageTree(page));
  },
  allowedConsoleErrors: [{ matching: [] }, { option: true }],
  // Automatic: every test's page adds its V8 JS coverage when E2E_COVERAGE=1 (coverage.ts).
  jsCoverage: [
    async ({ page }, use) => {
      if (!coverageEnabled()) return use();
      await page.coverage.startJSCoverage({ resetOnNavigation: false });
      await use();
      const entries = await page.coverage.stopJSCoverage();
      await coverageReport((process.env.E2E_SUITE as Suite) ?? 'static').add(entries);
    },
    { auto: true },
  ],
  offlineBasemap: [
    async ({ page }, use) => {
      // Of the whole context: a test may open a second tab.
      await page.context().route('https://tile.openstreetmap.org/**', (route) =>
        route.fulfill({
          status: 200,
          contentType: 'image/png',
          // The picture to share loads its tiles with crossOrigin, or its canvas would be tainted.
          headers: { 'access-control-allow-origin': '*' },
          body: BLANK_TILE,
        }),
      );
      await use();
    },
    { auto: true },
  ],
  // What a test does not mock itself (fixtures/weather-test.ts, fixtures/road-test.ts) is stopped here, and the test fails.
  noRealServices: [
    async ({ page }, use) => {
      const reached: string[] = [];
      await page.context().route(REAL_SERVICES, (route) => {
        reached.push(route.request().url());
        return route.abort();
      });
      await use();
      expect(reached, 'requests to a real service').toEqual([]);
    },
    { auto: true },
  ],
  // A rejected background request or an uncaught exception fails the test, even when its assertions pass.
  failOnPageErrors: [
    async ({ page, allowedConsoleErrors }, use) => {
      const unexpected: string[] = [];
      page.on('pageerror', (error) => unexpected.push(`uncaught: ${error.message}`));
      page.on('console', (message) => {
        if (message.type() !== 'error') return;
        const text = `${message.text()} ${message.location().url}`;
        if (allowedConsoleErrors.matching.some((allowed) => allowed.test(text))) return;
        unexpected.push(`console.error: ${text}`);
      });
      await use();
      expect(unexpected, 'unexpected errors in the page').toEqual([]);
    },
    { auto: true },
  ],
});
