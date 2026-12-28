// The dialogs of an open trip that load when they are asked for.
import { lazily, openOnTap } from './screens.js';
import { loadStyles } from './styles.js';
import { readPhotos } from './tripPhotos.js';
import { trip } from './tripStore.js';

const loadStay = lazily(() => import('./stayDialog.js'));
const loadMoveNight = lazily(() => import('./moveNight.js'));
const loadCover = lazily(() => import('./tripCoverPicker.js'));
const loadExport = lazily(() => import('./tripExport.js'));

/** @param {() => Promise<object>} importScreen @param {Parameters<typeof loadStyles>[0]} styles */
const withStyles = (importScreen, styles) =>
  lazily(async () => (await Promise.all([importScreen(), loadStyles(styles)]))[0]);

const loadNearby = withStyles(() => import('./placesOnTheWay.js'), 'nearby');
const loadList = withStyles(() => import('./tripList.js'), 'lists');
const loadCosts = withStyles(() => import('./tripCosts.js'), 'lists');
const loadPapers = withStyles(() => import('./tripPapers.js'), 'lists');
const loadLoops = withStyles(() => import('./loopDialog.js'), 'loops');
const loadRiddenRoads = lazily(() => import('./riddenLayer.js'));

/** The hotel and its booking. @param {{ stayId: string }} night */
export const openStay = ({ stayId }) =>
  openOnTap({
    name: 'stay',
    load: loadStay,
    open: ({ openStayDialog }) => openStayDialog({ stayId }),
  });

/** Where to sleep after this day: a first hotel, or another one. @param {{ dayId: string }} night */
export const openMoveNight = ({ dayId }) =>
  openOnTap({
    name: 'moveNight',
    load: loadMoveNight,
    open: ({ openMoveNightDialog }) => openMoveNightDialog({ dayId }),
  });

/**
 * To a place that was dragged to or tapped on the map, without the dialog.
 *
 * @param {{ dayId: string, place: import('../lib/tripDays.js').Place }} night its name '' until it is found
 */
export const moveNight = ({ dayId, place }) =>
  openOnTap({
    name: 'moveNight',
    load: loadMoveNight,
    open: ({ moveNightTo }) => moveNightTo({ dayId, place }),
  });

/** Among the photos of its rides, once their links are read. */
export const openTripCover = () =>
  openOnTap({
    name: 'coverPicker',
    load: async () => {
      const [screen] = await Promise.all([loadCover(), readPhotos(trip())]);
      return screen;
    },
    open: ({ openTripCoverPicker }) => openTripCoverPicker(),
  });

/** Calendar, GPX and trip file. */
export const openTripExport = () =>
  openOnTap({
    name: 'tripExport',
    load: loadExport,
    open: ({ openExportDialog }) => openExportDialog(),
  });

/** @param {Parameters<typeof import('./placesOnTheWay.js').openPlacesOnTheWay>[0]} asked */
export const openPlacesOnTheWay = (asked) =>
  openOnTap({
    name: 'nearby',
    load: loadNearby,
    open: (screen) => screen.openPlacesOnTheWay(asked),
  });

export const openTripList = () =>
  openOnTap({ name: 'tripList', load: loadList, open: (screen) => screen.openTripList() });

export const openTripCosts = () =>
  openOnTap({ name: 'tripCosts', load: loadCosts, open: (screen) => screen.openTripCosts() });

export const openTripPapers = () =>
  openOnTap({ name: 'tripPapers', load: loadPapers, open: (screen) => screen.openTripPapers() });

/** Rides from the hotel and back. @param {{ dayId: string }} rest */
export const openLoopDialog = ({ dayId }) =>
  openOnTap({
    name: 'loops',
    load: loadLoops,
    open: (screen) => screen.openLoopDialog({ dayId }),
  });

/** What takes the pale roads off the map again; nothing before they were asked for. */
let hideRoads = () => {};

export const toggleRiddenRoads = () =>
  openOnTap({
    name: 'riddenRoads',
    load: loadRiddenRoads,
    open(layer) {
      hideRoads = layer.hideRiddenRoads;
      layer.toggleRiddenRoads();
    },
  });

/** For the panel that closes. */
export const leaveRiddenRoads = () => hideRoads();
