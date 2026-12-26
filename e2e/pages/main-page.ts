import { expect, Locator, Page } from '@playwright/test';
import { initProfileModal } from './profile-modal';
import { initStatsModal } from './stats-modal';
import { initTourList } from './tour-list';
import { initUploadModal } from './upload-modal';

interface MainPage {
  /** Points to self (the document body, whose palette follows the colour scheme). */
  (): Locator;
  /** High-level interactions. */
  do: {
    openUpload(): Promise<void>;
    openProfile(): Promise<void>;
    openHelp(): Promise<void>;
    /** Clicks the logo, which loads the app anew. */
    reloadByLogo(): Promise<void>;
    /** Through whichever stats button the layout shows (header or tour list). */
    openStats(): Promise<void>;
    logout(): Promise<void>;
    toggleSidebar(): Promise<void>;
    openMobileMap(): Promise<void>;
    /** Clears what this browser remembers (language, sign-out), as a second device would lack it. */
    forgetLocalSettings(): Promise<void>;
    /** Clicks Undo on the newest toast that offers it. */
    undo(): Promise<void>;
    /** Closes the newest toast through its own close button. */
    dismissToast(): Promise<void>;
    /** Plays the browser hiding the page (tab switch, app switcher), then bringing it back. */
    hidePage(): Promise<void>;
    showPage(): Promise<void>;
    /** Turns the mouse wheel over the page and waits for it to apply the scroll. */
    scrollWithWheel(deltaY: number): Promise<void>;
    /** How far the page is scrolled down, in pixels. */
    scrolledBy(): Promise<number>;
    /** Uploads through the modal; returns once the new tour is open. */
    uploadGpx(upload: { name: string; gpx: string }): Promise<void>;
  };
  /** Raw locators. */
  locators: {
    userMenu: Locator;
    authPrompt: Locator;
    /** The signed-out pitch's heading: what BikeBuddy is. */
    authPitchTitle: Locator;
    /** The signed-out prompt's language choice. */
    signedOutLanguage: Locator;
    /** Error toasts (role=alert) currently shown. */
    alerts: Locator;
    /** Action buttons (Undo) on the toasts currently shown. */
    toastActions: Locator;
    /** Tells a screen reader which keys press Undo. */
    undoHint: Locator;
    /** Every toast currently shown, newest last. */
    toasts: Locator;
    /** The close buttons of the toasts currently shown. */
    toastCloseButtons: Locator;
    sidebar: Locator;
    sidebarTitle: Locator;
    /** Links to the privacy notice (#542), each opening it in a new tab. */
    privacyLinks: {
      header: Locator;
      signIn: Locator;
    };
    /** In the sign-in prompt: the instructions for a copy of one's own. */
    legalLink: Locator;
    hostingLink: Locator;
    buttons: {
      login: Locator;
      /** Sign In in the signed-out prompt, below the header's. */
      promptLogin: Locator;
      upload: Locator;
      profile: Locator;
      help: Locator;
      stats: Locator;
      mapExpand: Locator;
      mobileMapFab: Locator;
    };
  };
}

// Headless Chromium never hides a page by itself, so the page's own state and event are played.
const setVisibility = (page: Page, visibility: 'hidden' | 'visible') =>
  page.evaluate((state) => {
    Object.defineProperty(document, 'visibilityState', { value: state, configurable: true });
    document.dispatchEvent(new Event('visibilitychange'));
  }, visibility);

export function initMainPage(page: Page): MainPage {
  const root = page.locator('body');
  const locators = {
    userMenu: page.locator('#user-menu'),
    authPrompt: page.locator('#auth-prompt'),
    authPitchTitle: page.locator('#auth-prompt h2'),
    signedOutLanguage: page.locator('#signed-out-language'),
    alerts: page.locator('#toasts').getByRole('alert'),
    toastActions: page.locator('#toasts').getByTestId('toast-action'),
    undoHint: page.locator('#toasts').getByTestId('toast-hint'),
    toasts: page.locator('#toasts > *'),
    toastCloseButtons: page.locator('#toasts').getByTestId('toast-close'),
    sidebar: page.locator('#sidebar'),
    sidebarTitle: page.locator('#sidebar-title'),
    privacyLinks: {
      header: page.locator('#link-privacy-header'),
      signIn: page.locator('#link-privacy-signin'),
    },
    legalLink: page.locator('#link-legal-signin'),
    hostingLink: page.locator('#link-hosting-signin'),
    buttons: {
      login: page.locator('#btn-login'),
      promptLogin: page.locator('#btn-login-sidebar'),
      upload: page.locator('#btn-upload'),
      profile: page.locator('#btn-profile'),
      help: page.locator('#btn-help'),
      stats: page.locator('#btn-stats'),
      mapExpand: page.locator('#btn-map-expand'),
      mobileMapFab: page.locator('#btn-mobile-map-fab'),
    },
  };

  // Its first opening may have to load it, and a file can be put into a dialog that is not there yet.
  const openUpload = async () => {
    await locators.buttons.upload.click();
    await expect(initUploadModal(page)()).toBeVisible();
  };

  const interactions = {
    openUpload,
    openProfile: async () => {
      await locators.buttons.profile.click();
      await expect(initProfileModal(page)()).toBeVisible();
    },
    openHelp: async () => locators.buttons.help.click(),
    reloadByLogo: async () => page.locator('#btn-brand-reload').click(),
    openStats: async () => {
      await locators.buttons.stats.click();
      await expect(initStatsModal(page)()).toBeVisible();
    },
    // Sign Out lives inside the profile modal.
    logout: async () => {
      await locators.buttons.profile.click();
      await initProfileModal(page).do.logout();
    },
    toggleSidebar: async () => locators.buttons.mapExpand.click(),
    openMobileMap: async () => locators.buttons.mobileMapFab.click(),
    forgetLocalSettings: async () => page.evaluate(() => localStorage.clear()),
    undo: async () => locators.toastActions.last().click(),
    dismissToast: async () => locators.toastCloseButtons.last().click(),
    hidePage: async () => setVisibility(page, 'hidden'),
    showPage: async () => setVisibility(page, 'visible'),
    scrollWithWheel: async (deltaY: number) => {
      await locators.sidebar.hover();
      await page.mouse.wheel(0, deltaY);
      // mouse.wheel returns before the scroll lands; two frames let it apply.
      await page.evaluate(
        () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))),
      );
    },
    scrolledBy: async () => page.evaluate(() => window.scrollY),
    uploadGpx: async ({ name, gpx }: { name: string; gpx: string }) => {
      await openUpload();
      const upload = initUploadModal(page);
      await upload.do.setName(name);
      await upload.do.pickFile({
        name: 'ride.gpx',
        mimeType: 'application/gpx+xml',
        buffer: Buffer.from(gpx),
      });
      await upload.do.submit();
      await expect(initTourList(page).row(name).locators.content).toHaveAttribute(
        'aria-current',
        'true',
      );
    },
  };

  return Object.assign(() => root, { locators, do: interactions });
}
