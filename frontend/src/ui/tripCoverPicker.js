// Which photo of its rides a trip has as its cover, where it is listed and in the look back.
import { photoKey } from '../lib/collectionView.js';
import { dayColours } from '../lib/tripDays.js';
import * as i18n from './i18n.js';
import { closePhotoChoice, openPhotoChoice } from './highlightPicker.js';
import { photoName } from './collectionHighlights.js';
import { state } from './state.js';
import { toast } from './toast.js';
import { chooseTripCover, trip } from './tripStore.js';
import { readPhotos, ridesWithPhotos } from './tripPhotos.js';

const t = i18n.t;

/** Closes with the choice. */
export function openTripCoverPicker() {
  const tripId = state.openCollectionId;
  const { cover } = trip();
  const colours = dayColours(trip());
  const tours = ridesWithPhotos(trip());
  const colourOf = (tourId) => {
    const day = trip().days.find(({ tourIds }) => tourIds?.includes(tourId));
    return colours.get(day.id)?.colour ?? '';
  };
  openPhotoChoice({
    heldId: tripId,
    source: {
      rides: tours.map((tour) => ({ tour, heading: tour.name, colour: colourOf(tour.id) })),
      photoOf: ({ tourId, imageId }) => ({
        ...tours.find(({ id }) => id === tourId).images.find(({ id }) => id === imageId),
        tourId,
        imageId,
      }),
      nameOf: (reference) => photoName({ tours }, reference),
      readLinks: async () => (await readPhotos(trip())).length === 0,
    },
    purpose: {
      titleKey: 'memory.cover',
      mark: 'done',
      hasHint: false,
      isChosen: (photo) => Boolean(cover) && photoKey(photo) === photoKey(cover),
      choose(photo) {
        if (chooseTripCover(tripId, photo)) toast(t('memory.coverChosen'), { type: 'success' });
        closePhotoChoice();
      },
    },
  });
}
