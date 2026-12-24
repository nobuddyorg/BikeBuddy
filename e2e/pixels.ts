import type { Locator } from '@playwright/test';
import { boxOf } from './geometry';

/** WCAG relative luminance (0 black, 1 white) of what is painted across the element's middle, and `margin` px beside it. */
export async function luminancesAcross(locator: Locator, { margin }: { margin: number }) {
  const page = locator.page();
  await locator.scrollIntoViewIfNeeded();
  const box = await boxOf(locator);
  const clip = {
    x: box.x - margin,
    y: box.y + box.height / 2,
    width: box.width + 2 * margin,
    height: 1,
  };
  const png = await page.screenshot({ clip, animations: 'disabled' });
  return page.evaluate(
    async (bytes) => {
      const image = await createImageBitmap(new Blob([new Uint8Array(bytes)]));
      const canvas = new OffscreenCanvas(image.width, 1).getContext('2d');
      if (!canvas) throw new Error('no 2d canvas');
      canvas.drawImage(image, 0, 0);
      const { data } = canvas.getImageData(0, 0, image.width, 1);
      const linear = (index: number) => {
        const channel = data[index] / 255;
        return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
      };
      return Array.from(
        { length: image.width },
        (_, x) => 0.2126 * linear(4 * x) + 0.7152 * linear(4 * x + 1) + 0.0722 * linear(4 * x + 2),
      );
    },
    [...png],
  );
}

/** WCAG contrast ratio of two luminances. */
export const contrastOf = (one: number, other: number) =>
  (Math.max(one, other) + 0.05) / (Math.min(one, other) + 0.05);
