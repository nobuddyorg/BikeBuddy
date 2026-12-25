// @ts-check

// A mostly vertical drag is a scroll, which the browser owns.
export function isVerticalIntent({ dx, dy }) {
  return Math.abs(dy) > Math.abs(dx);
}

// Only the delete background exists, to the right, so a row never moves left.
export function clampSwipe({ dx, maxDx }) {
  return Math.max(0, Math.min(maxDx, dx));
}

export function exceedsTolerance({ dx, dy, tolerancePx }) {
  return Math.hypot(dx, dy) > tolerancePx;
}

const DOUBLE_TAP_MS = 300;
const DOUBLE_TAP_PX = 20;

/** Two quick taps on one spot; `time` in milliseconds. */
export function isDoubleTap({ first, second }) {
  const moved = { dx: second.x - first.x, dy: second.y - first.y };
  return (
    second.time - first.time <= DOUBLE_TAP_MS &&
    !exceedsTolerance({ ...moved, tolerancePx: DOUBLE_TAP_PX })
  );
}

const middleOf = ({ top, height }) => top + height / 2;

/** Where a dragged row lands: past every other whose middle its leading edge has crossed. */
export function dropIndex({ rows, from, offset }) {
  const top = rows[from].top + offset;
  const bottom = top + rows[from].height;
  const passedAbove = rows.slice(0, from).filter((row) => top < middleOf(row));
  const passedBelow = rows.slice(from + 1).filter((row) => bottom > middleOf(row));
  return from - passedAbove.length + passedBelow.length;
}

const EDGE_PX = 48;
const EDGE_SPEED_PX_PER_SECOND = 600;

/** Up is negative, and faster the nearer the pointer is to the edge or the further beyond it. */
export function edgeScrollSpeed({ y, top, bottom }) {
  const intoTop = Math.min(1, Math.max(0, (top + EDGE_PX - y) / EDGE_PX));
  const intoBottom = Math.min(1, Math.max(0, (y - bottom + EDGE_PX) / EDGE_PX));
  return (intoBottom - intoTop) * EDGE_SPEED_PX_PER_SECOND;
}
