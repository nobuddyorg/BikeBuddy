// The dialogs of an open trip that load when they are asked for.
import { lazily, openOnTap } from './screens.js';

const loadStay = lazily(() => import('./stayDialog.js'));
const loadMoveNight = lazily(() => import('./moveNight.js'));
const loadExport = lazily(() => import('./tripExport.js'));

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

/** Calendar, GPX and trip file. */
export const openTripExport = () =>
  openOnTap({
    name: 'tripExport',
    load: loadExport,
    open: ({ openExportDialog }) => openExportDialog(),
  });
