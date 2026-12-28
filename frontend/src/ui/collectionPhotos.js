// What the rider does with a photo of a collection, wherever it is shown.
import { MAX_HIGHLIGHTS } from '../lib/collections.js';
import { undoDismissal } from '../lib/collectionUndo.js';
import { photoKey } from '../lib/collectionView.js';
import { markStale } from '../lib/sasCache.js';
import * as i18n from './i18n.js';
import { state } from './state.js';
import {
  changeCollection,
  heldCollection,
  learnOwnCover,
  learnPictures,
  viewOf,
} from './collectionSaving.js';
import { openLightbox } from './lightbox.js';
import { takeOwnCoverAway } from './ownCover.js';
import { toast } from './toast.js';
import { ensureDetail } from './tourData.js';
import { scheduleUndoable } from './undoableAction.js';

const t = i18n.t;

const isSame = (one, other) => photoKey(one) === photoKey(other);
const asReference = ({ tourId, imageId }) => ({ tourId, imageId });

/** Reads the links of all photos of a tour. @returns {Promise<boolean>} whether that worked */
export async function learnTourPictures(entry, tourId) {
  const tour = state.tours.find(({ id }) => id === tourId);
  if (!tour || !(await ensureDetail(tour))) return false;
  const pictures = tour.images.map(({ id, url, thumbUrl }) => ({
    tourId,
    imageId: id,
    url,
    thumbUrl,
  }));
  learnPictures(entry, pictures);
  return true;
}

/** @param {string} collectionId one that is held @returns {import('./ownCover.js').OwnCover} */
export const ownCoverOf = (collectionId) => ({
  heldId: collectionId,
  picture: () => heldCollection(collectionId)?.ownCover,
  learn: (answered) => {
    const entry = heldCollection(collectionId);
    if (entry) learnOwnCover(entry, answered);
  },
});

/** @param {string} collectionId one that is held @returns {import('./lightbox.js').Memory} */
export function photoActions(collectionId) {
  const entry = () => heldCollection(collectionId);
  const view = () => viewOf(entry());
  const isChosen = (photo) => view().collection.highlights.some((other) => isSame(other, photo));

  function change(kind, photo) {
    // A photo from the map may be one that the collection's answer has no link for.
    learnPictures(entry(), [photo]);
    return changeCollection(collectionId, { kind, ...asReference(photo) });
  }

  return {
    isChosen,
    isCover: (photo) => {
      const { cover } = view().highlights;
      return Boolean(cover) && isSame(cover, photo);
    },
    toggleStar: (photo) => {
      if (change(isChosen(photo) ? 'unstar' : 'star', photo)) return;
      toast(t('memory.full', { count: MAX_HIGHLIGHTS }), { type: 'error' });
    },
    useAsCover: async (photo) => {
      const problem = await takeOwnCoverAway(ownCoverOf(collectionId));
      if (problem) toast(problem, { type: 'error' });
      else if (change('chooseCover', photo)) toast(t('memory.coverChosen'), { type: 'success' });
    },
    dismiss: (photo) => {
      const before = view().collection;
      change('dismiss', photo);
      scheduleUndoable({
        message: t('memory.dismissed'),
        commit: () => {},
        revert: () =>
          undoDismissal(before, asReference(photo)).forEach((operation) =>
            changeCollection(collectionId, operation),
          ),
      });
    },
    refresh: async (photos, shown) => {
      const tour = state.tours.find(({ id }) => id === shown.tourId);
      if (tour) markStale(tour);
      if (!(await learnTourPictures(entry(), shown.tourId))) {
        toast(t('toast.tourDetailError'), { type: 'error' });
      }
      const { pictures } = entry();
      return photos.map((photo) => ({ ...photo, ...pictures.get(photoKey(photo)) }));
    },
  };
}

/** Opens photos of the open collection, to look at them and to choose among them. */
export function openCollectionPhotos(photos, index) {
  const { openCollectionId } = state;
  if (heldCollection(openCollectionId)) {
    openLightbox(photos, index, photoActions(openCollectionId));
  }
}
