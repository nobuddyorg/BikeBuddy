import { Download, Locator, Page } from '@playwright/test';

interface LookBack {
  /** Points to self (what an open trip shows of its ridden days). */
  (): Locator;
  /** The row of the day with this name in the story of a trip. */
  day(name: string): {
    (): Locator;
    write: Locator;
    written: Locator;
    pictures: Locator;
    /** In the place of the text while it is changed. */
    field: { text: Locator; save: Locator; cancel: Locator };
  };
  /** High-level interactions. */
  do: {
    /** From the plan of a trip to what was ridden of it, and back. */
    show(): Promise<void>;
    showPlan(): Promise<void>;
    /** Takes all files along; resolves with the ZIP file. */
    takeZip(): Promise<Download>;
  };
  /** Raw locators; what is not of a trip alone is in the open panel, whether trip, collection or year. */
  locators: {
    dates: Locator;
    figures: Locator;
    description: Locator;
    /** Also what could not be loaded. */
    status: Locator;
    /** The days of a trip as buttons, which select them. */
    days: Locator;
    rests: Locator;
    records: Locator;
    /** A band for each ridden day or ride, which selects it. */
    heights: { root: Locator; chart: Locator; bands: Locator; text: Locator; status: Locator };
    buttons: {
      show: Locator;
      showPlan: Locator;
      /** The cover, which starts the slide show. */
      slideShow: Locator;
      replay: Locator;
      /** Asks what is to be shared; where nothing was ridden, it opens the picture. */
      takeAlong: Locator;
    };
    /** The bar over the map. */
    replay: {
      root: Locator;
      text: Locator;
      place: Locator;
      play: Locator;
      close: Locator;
      /** What is read out while it plays. */
      status: Locator;
      /** The one on the map that it stands still for. */
      picture: Locator;
      /** Those of the whole day, where nothing moves. */
      pictures: Locator;
    };
    takeAlong: {
      root: Locator;
      picture: Locator;
      video: Locator;
      book: Locator;
      page: Locator;
      zip: Locator;
      close: Locator;
    };
    /** The dialog behind each entry of "Take along". */
    make: {
      root: Locator;
      content: Locator;
      /** Of a video. */
      square: Locator;
      hideHome: Locator;
      homeRadius: Locator;
      hint: Locator;
      submit: Locator;
      progress: Locator;
      cancel: Locator;
      error: Locator;
      status: Locator;
      /** Saves the file that waits for a tap, or hands it to an app where the browser can. */
      handOver: Locator;
      close: Locator;
    };
    /** What is printed. */
    book: { pages: Locator; photos: Locator };
    year: {
      root: Locator;
      title: Locator;
      figures: Locator;
      compared: Locator;
      /** One bar for each, with the distance in words. */
      months: Locator;
      /** Names the ride that is selected on the map, and opens it. */
      ride: Locator;
      none: Locator;
      close: Locator;
    };
  };
}

export function initLookBack(page: Page): LookBack {
  const root = page.locator('#trip-look-back');
  const buttons = {
    show: page.locator('#btn-trip-look-back'),
    showPlan: page.locator('#btn-trip-plan'),
    slideShow: page.locator('#btn-slide-show'),
    replay: page.locator('#btn-replay'),
    takeAlong: page.locator('#btn-take-along'),
  };
  const locators = {
    dates: page.locator('#trip-look-back-dates'),
    figures: page.locator('#trip-look-back-figures'),
    description: page.locator('#trip-look-back-description'),
    status: page.locator('#trip-look-back-status'),
    days: root.getByTestId('story-day'),
    rests: root.getByTestId('story-rest'),
    records: page.getByTestId('record'),
    heights: {
      root: page.locator('#heights'),
      chart: page.locator('#heights-chart'),
      bands: page.getByTestId('heights-band'),
      text: page.locator('#heights-text'),
      status: page.locator('#heights-status'),
    },
    buttons,
    replay: {
      root: page.locator('#replay'),
      text: page.locator('#replay-text'),
      place: page.locator('#replay-place'),
      play: page.locator('#btn-replay-play'),
      close: page.locator('#btn-close-replay'),
      status: page.locator('#replay-status'),
      picture: page.locator('.replay-photo img'),
      pictures: page.locator('#replay-pictures img'),
    },
    takeAlong: {
      root: page.locator('#take-along-modal'),
      picture: page.locator('#btn-take-picture'),
      video: page.locator('#btn-take-video'),
      book: page.locator('#btn-take-book'),
      page: page.locator('#btn-take-page'),
      zip: page.locator('#btn-take-zip'),
      close: page.locator('#btn-close-take-along'),
    },
    make: {
      root: page.locator('#make-modal'),
      content: page.locator('#make-content'),
      square: page.locator('#make-form').getByRole('radio', { name: 'Square' }),
      hideHome: page.locator('#make-hide-home'),
      homeRadius: page.locator('#make-home-radius'),
      hint: page.locator('#make-home-hint'),
      submit: page.locator('#btn-make'),
      progress: page.locator('#make-progress-text'),
      cancel: page.locator('#btn-cancel-make'),
      error: page.locator('#make-error'),
      status: page.locator('#make-status'),
      handOver: page.locator('#make-files').getByRole('button'),
      close: page.locator('#btn-close-make'),
    },
    book: {
      pages: page.locator('#photo-book').getByTestId('book-page'),
      photos: page.locator('#photo-book').getByTestId('book-photo'),
    },
    year: {
      root: page.locator('#year-panel'),
      title: page.locator('#year-title'),
      figures: page.locator('#year-figures'),
      compared: page.locator('#year-compared'),
      months: page.locator('#year-month-list').getByRole('listitem'),
      ride: page.locator('#btn-year-ride'),
      none: page.locator('#year-none'),
      close: page.locator('#btn-close-year'),
    },
  };
  const day = (name: string) => {
    const row = root
      .getByRole('listitem')
      .filter({ has: page.getByTestId('story-day').filter({ hasText: name }) });
    return Object.assign(() => row.getByTestId('story-day'), {
      write: row.getByTestId('story-write'),
      written: row.getByTestId('story-written'),
      pictures: row.getByTestId('story-picture'),
      field: {
        text: row.getByTestId('story-field'),
        save: row.getByTestId('story-save'),
        cancel: row.getByTestId('story-cancel'),
      },
    });
  };
  const interactions = {
    show: () => buttons.show.click(),
    showPlan: () => buttons.showPlan.click(),
    takeZip: async () => {
      await buttons.takeAlong.click();
      await locators.takeAlong.zip.click();
      const download = page.waitForEvent('download');
      await locators.make.submit.click();
      return download;
    },
  };
  return Object.assign(() => root, { day, do: interactions, locators });
}
