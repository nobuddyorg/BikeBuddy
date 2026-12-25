// "Picture to share" in the panel of a tour; the dialog itself loads when it is wanted.
import { lineColour } from '../lib/lineColours.js';
import { imagesOfTour } from '../lib/images.js';
import { state } from './state.js';
import { shareTourButton } from './collectionDom.js';

async function shareSelectedTour() {
  // The photos and most figures come with the tour's detail.
  await state.detailLoading;
  const tour = state.tours.find(({ id }) => id === state.selectedTourId);
  if (!tour) return;
  const { openShareDialog } = await import('./shareDialog.js');
  await openShareDialog({
    title: tour.name,
    rides: [{ tour, number: 1, ...lineColour(0) }],
    photos: imagesOfTour(tour).map(({ id, ...image }) => ({ ...image, imageId: id })),
  });
}

export function setupShareTour() {
  shareTourButton.addEventListener('click', shareSelectedTour);
}
