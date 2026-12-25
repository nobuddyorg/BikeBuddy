import { scheduleUndoable } from './undoableAction.js';

// Changes to the stops that are easily made by mistake. Nothing waits for the end of the notice:
// the plan is changed at once, and Undo changes it again.

const notices = new Set();

/** @param {{ message: string, revert: () => void }} change */
export function offerUndo({ message, revert }) {
  const withdraw = scheduleUndoable({ message, commit: () => {}, revert });
  notices.add(withdraw);
}

/** What the newest notice is about has been taken back already. */
export function withdrawNewestUndo() {
  const newest = [...notices].at(-1);
  newest();
  notices.delete(newest);
}

/** Another plan, or none, is on screen: what was undoable is no longer there. */
export function withdrawUndo() {
  notices.forEach((withdraw) => withdraw());
  notices.clear();
}
