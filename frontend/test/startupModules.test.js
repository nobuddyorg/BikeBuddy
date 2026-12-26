import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve, posix } from 'node:path';

const srcDir = resolve(dirname(fileURLToPath(import.meta.url)), '../src');

// `import … from '…'` and `export … from '…'`, but no `import('…')`.
const STATIC_IMPORT = /^(?:import|export)\s[^;'"]*?from\s+'(\.[^']+)'|^import\s+'(\.[^']+)'/gm;

const importsOf = (file) =>
  [...readFileSync(resolve(srcDir, file), 'utf8').matchAll(STATIC_IMPORT)].map((match) =>
    posix.join(posix.dirname(file), match[1] ?? match[2]),
  );

function modulesLoadedWith(entry) {
  const loaded = new Set([entry]);
  for (const file of loaded) for (const imported of importsOf(file)) loaded.add(imported);
  return [...loaded];
}

const LOADED_LATER = [
  'ui/admin.js',
  'ui/collectionPanel.js',
  'ui/collectionPicker.js',
  'ui/newTrip.js',
  'ui/planAsDay.js',
  'ui/planner.js',
  'ui/plannerSave.js',
  'ui/profile.js',
  'ui/rainMap.js',
  'ui/rainMapEntry.js',
  'ui/shareDialog.js',
  'ui/statsModal.js',
  'ui/tripClosures.js',
  'ui/tripCopy.js',
  'ui/tripExport.js',
  'ui/tripFromGpx.js',
  'ui/tripFromPlans.js',
  'ui/tripFromText.js',
  'ui/tripMaking.js',
  'ui/tripPanel.js',
  'ui/tripRows.js',
  'ui/tripStore.js',
  'ui/tripWeather.js',
  'ui/uploadModal.js',
  'ui/weatherData.js',
];

describe('the modules that load with the page', () => {
  const loadedAtStart = modulesLoadedWith('app.js');

  it('are found through their imports', () => {
    expect(loadedAtStart).toContain('ui/tourPanel.js');
    expect(loadedAtStart).toContain('lib/tours.js');
  });

  // Each one more holds up the tours on a phone.
  it.each(LOADED_LATER)('leave out %s', (file) => {
    expect(existsSync(resolve(srcDir, file))).toBe(true);
    expect(loadedAtStart).not.toContain(file);
  });
});
