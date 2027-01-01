import { Locator, Page } from '@playwright/test';
import { initPanelMenu } from './panel-menu';

type Format = 'story' | 'post' | 'square';

/** A place on the picture, in its own pixels. */
export interface PicturePoint {
  x: number;
  y: number;
}

interface ShareDialog {
  /** Points to self (the modal dialog). */
  (): Locator;
  /** The radio button of a format. */
  format(format: Format): Locator;
  /** The checkbox of a figure, by its text. */
  figure(name: string): Locator;
  /** High-level interactions. */
  do: {
    /** From the panel of the open tour. */
    openForTour(): Promise<void>;
    chooseFormat(format: Format): Promise<void>;
    /** "No photo" is number 0. */
    choosePhoto(index: number): Promise<void>;
    chooseRadius(kilometres: 1 | 2 | 5 | 10): Promise<void>;
    showHome(): Promise<void>;
    hideMap(): Promise<void>;
    submit(): Promise<void>;
    close(): Promise<void>;
  };
  /** What is on the canvas now. */
  picture: {
    size(): Promise<{ width: number; height: number }>;
    /** The corners of all that is drawn in the colour of a single tour's line. */
    lineBox(): Promise<{ left: number; right: number; top: number; bottom: number }>;
    /** How many pixels around a place are not the plain ground. */
    drawnAround(centre: PicturePoint, radius: number): Promise<number>;
    /** How many pixels around a place are the line of the ride itself: the map's tiles lie under
     * everything, so only these tell where the rider has been. */
    linePixelsAround(centre: PicturePoint, radius: number): Promise<number>;
    /** How many pixels are the grid that is drawn where no map lies. */
    mapGround(): Promise<number>;
    /** Red, green and blue of one pixel. */
    colourAt(place: PicturePoint): Promise<number[]>;
    /** The whole picture, to compare it with another. */
    content(): Promise<string>;
  };
  /** Raw locators. */
  locators: {
    /** The canvas the picture is drawn on. */
    preview: Locator;
    /** "No photo" first, then a radio button for each photo. */
    photos: Locator;
    /** A checkbox for each figure. */
    figures: Locator;
    hideHome: Locator;
    hideMap: Locator;
    hideHomeHint: Locator;
    homeRadius: Locator;
    status: Locator;
    error: Locator;
    buttons: {
      /** "Share", or "Save" where the browser shares no files. */
      submit: Locator;
      close: Locator;
      /** "Picture to share" in the panel of a tour. */
      openForTour: Locator;
    };
  };
}

const LINE_COLOUR = [0x60, 0xa5, 0xfa];
const GROUND_COLOUR = [0x1e, 0x29, 0x3b];
/** What the grid is drawn in over the plain ground, at its alpha. */
const DRAWN_COLOURS = [[0x52, 0x5d, 0x6d]];

