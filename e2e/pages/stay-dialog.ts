import { Locator, Page } from '@playwright/test';
import { initTripNight } from './trip-day';

interface StayDialog {
  /** Points to self (the details of a hotel). */
  (): Locator;
  /** High-level interactions. */
  do: {
    /** Opens it from the night at this place in the list, counted from 1. */
    open(night: number): Promise<void>;
    showMore(): Promise<void>;
    /** Pastes a booking text and has it read. */
    readBooking(text: string): Promise<void>;
    save(): Promise<void>;
    close(): Promise<void>;
  };
  /** Raw locators. */
  locators: {
    title: Locator;
    /** The night it is about. */
    about: Locator;
    status: Locator;
    bookedFrom: Locator;
    bookedNights: Locator;
    /** Whether the booking suits the nights of the trip. */
    bookingFit: Locator;
    checkInFrom: Locator;
    checkInUntil: Locator;
    /** Whether one arrives in time. */
    arrival: Locator;
    phone: Locator;
    website: Locator;
    openWebsite: Locator;
    price: Locator;
    currency: Locator;
    note: Locator;
    name: Locator;
    address: Locator;
    checkOutUntil: Locator;
    alternatives: Locator;
    /** Unfolds what is asked for less often. */
    more: Locator;
    /** What is said above Save when a draft was kept. */
    unsaved: Locator;
    /** Where one starts in the morning, if not from the hotel. */
    morning: {
      place: Locator;
      field: Locator;
      places: Locator;
      remove: Locator;
    };
    buttons: {
      paste: Locator;
      move: Locator;
      take: Locator;
      compare: Locator;
      addAlternative: Locator;
      remove: Locator;
      save: Locator;
    };
    paste: {
      dialog: Locator;
      text: Locator;
      read: Locator;
      status: Locator;
      /** What was found, each with its box. */
      details: Locator;
      take: Locator;
      close: Locator;
    };
    compare: {
      dialog: Locator;
      choices: Locator;
      close: Locator;
    };
  };
}

export function initStayDialog(page: Page): StayDialog {
  const root = page.locator('#stay-modal');
  const pasteDialog = page.locator('#paste-booking-modal');
  const compareDialog = page.locator('#stay-compare-modal');
  const locators = {
    title: page.locator('#stay-title'),
    about: page.locator('#stay-about'),
    status: page.locator('#stay-status'),
    bookedFrom: page.locator('#stay-booked-from'),
    bookedNights: page.locator('#stay-booked-nights'),
    bookingFit: page.locator('#stay-booking-fit'),
    checkInFrom: page.locator('#stay-check-in-from'),
    checkInUntil: page.locator('#stay-check-in-until'),
    arrival: page.locator('#stay-arrival'),
    phone: page.locator('#stay-phone'),
    website: page.locator('#stay-website'),
    openWebsite: page.locator('#stay-open-website'),
    price: page.locator('#stay-price'),
    currency: page.locator('#stay-currency'),
    note: page.locator('#stay-note'),
    name: page.locator('#stay-name'),
    address: page.locator('#stay-address'),
    checkOutUntil: page.locator('#stay-check-out-until'),
    more: page.locator('#stay-more > summary'),
    alternatives: page.locator('#stay-alternative-names'),
    unsaved: page.locator('#stay-unsaved'),
    morning: {
      place: page.locator('#stay-wake-up-place'),
      field: root.getByTestId('place-input'),
      places: root.getByTestId('planner-place'),
      remove: page.locator('#btn-remove-wake-up'),
    },
    buttons: {
      paste: page.locator('#btn-paste-booking'),
      move: page.locator('#btn-move-this-night'),
      take: page.locator('#btn-take-stay'),
      compare: page.locator('#btn-compare-stays'),
      addAlternative: page.locator('#btn-add-alternative'),
      remove: page.locator('#btn-remove-stay'),
      save: page.locator('#btn-save-stay'),
    },
    paste: {
      dialog: pasteDialog,
      text: page.locator('#paste-booking-text'),
      read: page.locator('#btn-read-booking'),
      status: page.locator('#paste-booking-status'),
      details: pasteDialog.getByTestId('booking-detail'),
      take: page.locator('#btn-take-booking'),
      close: page.locator('#btn-close-paste-booking'),
    },
    compare: {
      dialog: compareDialog,
      choices: compareDialog.getByTestId('stay-choice'),
      close: page.locator('#btn-close-stay-compare'),
    },
  };
  const interactions = {
    open: async (number: number) => {
      const night = initTripNight(page, number);
      if (!(await night.locators.details.isVisible())) await night.locators.hotel.click();
      await night.locators.details.click();
    },
    showMore: () => locators.more.click(),
    readBooking: async (text: string) => {
      await locators.buttons.paste.click();
      await locators.paste.text.fill(text);
      await locators.paste.read.click();
    },
    save: () => locators.buttons.save.click(),
    close: () => page.locator('#btn-close-stay').click(),
  };
  return Object.assign(() => root, { do: interactions, locators });
}
