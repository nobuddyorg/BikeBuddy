import { Locator, Page } from '@playwright/test';
import { initPanelMenu } from './panel-menu';

// Locator.setInputFiles' own type: one value, or a homogeneous array — never a mixed array.
type FileInputArg = Parameters<Locator['setInputFiles']>[0];

interface DetailPanel {
  /** Points to self (the open tour's panel). */
  (): Locator;
  /** High-level interactions. */
  do: {
    openMenu(): Promise<void>;
    openEdit(): Promise<void>;
    downloadGpx(): Promise<void>;
    /** Opens the picture to share. */
    share(): Promise<void>;
    /** Opens the question into which collection. */
    collect(): Promise<void>;
    deleteTour(): Promise<void>;
    close(): Promise<void>;
    addPhotos(files: FileInputArg): Promise<void>;
    deletePhoto(index: number): Promise<void>;
    openPhoto(index: number): Promise<void>;
    retryPhoto(): Promise<void>;
    dismissPhotoError(): Promise<void>;
    /** Loads the track and the photos once more. */
    retryLoad(): Promise<void>;
    /** Turns the mouse wheel over the panel and waits for the page to apply the scroll. */
    scrollWithWheel(deltaY: number): Promise<void>;
  };
  /** Raw locators. */
  locators: {
    name: Locator;
    description: Locator;
    date: Locator;
    /** In the panel of a tour whose track and photos could not be loaded. */
    loadError: Locator;
    stats: {
      distance: Locator;
      elevationGain: Locator;
      duration: Locator;
      averageSpeed: Locator;
      movingTime: Locator;
      elevationLoss: Locator;
      minElevation: Locator;
      maxElevation: Locator;
    };
    /** What can be done with the tour, in the menu of its head. */
    buttons: {
      menu: Locator;
      edit: Locator;
      downloadGpx: Locator;
      delete: Locator;
      close: Locator;
    };
    photos: {
      /** Points to all that is about photos. */
      section: Locator;
      input: Locator;
      /** Beside the title, for a finger. */
      add: Locator;
      /** Where photos are dropped, and a button to choose them. */
      dropzone: Locator;
      thumbnails: Locator;
      /** The buttons around the thumbnails, which open the lightbox. */
      openers: Locator;
      pendingTiles: Locator;
      errorTiles: Locator;
      retryButtons: Locator;
      dismissButtons: Locator;
      /** Why photos were not added, below the photos. */
      error: Locator;
      /** Offered once the space is used up: the instructions for a copy of one's own. */
      hostingLink: Locator;
      deleteButtons: Locator;
    };
  };
}

export function initDetailPanel(page: Page): DetailPanel {
  const root = page.locator('#detail-panel');
  const grid = page.locator('#tour-image-grid');
  const locators = {
    name: page.locator('#detail-name'),
    description: page.locator('#detail-description'),
    date: page.locator('#detail-date'),
    loadError: page.locator('#detail-load-error'),
    stats: {
      distance: page.locator('#detail-distance'),
      elevationGain: page.locator('#detail-elevation-gain'),
      duration: page.locator('#detail-duration'),
      averageSpeed: page.locator('#detail-avg-speed'),
      movingTime: page.locator('#detail-moving-time'),
      elevationLoss: page.locator('#detail-elevation-loss'),
      minElevation: page.locator('#detail-min-elevation'),
      maxElevation: page.locator('#detail-max-elevation'),
    },
    buttons: {
      menu: page.locator('#btn-tour-menu'),
      edit: page.locator('#btn-edit-tour'),
      downloadGpx: page.locator('#btn-download-gpx'),
      delete: page.locator('#btn-delete-tour'),
      close: page.locator('#btn-close-detail'),
    },
    photos: {
      section: page.locator('#tour-images'),
      input: page.locator('#image-file'),
      add: page.locator('#btn-add-photos'),
      dropzone: page.locator('#image-dropzone'),
      thumbnails: grid.getByTestId('image-thumb'),
      openers: grid.getByTestId('image-open'),
      pendingTiles: grid.getByTestId('image-tile-pending'),
      errorTiles: grid.getByTestId('image-tile-error'),
      retryButtons: grid.getByTestId('image-tile-retry'),
      dismissButtons: grid.getByTestId('image-tile-dismiss'),
      error: page.locator('#image-error'),
      hostingLink: page.locator('#link-hosting-photos'),
      deleteButtons: grid.getByTestId('image-delete'),
    },
  };
  const menu = initPanelMenu(locators.buttons.menu);
  const interactions = {
    openMenu: menu.open,
    openEdit: async () => menu.choose(locators.buttons.edit),
    downloadGpx: async () => menu.choose(locators.buttons.downloadGpx),
    share: async () => menu.choose(page.locator('#btn-share-tour')),
    collect: async () => menu.choose(page.locator('#btn-collect-tour')),
    deleteTour: async () => menu.choose(locators.buttons.delete),
    close: async () => locators.buttons.close.click(),
    addPhotos: async (files: FileInputArg) => locators.photos.input.setInputFiles(files),
    deletePhoto: async (index: number) => locators.photos.deleteButtons.nth(index).click(),
    openPhoto: async (index: number) => locators.photos.thumbnails.nth(index).click(),
    retryPhoto: async () => locators.photos.retryButtons.first().click(),
    dismissPhotoError: async () => locators.photos.dismissButtons.first().click(),
    retryLoad: async () => page.locator('#btn-retry-detail').click(),
    scrollWithWheel: async (deltaY: number) => {
      await root.hover();
      await page.mouse.wheel(0, deltaY);
      // mouse.wheel returns before the scroll lands; two frames let it apply.
      await page.evaluate(
        () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))),
      );
    },
  };
  return Object.assign(() => root, { locators, do: interactions });
}
