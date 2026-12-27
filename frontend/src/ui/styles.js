// The stylesheets of screens that most visits never open. index.html links them where they belong in
// the cascade, but disabled: a browser fetches such a one only once it is enabled.
const loads = new Map();

function enable(link) {
  const loaded = new Promise((resolve, reject) => {
    link.addEventListener('load', resolve, { once: true });
    link.addEventListener(
      'error',
      () => {
        link.disabled = true;
        loads.delete(link);
        reject(new Error(`${link.href} did not load`));
      },
      { once: true },
    );
    link.disabled = false;
    // A browser that had fetched it all the same says nothing more.
    if (link.sheet) resolve();
  });
  loads.set(link, loaded);
  return loaded;
}

/** Resolves once they apply. @param {'collections' | 'search' | 'collection' | 'ridden' | 'trip' | 'share' | 'rain' | 'today' | 'lookBack' | 'replay' | 'takeAlong' | 'year' | 'draft' | 'nearby' | 'lists' | 'loops'} screen one in `data-screen` in index.html */
export async function loadStyles(screen) {
  const links = [...document.querySelectorAll(`link[data-screen~="${screen}"]`)];
  await Promise.all(links.map((link) => loads.get(link) ?? enable(link)));
}
