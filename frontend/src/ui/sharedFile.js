// A GPX file that another app shared to BikeBuddy. The worker (sw.js) has put it into a cache, from where
// it goes into the upload dialog. Any website can send such a form, so only the rider's tap uploads it.
import * as i18n from './i18n.js';
import { signInAction } from './auth.js';
import { SHARED_FILE_CACHE } from './offlineStore.js';
import { syncUrl } from './router.js';
import { state } from './state.js';
import { toast } from './toast.js';

const t = i18n.t;

const IS_GPX = /\.gpx$/i;

/** Takes the file out of the cache: whoever opens the page next does not find it. @returns {Promise<File[]>} none if it is gone */
async function takeFiles() {
  const cache = await caches.open(SHARED_FILE_CACHE);
  const answer = await cache.match('shared-file');
  await caches.delete(SHARED_FILE_CACHE);
  if (!answer) return [];
  const name = decodeURIComponent(answer.headers.get('X-File-Name') ?? '');
  return [new File([await answer.blob()], name)];
}

/** For a page that was opened by such a file. */
export async function receiveSharedFile() {
  if (!state.user) {
    // It waits for the sign-in, which comes back to this address, and no longer than until the next start.
    toast(t('shared.signIn'), { type: 'error', action: signInAction() });
    return;
  }
  const files = await takeFiles();
  // A reload has nothing to look for any more.
  syncUrl();
  if (files.length === 0) toast(t('shared.gone'), { type: 'error' });
  else if (!IS_GPX.test(files[0].name)) toast(t('shared.noGpx'), { type: 'error' });
  else {
    const { openUploadWith } = await import('./uploadModal.js');
    openUploadWith(files);
  }
}
