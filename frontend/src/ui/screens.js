// Screens that no visit needs before its tours are shown. Nothing that loads with the page may import
// one of their modules, or the tours wait for it again.

/**
 * Answers a function that loads the module of a screen once and runs its `setup`; after a failure the
 * next call asks the network again.
 */
export function lazily(importScreen) {
  let loading;
  const load = async () => {
    const screen = await importScreen();
    screen.setup();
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

export const loadStats = lazily(() => import('./statsModal.js'));
export const loadUpload = lazily(() => import('./uploadModal.js'));
