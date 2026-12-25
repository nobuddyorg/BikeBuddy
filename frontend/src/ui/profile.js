import * as i18n from './i18n.js';
import { initials, formatDate } from '../lib/format.js';
import { parseErrorMessage } from '../lib/upload.js';
import { state } from './state.js';
import { apiRequest } from './api.js';
import { refreshUser, renderNavAuth, endLocalSession } from './auth.js';
import { toast } from './toast.js';
import { openModal, closeModal } from './modal.js';
import { openAdminPage } from './adminEntry.js';
import { showSpace } from './spaceBar.js';
import {
  showElement,
  hideElement,
  setVisible,
  profileModal,
  profileAvatar,
  profileTitle,
  profileNameInput,
  saveProfileNameButton,
  profileNameError,
  profileEmail,
  profileMemberSince,
  profileSpaceLabel,
  profileSpace,
  profileSpaceUsed,
  profileSpaceBar,
  adminButton,
  deleteAccountModal,
  deleteAccountHint,
  deleteAccountInput,
  deleteAccountConfirmButton,
} from './dom.js';

const t = i18n.t;

// Not translated: the phrase must be exact and easy to type in any locale.
const DELETE_ACCOUNT_PHRASE = 'DELETE';

// What only GET /me answers: a sign-in session, or dev mode without a backend, has none of it.
function renderAllowance() {
  const { space, isAdmin } = state.user;
  setVisible(profileSpaceLabel, Boolean(space));
  setVisible(profileSpace, Boolean(space));
  if (space) showSpace({ bar: profileSpaceBar, text: profileSpaceUsed, space });
  setVisible(adminButton, Boolean(isAdmin));
}

function renderProfile() {
  profileTitle.textContent = state.user.name || t('profile.yourAccount');
  profileAvatar.textContent = initials(state.user.name || state.user.email);
  profileEmail.textContent = state.user.email || '—';
  profileMemberSince.textContent = state.user.createdAt
    ? formatDate(state.user.createdAt, i18n.intlLocale())
    : '—';
  profileNameInput.value = state.user.name || '';
  updateSaveNameState();
  renderAllowance();
}

// Saving is offered only for a name that differs from the saved one and is not blank.
export function updateSaveNameState() {
  const name = profileNameInput.value.trim();
  saveProfileNameButton.disabled = name === '' || name === (state.user.name || '');
}

export async function openProfile() {
  if (!state.user) return;
  renderProfile();
  openModal(profileModal);

  if (state.user.createdAt) {
    await refreshAllowance();
    return;
  }
  // The join date is on the user document, which the sign-in session may lack.
  await refreshUser();
  if (state.user) renderProfile();
}

// The used space changes with every upload. Only this part, as a name may be being typed meanwhile;
// without an answer the last numbers stay.
async function refreshAllowance() {
  const { response } = await apiRequest('/api/v1/me');
  if (!response?.ok) return;
  const { space, isAdmin } = await response.json();
  if (!state.user) return;
  state.user = { ...state.user, space, isAdmin };
  renderAllowance();
}

export async function openAdminPageFromProfile() {
  closeProfile();
  await openAdminPage();
}

export function closeProfile() {
  closeModal(profileModal);
}

function showNameError(message) {
  profileNameError.textContent = message;
  showElement(profileNameError);
}

const patchMe = (changes) =>
  apiRequest('/api/v1/me', {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(changes),
  });

export async function saveProfileName(event) {
  event.preventDefault();
  hideElement(profileNameError);
  const { response, networkError } = await patchMe({ name: profileNameInput.value.trim() });
  if (networkError) {
    showNameError(t('errors.network'));
    return;
  }
  if (!response.ok) {
    showNameError(i18n.tApi(parseErrorMessage(await response.text(), t('errors.saveName'))));
    return;
  }
  state.user = { ...state.user, ...(await response.json()) };
  renderProfile();
  renderNavAuth();
  toast(t('toast.nameUpdated'), { type: 'success' });
}

// Persisted first: setLanguage reloads the page, so nothing after it runs.
export async function selectLanguage(code) {
  const { response, networkError } = await patchMe({ language: code });
  if (networkError) {
    toast(t('errors.network'), { type: 'error' });
    return;
  }
  if (!response.ok) {
    const message = parseErrorMessage(await response.text(), t('errors.saveLanguage'));
    toast(i18n.tApi(message), { type: 'error' });
    return;
  }
  i18n.setLanguage(code);
}

// The API refuses a second export while one runs, and a large account takes seconds.
let exportRunning = false;

export async function downloadMyData() {
  if (exportRunning) return;
  exportRunning = true;
  try {
    await requestExport();
  } finally {
    exportRunning = false;
  }
}

async function requestExport() {
  const { response, networkError } = await apiRequest('/api/v1/me/export');
  if (networkError) {
    toast(t('toast.exportError'), { type: 'error' });
    return;
  }
  if (!response.ok) {
    const message = parseErrorMessage(await response.text(), t('toast.exportError'));
    toast(i18n.tApi(message), { type: 'error' });
    return;
  }
  const url = URL.createObjectURL(await response.blob());
  const link = document.createElement('a');
  link.href = url;
  link.download = 'bikebuddy-export.json';
  link.click();
  URL.revokeObjectURL(url);
  toast(t('toast.exportDone'), { type: 'success' });
}

export function openDeleteAccountModal() {
  deleteAccountInput.value = '';
  deleteAccountHint.textContent = t('confirm.deleteAccountPhraseHint', {
    phrase: DELETE_ACCOUNT_PHRASE,
  });
  deleteAccountConfirmButton.disabled = true;
  openModal(deleteAccountModal);
}

export function closeDeleteAccountModal() {
  closeModal(deleteAccountModal);
}

export function updateDeleteAccountConfirmState() {
  deleteAccountConfirmButton.disabled = deleteAccountInput.value !== DELETE_ACCOUNT_PHRASE;
}

// Only reachable once the typed phrase has enabled the button.
export async function deleteMyAccount() {
  const { response, networkError } = await apiRequest('/api/v1/account', { method: 'DELETE' });
  if (networkError || !response.ok) {
    toast(t('toast.accountDeleteError'), { type: 'error' });
    return;
  }
  closeDeleteAccountModal();
  closeProfile();
  toast(t('toast.accountDeleted'), { type: 'success' });
  await endLocalSession();
}
