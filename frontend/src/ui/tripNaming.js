// Names for what was put on the map of the open trip by hand: a stop, or a hotel without an address.
import { cutText } from '../lib/format.js';
import { areaOf } from '../lib/placeArea.js';
import { positionKey } from '../lib/planner.js';
import { changeStop, editStay } from '../lib/tripChanges.js';
import { MAX_NAME_LENGTH } from '../lib/tripLimits.js';
import { createStopNaming } from './stopNames.js';
import { changeQuietly, trip } from './tripStore.js';

const stopsOf = ({ days }) => days.flatMap(({ stops }) => stops);
const staysOf = ({ stays }) => stays.filter(({ address }) => !address);

const naming = createStopNaming({
  currentStops: () => (trip() ? [...stopsOf(trip()), ...staysOf(trip())] : []),
  onNamed({ name, ...position }, { detail, ...found }) {
    const changes = { name: cutText(name, MAX_NAME_LENGTH), ...areaOf(found) };
    const isMeant = (place) => !place.name && positionKey(place) === positionKey(position);
    const stop = stopsOf(trip()).find(isMeant);
    if (stop) changeQuietly(changeStop(trip(), { stopId: stop.id, changes }));
    const stay = staysOf(trip()).find(isMeant);
    if (!stay) return;
    const named = { ...changes, address: cutText(detail, MAX_NAME_LENGTH) };
    changeQuietly(editStay(trip(), { stayId: stay.id, changes: named, newStayId: '' }));
  },
});

export const nameNewPlaces = naming.nameNext;