export function initShareDialog(page: Page): ShareDialog {
  const root = page.locator('#share-modal');
  const locators = {
    preview: page.locator('#share-preview'),
    photos: page.locator('#share-photos').getByRole('radio'),
    figures: page.locator('#share-figures').getByRole('checkbox'),
    hideHome: page.locator('#share-hide-home'),
    hideMap: page.locator('#share-hide-map'),
    hideHomeHint: page.locator('#share-home-hint'),
    homeRadius: page.locator('#share-home-radius'),
    status: page.locator('#share-status'),
    error: page.locator('#share-error'),
    buttons: {
      submit: page.locator('#btn-share'),
      close: page.locator('#btn-close-share'),
      openForTour: page.locator('#btn-share-tour'),
    },
  };
  const format = (value: Format) => page.locator(`input[name="share-format"][value="${value}"]`);
  const figure = (name: string) =>
    page.locator('#share-figures').getByRole('checkbox', { name, exact: true });

  const interactions = {
    openForTour: async () =>
      initPanelMenu(page.locator('#btn-tour-menu')).choose(locators.buttons.openForTour),
    chooseFormat: async (value: Format) => format(value).check(),
    choosePhoto: async (index: number) => locators.photos.nth(index).check(),
    chooseRadius: async (kilometres: number) => {
      await locators.homeRadius.selectOption(String(kilometres));
    },
    showHome: async () => locators.hideHome.uncheck(),
    hideMap: async () => locators.hideMap.check(),
    submit: async () => locators.buttons.submit.click(),
    close: async () => locators.buttons.close.click(),
  };

  const picture = {
    size: async () =>
      locators.preview.evaluate((canvas: HTMLCanvasElement) => ({
        width: canvas.width,
        height: canvas.height,
      })),
    lineBox: async () =>
      locators.preview.evaluate((canvas: HTMLCanvasElement, [red, green, blue]) => {
        const { width, height } = canvas;
        const { data } = canvas.getContext('2d')!.getImageData(0, 0, width, height);
        const box = { left: Infinity, right: -Infinity, top: Infinity, bottom: -Infinity };
        for (let at = 0; at < data.length; at += 4) {
          if (data[at] !== red || data[at + 1] !== green || data[at + 2] !== blue) continue;
          const x = (at / 4) % width;
          const y = Math.floor(at / 4 / width);
          box.left = Math.min(box.left, x);
          box.right = Math.max(box.right, x);
          box.top = Math.min(box.top, y);
          box.bottom = Math.max(box.bottom, y);
        }
        return box;
      }, LINE_COLOUR),
    drawnAround: async (centre: PicturePoint, radius: number) =>
      locators.preview.evaluate(
        (canvas: HTMLCanvasElement, { centre: { x, y }, radius, ground: [red, green, blue] }) => {
          const side = 2 * radius + 1;
          const left = Math.round(x) - radius;
          const top = Math.round(y) - radius;
          const { data } = canvas.getContext('2d')!.getImageData(left, top, side, side);
          return Array.from({ length: side * side }, (_, index) => index).filter((index) => {
            const isGround =
              data[4 * index] === red &&
              data[4 * index + 1] === green &&
              data[4 * index + 2] === blue;
            const fromCentre = Math.hypot(
              (index % side) - radius,
              Math.floor(index / side) - radius,
            );
            return fromCentre <= radius && !isGround;
          }).length;
        },
        { centre, radius, ground: GROUND_COLOUR },
      ),
    linePixelsAround: async (centre: PicturePoint, radius: number) =>
      locators.preview.evaluate(
        (canvas: HTMLCanvasElement, { centre: { x, y }, radius, line: [red, green, blue] }) => {
          const side = 2 * radius + 1;
          const left = Math.round(x) - radius;
          const top = Math.round(y) - radius;
          const { data } = canvas.getContext('2d')!.getImageData(left, top, side, side);
          return Array.from({ length: side * side }, (_, index) => index).filter((index) => {
            const isLine =
              data[4 * index] === red &&
              data[4 * index + 1] === green &&
              data[4 * index + 2] === blue;
            const fromCentre = Math.hypot(
              (index % side) - radius,
              Math.floor(index / side) - radius,
            );
            return fromCentre <= radius && isLine;
          }).length;
        },
        { centre, radius, line: LINE_COLOUR },
      ),
    mapGround: async () =>
      locators.preview.evaluate(
        (canvas: HTMLCanvasElement, { ground, drawn }: { ground: number[]; drawn: number[][] }) => {
          const { width, height } = canvas;
          const { data } = canvas.getContext('2d')!.getImageData(0, 0, width, height);
          // Every blend the anti-aliasing leaves, a twentieth of the way from the ground up.
          const shades = drawn.flatMap(([red, green, blue]) =>
            Array.from({ length: 20 }, (_, step) => {
              const over = (channel: number, at: number) =>
                Math.round(channel * ((step + 1) / 20) + ground[at] * (1 - (step + 1) / 20));
              return [over(red, 0), over(green, 1), over(blue, 2)];
            }),
          );
          let count = 0;
          for (let at = 0; at < data.length; at += 4) {
            if (
              shades.some(
                ([red, green, blue]) =>
                  Math.abs(data[at] - red) <= 2 &&
                  Math.abs(data[at + 1] - green) <= 2 &&
                  Math.abs(data[at + 2] - blue) <= 2,
              )
            ) {
              count++;
              if (count > 999) return count;
            }
          }
          return count;
        },
        { ground: GROUND_COLOUR, drawn: DRAWN_COLOURS },
      ),
    colourAt: async ({ x, y }: PicturePoint) =>
      locators.preview.evaluate(
        (canvas: HTMLCanvasElement, place) => [
          ...canvas
            .getContext('2d')!
            .getImageData(Math.round(place.x), Math.round(place.y), 1, 1)
            .data.slice(0, 3),
        ],
        { x, y },
      ),
    content: async () =>
      locators.preview.evaluate((canvas: HTMLCanvasElement) => canvas.toDataURL()),
  };
  return Object.assign(() => root, { format, figure, do: interactions, picture, locators });
}
