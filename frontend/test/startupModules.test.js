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
  'ui/chooseRide.js',
  'ui/collectionChoice.js',
  'ui/collectionPanel.js',
  'ui/collectionPicker.js',
  'ui/collectionsPage.js',
  'ui/dayRides.js',
  'ui/dayStory.js',
  'ui/deletedRides.js',
  'ui/draftPlace.js',
  'ui/firstDraft.js',
  'ui/firstDraftDays.js',
  'ui/firstDraftForm.js',
  'ui/fuelLine.js',
  'ui/holidayNote.js',
  'ui/lookBack.js',
  'ui/lookBackData.js',
  'ui/lookBackEntry.js',
  'ui/lookBackToPassOn.js',
  'ui/loopDialog.js',
  'ui/makeDialog.js',
  'ui/mapServices.js',
  'ui/markAsRidden.js',
  'ui/matchTours.js',
  'ui/needsNetwork.js',
  'ui/newTrip.js',
  'ui/offlineCopy.js',
  'ui/photoBook.js',
  'ui/placesOnTheWay.js',
  'ui/planAsDay.js',
  'ui/planAsRide.js',
  'ui/planCard.js',
  'ui/planner.js',
  'ui/plannerSave.js',
  'ui/position.js',
  'ui/profile.js',
  'ui/rainMap.js',
  'ui/rainMapEntry.js',
  'ui/replay.js',
  'ui/replayMap.js',
  'ui/replayVideo.js',
  'ui/riddenLayer.js',
  'ui/riddenPlans.js',
  'ui/rideFiles.js',
  'ui/rideHeights.js',
  'ui/ruleBox.js',
  'ui/ruleDialog.js',
  'ui/searchScreen.js',
  'ui/sharedFile.js',
  'ui/shareDialog.js',
  'ui/slideShow.js',
  'ui/statsModal.js',
  'ui/storyFile.js',
  'ui/storyText.js',
  'ui/suggestionBox.js',
  'ui/takeAlong.js',
  'ui/takeAlongWords.js',
  'ui/takeAlongZip.js',
  'ui/todayEntry.js',
  'ui/todayPanel.js',
  'ui/tripClosures.js',
  'ui/tripCopies.js',
  'ui/tripCopy.js',
  'ui/tripCosts.js',
  'ui/tripExport.js',
  'ui/tripFromGpx.js',
  'ui/tripFromPlans.js',
  'ui/tripFromText.js',
  'ui/tripList.js',
  'ui/tripMaking.js',
  'ui/tripPanel.js',
  'ui/tripPapers.js',
  'ui/tripRoad.js',
  'ui/tripStore.js',
  'ui/tripWeather.js',
  'ui/uploadedRides.js',
  'ui/uploadModal.js',
  'ui/videoMaking.js',
  'ui/videoPicture.js',
  'ui/waitingKept.js',
  'ui/waitingList.js',
  'ui/waitingPhotos.js',
  'ui/weatherData.js',
  'ui/yearAgo.js',
  'ui/yearCards.js',
  'ui/yearMonths.js',
  'ui/yearPage.js',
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
