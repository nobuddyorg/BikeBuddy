// @ts-check

/**
 * A menu at a button or at a spot on the map: below it, above it where that has no room, and in any
 * case whole.
 *
 * @param {{
 *   anchor: { top: number, right: number, bottom: number },
 *   menu: { width: number, height: number },
 *   viewport: { width: number, height: number },
 *   offset: number, margin: number,
 * }} place
 */
export function menuPlace({ anchor, menu, viewport, offset, margin }) {
  const below = anchor.bottom + offset;
  const fitsBelow = below + menu.height + margin <= viewport.height;
  const top = fitsBelow ? below : anchor.top - offset - menu.height;
  return {
    top: Math.max(margin, top),
    left: Math.max(margin, Math.min(anchor.right, viewport.width - margin) - menu.width),
  };
}

// A dialog's first focusable is its close button; focus starts on the control after it.
export function initialFocusIndex(focusableCount) {
  return focusableCount > 1 ? 1 : 0;
}

// Names what the button does next: the expanded phone map closes, the desktop one restores panels.
export function mapExpandControl({ expanded, mobile }) {
  if (!expanded) return { icon: 'expand', labelKey: 'map.expandAria' };
  return { icon: 'collapse', labelKey: mobile ? 'map.closeAria' : 'map.restoreTitle' };
}
