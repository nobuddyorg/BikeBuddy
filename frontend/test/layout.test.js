import { describe, it, expect } from 'vitest';
import {
  centeredLeft,
  initialFocusIndex,
  mapExpandControl,
  mapExpandTransition,
  menuPlace,
  menuTop,
} from '../src/lib/layout.js';

describe('centeredLeft', () => {
  it('centres the element on its container', () => {
    expect(
      centeredLeft({ containerLeft: 100, containerWidth: 400, elementWidth: 200, minimumLeft: 16 }),
    ).toBe(200);
  });

  it('never goes past the minimum', () => {
    expect(
      centeredLeft({ containerLeft: 0, containerWidth: 200, elementWidth: 300, minimumLeft: 16 }),
    ).toBe(16);
  });
});

describe('menuTop', () => {
  const menu = { buttonBottom: 100, offset: 6, menuHeight: 200, edgeMargin: 16 };

  it('places the menu below its button', () => {
    expect(menuTop({ ...menu, viewportHeight: 800 })).toBe(106);
  });

  it('moves it up as far as a low window needs, clear of the edge', () => {
    expect(menuTop({ ...menu, viewportHeight: 300 })).toBe(84);
  });
});

describe('menuPlace', () => {
  const place = (anchor) =>
    menuPlace({
      anchor: { top: 100, right: 300, bottom: 144, ...anchor },
      menu: { width: 200, height: 250 },
      viewport: { top: 50, width: 390, height: 600 },
      offset: 6,
      margin: 16,
    });

  it('is below its button, their right edges in line', () => {
    expect(place({})).toEqual({ top: 150, left: 100 });
  });

  it('is above it where the window ends', () => {
    expect(place({ top: 284, bottom: 328 }).top).toBe(334);
    expect(place({ top: 340, bottom: 384 }).top).toBe(84);
    expect(place({ top: 285, bottom: 329 }).top).toBe(66);
  });

  it('stays whole at every edge', () => {
    expect(place({ right: 100 }).left).toBe(16);
    expect(place({ right: 385 }).left).toBe(174);
    expect(place({ top: 270, bottom: 400 }).top).toBe(66);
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

describe('mapExpandTransition', () => {
  it('leaves the panels and the map button hidden while expanded', () => {
    expect(mapExpandTransition({ expanded: true, tourOpen: true, mobile: true })).toEqual({
      intoDetail: false,
      showFab: false,
    });
    expect(mapExpandTransition({ expanded: true, tourOpen: false, mobile: true })).toEqual({
      intoDetail: false,
      showFab: false,
    });
  });

  it('collapses into the preview of the open tour on a phone alone', () => {
    expect(mapExpandTransition({ expanded: false, tourOpen: true, mobile: true })).toEqual({
      intoDetail: true,
      showFab: false,
    });
    expect(mapExpandTransition({ expanded: false, tourOpen: true, mobile: false })).toEqual({
      intoDetail: false,
      showFab: false,
    });
  });

  it('collapses back to the list, showing the map button', () => {
    expect(mapExpandTransition({ expanded: false, tourOpen: false, mobile: true })).toEqual({
      intoDetail: false,
      showFab: true,
    });
  });

  it('collapses back to an open collection, which needs no map button', () => {
    const collection = { expanded: false, tourOpen: false, collectionOpen: true, mobile: true };
    expect(mapExpandTransition(collection)).toEqual({ intoDetail: false, showFab: false });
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
