// Screens that no visit needs before its tours are shown. Nothing that loads with the page may import
// one of their modules, or the tours wait for it again.
import { currentOpenModal } from './modal.js';
import { openLayers } from './router.js';
import { state } from './state.js';

/**
 * Answers a function that loads the module of a screen once and runs its `setup`, if it has one; after
 * a failure the next call asks the network again.
 */
export function lazily(importScreen) {
  let loading;
  const load = async () => {
    const screen = await importScreen();
    screen.setup?.();
    return screen;
  };
  return async () => {
    loading ??= load();
    try {
      return await loading;
    } catch (error) {
      loading = undefined;
      throw error;
    }
  };
}

/**
 * Answers whether the rider has gone on since this call: to the other tab, a selection, a tour, a
 * collection or a dialog.
 */
export function followRider() {
  const { selectMode, sidebarTab } = state;
  const layers = openLayers();
  return () =>
    (state.selectMode && !selectMode) ||
    state.sidebarTab !== sidebarTab ||
    openLayers().some((layer) => !layers.includes(layer));
}

/**
 * Loads a screen for a tap and opens it, on top of the dialog that was tapped in, unless the rider has
 * signed out, tapped something else that loads or opened or closed a dialog meanwhile.
 *
 * @param {{ name: string, load: () => Promise<object>, open: (screen: object) => unknown }} screen
 */
export async function openOnTap({ name, load, open }) {
  const awaited = { name };
  state.awaitedScreen = awaited;
  const tappedIn = currentOpenModal();
  try {
    const screen = await load();
    const isWanted = state.awaitedScreen === awaited && currentOpenModal() === tappedIn;
    if (isWanted && state.user) return open(screen);
  } finally {
    if (state.awaitedScreen === awaited) state.awaitedScreen = { name: '' };
  }
}
