// The cover that is a picture of the rider's own, which a collection or a trip can have before it has any ride:
// uploaded and taken away in the dialog that chooses a cover.
import { validateImageUpload } from '../lib/files.js';
import * as i18n from './i18n.js';
import { API_BASE, getAccessToken } from './api.js';
import * as dom from './collectionDom.js';
import { deleteOwnCover } from './collectionRequests.js';
import { isHidden, setVisible } from './dom.js';
import { closeModal } from './modal.js';
import { toast } from './toast.js';
import { xhrUpload } from './uploadRequest.js';

const t = i18n.t;

/**
 * @typedef {{
 *   heldId: string, picture: () => import('../lib/collectionView.js').Picture | undefined,
 *   learn: (answered?: { id: string, url: string, thumbUrl: string }) => unknown,
 * }} OwnCover of the collection or trip `heldId`; `learn` takes in what the API answered, nothing for none
 */

/** @type {OwnCover | undefined} */
let shown;

const say = (text) => (dom.ownCoverStatus.textContent = text);

function renderPicture() {
  const picture = shown.picture();
  dom.ownCoverPicture.replaceChildren();
  setVisible(dom.ownCoverPicture, picture !== undefined);
  setVisible(dom.removeCoverButton, picture !== undefined);
  if (!picture) return;
  const image = document.createElement('img');
  image.alt = '';
  image.src = picture.thumbUrl;
  dom.ownCoverPicture.append(image);
}

/** @param {OwnCover} [ownCover] nothing in the dialog for the highlights, which has no part for it */
export function renderOwnCover(ownCover) {
  shown = ownCover;
  say('');
  setVisible(dom.ownCover, ownCover !== undefined);
  if (ownCover) renderPicture();
}

/** @param {OwnCover} ownCover @returns {Promise<string>} '' once there is none any more, else why not */
export async function takeOwnCoverAway({ heldId, picture, learn }) {
  if (!picture()) return '';
  const { problem } = await deleteOwnCover(heldId);
  if (problem) return problem;
  await learn();
  return '';
}

/** One request at a time: the buttons stay focusable, but do nothing meanwhile. */
async function whileBusy(work) {
  const buttons = [dom.uploadCoverButton, dom.removeCoverButton];
  if (buttons.some((button) => button.ariaDisabled === 'true')) return;
  buttons.forEach((button) => button.setAttribute('aria-disabled', 'true'));
  try {
    await work(shown);
  } finally {
    buttons.forEach((button) => button.removeAttribute('aria-disabled'));
  }
}

const isStillOpen = (ownCover) => shown === ownCover && !isHidden(dom.highlightModal);

/** Where the rider still looks, or in a toast. */
function tell(ownCover, problem) {
  if (isStillOpen(ownCover)) say(problem);
  else toast(problem, { type: 'error' });
}

async function sendCover(ownCover, file) {
  const answer = await xhrUpload({
    url: `${API_BASE}/api/v1/collections/${ownCover.heldId}/cover`,
    file,
    token: await getAccessToken(),
    onProgress: (percent) => {
      if (isStillOpen(ownCover)) say(t('memory.ownCoverUploading', { percent }));
    },
  });
  return answer.ownCover;
}

async function upload(ownCover) {
  const [file] = dom.coverFileInput.files;
  dom.coverFileInput.value = ''; // lets the same file be chosen again
  if (!file) return;
  const [problem] = validateImageUpload(file);
  if (problem) {
    say(t(problem.key, problem.params));
    return;
  }
  let answered;
  try {
    answered = await sendCover(ownCover, file);
  } catch (error) {
    tell(ownCover, i18n.tApi(error.message));
    return;
  }
  ownCover.learn(answered);
  toast(t('memory.coverChosen'), { type: 'success' });
  if (isStillOpen(ownCover)) closeModal(dom.highlightModal);
}

async function remove(ownCover) {
  const problem = await takeOwnCoverAway(ownCover);
  if (problem) {
    tell(ownCover, problem);
    return;
  }
  if (!isStillOpen(ownCover)) return;
  dom.uploadCoverButton.focus();
  renderPicture();
  say(t('memory.ownCoverRemoved'));
}

dom.uploadCoverButton.addEventListener('click', () => {
  if (dom.uploadCoverButton.ariaDisabled !== 'true') dom.coverFileInput.click();
});
dom.coverFileInput.addEventListener('change', () => whileBusy(upload));
dom.removeCoverButton.addEventListener('click', () => whileBusy(remove));
