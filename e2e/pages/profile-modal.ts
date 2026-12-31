import { Locator, Page } from '@playwright/test';
import { cardOf } from './dialog-card';

interface ProfileModal {
  /** Points to self (the modal dialog). */
  (): Locator;
  /** High-level interactions. */
  do: {
    setName(name: string): Promise<void>;
    saveName(): Promise<void>;
    /** Picks a language by its locale (e.g. 'de'). */
    switchLanguage(code: string): Promise<void>;
    exportData(): Promise<void>;
    openAdminPage(): Promise<void>;
    logout(): Promise<void>;
    deleteAccount(): Promise<void>;
    openDeleteAccount(): Promise<void>;
    /** Types the confirmation phrase into the open delete-account dialog and confirms. */
    confirmDeleteAccount(): Promise<void>;
    openLanguageMenu(): Promise<void>;
    /** Picks a theme setting ('system', 'light' or 'dark') through its label. */
    chooseTheme(choice: 'system' | 'light' | 'dark'): Promise<void>;
    close(): Promise<void>;
  };
  /** Raw locators. */
  locators: {
    /** The visible part inside the dimmed overlay, which it fills on a phone. */
    card: Locator;
    title: Locator;
    /** The initials of the rider. */
    avatar: Locator;
    email: Locator;
    since: Locator;
    /** How much of the rider's space is used. */
    space: Locator;
    nameInput: Locator;
    nameError: Locator;
    /** Opens the privacy notice in a new tab. */
    privacyLink: Locator;
    legalLink: Locator;
    lang: {
      button: Locator;
      menu: Locator;
      option(code: string): Locator;
    };
    theme: {
      /** The label of one choice ('system', 'light', 'dark'); a tap on it chooses. */
      option(choice: 'system' | 'light' | 'dark'): Locator;
      /** The radio of one choice, for reading its state and for the keyboard. */
      radio(choice: 'system' | 'light' | 'dark'): Locator;
    };
    buttons: {
      saveName: Locator;
      /** The admin page, for the admin only. */
      admin: Locator;
      logout: Locator;
      exportData: Locator;
      deleteAccount: Locator;
      close: Locator;
    };
    deleteAccountModal: {
      root: Locator;
      /** The dialog's visible card inside the dimmed overlay. */
      card: Locator;
      /** Says what is deleted. */
      warning: Locator;
      /** Names the phrase to type. */
      label: Locator;
      input: Locator;
      confirm: Locator;
      close: Locator;
    };
  };
}

export function initProfileModal(page: Page): ProfileModal {
  const root = page.locator('#profile-modal');
  const locators = {
    card: cardOf(page.locator('#profile-modal')),
    title: page.locator('#profile-modal-title'),
    avatar: page.locator('#profile-avatar'),
    email: page.locator('#profile-email'),
    since: page.locator('#profile-since'),
    space: page.locator('#profile-space-used'),
    nameInput: page.locator('#profile-name-input'),
    nameError: page.locator('#profile-name-error'),
    privacyLink: page.locator('#link-privacy-profile'),
    legalLink: page.locator('#link-legal-profile'),
    lang: {
      button: page.locator('#btn-lang'),
      menu: page.locator('#lang-menu'),
      option: (code: string) => page.locator(`#lang-menu [data-value="${code}"]`),
    },
    theme: {
      option: (choice: 'system' | 'light' | 'dark') =>
        page.locator(`#theme-chooser label:has(input[value="${choice}"])`),
      radio: (choice: 'system' | 'light' | 'dark') =>
        page.locator(`#theme-chooser input[value="${choice}"]`),
    },
    buttons: {
      saveName: page.locator('#btn-save-profile-name'),
      admin: page.locator('#btn-admin'),
      logout: page.locator('#btn-logout'),
      exportData: page.locator('#btn-export-data'),
      deleteAccount: page.locator('#btn-delete-account'),
      close: page.locator('#btn-close-profile'),
    },
    deleteAccountModal: {
      root: page.locator('#delete-account-modal'),
      card: cardOf(page.locator('#delete-account-modal')),
      warning: page.locator('#delete-account-modal p'),
      label: page.locator('#delete-account-hint'),
      input: page.locator('#delete-account-input'),
      confirm: page.locator('#btn-delete-account-confirm'),
      close: page.locator('#btn-close-delete-account'),
    },
  };
  const interactions = {
    setName: async (name: string) => locators.nameInput.fill(name),
    saveName: async () => locators.buttons.saveName.click(),
    switchLanguage: async (code: string) => {
      await locators.lang.button.click();
      await locators.lang.option(code).click();
    },
    exportData: async () => locators.buttons.exportData.click(),
    openAdminPage: async () => locators.buttons.admin.click(),
    logout: async () => locators.buttons.logout.click(),
    deleteAccount: async () => {
      await locators.buttons.deleteAccount.click();
      await interactions.confirmDeleteAccount();
    },
    confirmDeleteAccount: async () => {
      await locators.deleteAccountModal.input.fill('DELETE');
      await locators.deleteAccountModal.confirm.click();
    },
    openDeleteAccount: async () => locators.buttons.deleteAccount.click(),
    openLanguageMenu: async () => locators.lang.button.click(),
    chooseTheme: async (choice: 'system' | 'light' | 'dark') =>
      locators.theme.option(choice).click(),
    close: async () => locators.buttons.close.click(),
  };
  return Object.assign(() => root, { locators, do: interactions });
}
