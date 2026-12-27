// @ts-check

/**
 * A menu at a button or at a spot on the map: below it, above it where that has no room, beside it
 * where that has none either, as the second click of a double click must not choose. In any case whole.
 *
 * @param {{
 *   anchor: { top: number, left: number, right: number, bottom: number },
 *   menu: { width: number, height: number },
 *   viewport: { width: number, height: number },
 *   offset: number, margin: number,
 * }} place
 */
export function menuPlace({ anchor, menu, viewport, offset, margin }) {
  const below = anchor.bottom + offset;
  const above = anchor.top - offset - menu.height;
  const lowest = viewport.height - margin - menu.height;
  const furthest = viewport.width - margin - menu.width;
  if (below > lowest && above < margin) {
    const beside = anchor.right + offset;
    const left = beside <= furthest ? beside : anchor.left - offset - menu.width;
    return {
      top: Math.max(margin, Math.min(anchor.top, lowest)),
      left: Math.max(margin, left),
    };
  }
  return {
    top: below <= lowest ? below : above,
    left: Math.max(margin, Math.min(anchor.right - menu.width, furthest)),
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
