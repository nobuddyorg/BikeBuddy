import { expect, Locator, Page } from '@playwright/test';
import { initPlaces } from './places';
import { initProfileModal } from './profile-modal';
import { initStatsModal } from './stats-modal';
import { initTourList } from './tour-list';
import { dropGpxOn, initUploadModal } from './upload-modal';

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
    openStats(): Promise<void>;
    logout(): Promise<void>;
    toggleSidebar(): Promise<void>;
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
    /** The page and each panel, to where no head that stays covers half of what is below it. */
    scrollToTop(): Promise<void>;
    /** Lets go of a GPX file over the page, beside any field for it. */
    dropGpx(name: string): Promise<void>;
    /** How far the page is scrolled down, in pixels. */
    scrolledBy(): Promise<number>;
    /** Uploads through the modal; returns once the new tour is open. */
    uploadGpx(upload: { name: string; gpx: string }): Promise<void>;
  };
  /** Raw locators. */
  locators: {
    /** The way to one's own page: there for whoever is signed in, while nothing covers it. */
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
      signIn: Locator;
    };
    /** In the sign-in prompt: the instructions for a copy of one's own. */
    legalLink: Locator;
    hostingLink: Locator;
    buttons: {
      login: Locator;
      profile: Locator;
      help: Locator;
      stats: Locator;
      mapExpand: Locator;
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
    userMenu: page.locator('#btn-profile'),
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
      signIn: page.locator('#link-privacy-signin'),
    },
    legalLink: page.locator('#link-legal-signin'),
    hostingLink: page.locator('#link-hosting-signin'),
    buttons: {
      // One of them alone at any time: the planner covers the other.
      login: page.locator(
        '.app-layout:not(.planning) #btn-login-sidebar, .planning #btn-login-planner',
      ),
      profile: page.locator('#btn-profile'),
      help: page.locator('#btn-help'),
      stats: page.locator('#btn-stats'),
      mapExpand: page.locator('#btn-map-expand'),
    },
  };

  // Its first opening may have to load it, and a file can be put into a dialog that is not there yet.
  const openUpload = async () => {
    await initPlaces(page).do.start('upload');
    await expect(initUploadModal(page)()).toBeVisible();
  };

  const interactions = {
    openUpload,
    openProfile: async () => {
      await locators.buttons.profile.click();
      await expect(initProfileModal(page)()).toBeVisible();
    },
    openHelp: async () => {
      const { help, profile } = locators.buttons;
      const beforeSigningIn = page.locator('#btn-help-signin');
      // The page may still be finding out whether somebody is signed in, which hides one of them.
      await expect(async () => {
        await help.or(beforeSigningIn).or(profile).filter({ visible: true }).first().waitFor();
        if (await beforeSigningIn.isVisible()) await beforeSigningIn.click({ timeout: 1000 });
        else if (await help.isVisible()) await help.click({ timeout: 1000 });
        else {
          // On a phone it is under You.
          await profile.click({ timeout: 1000 });
          await page.locator('#btn-help-profile').click();
        }
      }).toPass();
    },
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
    scrollToTop: () =>
      page.evaluate(() => {
        for (const element of document.querySelectorAll('*')) element.scrollTop = 0;
      }),
    dropGpx: async (name: string) => dropGpxOn(locators.sidebar, name),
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
