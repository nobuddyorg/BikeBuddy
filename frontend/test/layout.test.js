import { describe, it, expect } from 'vitest';
import { initialFocusIndex, mapExpandControl, menuPlace } from '../src/lib/layout.js';

describe('menuPlace', () => {
  const place = (anchor, viewport = {}) =>
    menuPlace({
      anchor: { top: 100, left: 256, right: 300, bottom: 144, ...anchor },
      menu: { width: 200, height: 250 },
      viewport: { width: 390, height: 600, ...viewport },
      offset: 6,
      margin: 16,
    });

  it('is below its button, their right edges in line', () => {
    expect(place({})).toEqual({ top: 150, left: 100 });
  });

  it('is above it where the window ends', () => {
    expect(place({ top: 284, bottom: 328 }).top).toBe(334);
    expect(place({ top: 340, bottom: 384 }).top).toBe(84);
    expect(place({ top: 285, bottom: 329 }).top).toBe(29);
  });

  it('stays whole at every edge', () => {
    expect(place({ right: 100 }).left).toBe(16);
    expect(place({ right: 385 }).left).toBe(174);
  });

  describe('with room neither below nor above', () => {
    const wide = { width: 522, height: 500 };

    it('is at the right of its button', () => {
      expect(place({ top: 210, bottom: 254 }, wide)).toEqual({ top: 210, left: 306 });
      expect(place({ top: 271, bottom: 315 }, wide)).toEqual({ top: 234, left: 306 });
      // Just enough above, and just enough below.
      expect(place({ top: 272, bottom: 316 }, wide)).toEqual({ top: 16, left: 100 });
      expect(place({ top: 184, bottom: 228 }, wide)).toEqual({ top: 234, left: 100 });
    });

    it('is at the left of it where the window ends', () => {
      expect(place({ top: 210, bottom: 254 }, { ...wide, width: 521 })).toEqual({
        top: 210,
        left: 50,
      });
    });

    it('stays whole where the window is too small for both', () => {
      expect(place({ top: 100, bottom: 144, left: 100, right: 144 }, { height: 280 })).toEqual({
        top: 16,
        left: 150,
      });
      expect(
        place({ top: 100, bottom: 144, left: 100, right: 144 }, { width: 300, height: 260 }),
      ).toEqual({ top: 16, left: 16 });
    });
  });
});

describe('initialFocusIndex', () => {
  it('skips the close button when there is another control', () => {
    expect(initialFocusIndex(3)).toBe(1);
    expect(initialFocusIndex(2)).toBe(1);
  });

  it('takes the only control, or the dialog itself', () => {
    expect(initialFocusIndex(1)).toBe(0);
    expect(initialFocusIndex(0)).toBe(0);
  });
});

describe('mapExpandControl', () => {
  it('offers to expand a collapsed map', () => {
    for (const mobile of [true, false]) {
      expect(mapExpandControl({ expanded: false, mobile })).toEqual({
        icon: 'expand',
        labelKey: 'map.expandAria',
      });
    }
  });

  it('offers to close the full-screen phone map', () => {
    expect(mapExpandControl({ expanded: true, mobile: true })).toEqual({
      icon: 'collapse',
      labelKey: 'map.closeAria',
    });
  });

  it('offers to restore the desktop panels', () => {
    expect(mapExpandControl({ expanded: true, mobile: false })).toEqual({
      icon: 'collapse',
      labelKey: 'map.restoreTitle',
    });
  });
});
