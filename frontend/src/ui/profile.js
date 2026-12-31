import * as i18n from './i18n.js';
import { initials, formatDate } from '../lib/format.js';
import { parseErrorMessage } from '../lib/upload.js';
import { state } from './state.js';
import { apiRequest, askQuietly } from './api.js';
import { refreshUser, endLocalSession } from './auth.js';
import { toast } from './toast.js';
import { saveFile } from './saveFile.js';
import { openModal, closeModal, wireModalClose } from './modal.js';
import { openAdminPage } from './adminEntry.js';
import { loadThemeChoice, saveThemeChoice } from './theme.js';
import { renderNav } from './places.js';
import { leaveAccount } from './router.js';
import { showSpace } from './spaceBar.js';
import {
  showElement,
  hideElement,
  languageButton,
  setVisible,
  profileModal,
  themeChooser,
  themeChoices,
  profileAvatar,
  profileTitle,
  profileNameInput,
  saveProfileNameButton,
  profileNameError,
  profileEmail,
  profileMemberSince,
  profileSpace,
  profileSpaceUsed,
  profileSpaceBar,
  adminButton,
  deleteAccountModal,
  deleteAccountHint,
  deleteAccountInput,
  deleteAccountConfirmButton,
  closeProfileButton,
  profileNameForm,
  exportDataButton,
  deleteAccountButton,
  closeDeleteAccountButton,
} from './dom.js';

const t = i18n.t;

// Not translated: the phrase must be exact and easy to type in any locale.
const DELETE_ACCOUNT_PHRASE = 'DELETE';

// What only GET /me answers: a sign-in session, or dev mode without a backend, has none of it.
function renderAllowance() {
  const { space, isAdmin } = state.user;
  setVisible(profileSpace, Boolean(space));
  if (space) showSpace({ bar: profileSpaceBar, text: profileSpaceUsed, space });
  setVisible(adminButton, Boolean(isAdmin));
}

function renderProfile() {
  profileTitle.textContent = state.user.name || t('profile.yourAccount');
  profileAvatar.textContent = initials(state.user.name || state.user.email);
  for (const input of themeChoices) input.checked = input.value === loadThemeChoice();
  profileEmail.textContent = state.user.email || '—';
  profileMemberSince.textContent = state.user.createdAt
    ? formatDate(state.user.createdAt, i18n.intlLocale())
    : '—';
  profileNameInput.value = state.user.name || '';
  updateSaveNameState();
  renderAllowance();
}

// Saving is offered only for a name that differs from the saved one and is not blank.
function updateSaveNameState() {
  const name = profileNameInput.value.trim();
  const isOffered = name !== '' && name !== (state.user.name || '');
  setVisible(saveProfileNameButton, isOffered);
  // Enter in the field presses a hidden button, too.
  saveProfileNameButton.disabled = !isOffered;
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
  const { space, isAdmin } = await askQuietly('/api/v1/me');
  if (!space || !state.user) return;
  state.user = { ...state.user, space, isAdmin };
  renderAllowance();
}

async function openAdminPageFromProfile() {
  closeProfile();
  await openAdminPage();
}

function closeProfile() {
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

async function saveProfileName(event) {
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
  renderNav();
  toast(t('toast.nameUpdated'), { type: 'success' });
}

// Persisted first: setLanguage reloads the page, which then opens the account again.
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
  leaveAccount(languageButton.id);
  i18n.setLanguage(code);
}

// The API refuses a second export while one runs, and a large account takes seconds.
let exportRunning = false;

async function downloadMyData() {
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
  saveFile(new File([await response.blob()], 'bikebuddy-export.json'));
  toast(t('toast.exportDone'), { type: 'success' });
}

function openDeleteAccountModal() {
  deleteAccountInput.value = '';
  deleteAccountHint.textContent = t('confirm.deleteAccountPhraseHint', {
    phrase: DELETE_ACCOUNT_PHRASE,
  });
  deleteAccountConfirmButton.disabled = true;
  openModal(deleteAccountModal);
}

function closeDeleteAccountModal() {
  closeModal(deleteAccountModal);
}

function updateDeleteAccountConfirmState() {
  deleteAccountConfirmButton.disabled = deleteAccountInput.value !== DELETE_ACCOUNT_PHRASE;
}

// Only reachable once the typed phrase has enabled the button.
async function deleteMyAccount() {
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

export function setup() {
  profileModal.addEventListener('click', ({ target }) => {
    const link = target.closest('a');
    if (link) leaveAccount(link.id);
  });
  wireModalClose({ modal: profileModal, closeButton: closeProfileButton, onClose: closeProfile });
  wireModalClose({
    modal: deleteAccountModal,
    closeButton: closeDeleteAccountButton,
    onClose: closeDeleteAccountModal,
  });
  adminButton.addEventListener('click', openAdminPageFromProfile);
  profileNameForm.addEventListener('submit', saveProfileName);
  profileNameInput.addEventListener('input', updateSaveNameState);
  themeChooser.addEventListener('change', ({ target }) => saveThemeChoice(target.value));
  exportDataButton.addEventListener('click', downloadMyData);
  deleteAccountButton.addEventListener('click', openDeleteAccountModal);
  deleteAccountInput.addEventListener('input', updateDeleteAccountConfirmState);
  deleteAccountConfirmButton.addEventListener('click', deleteMyAccount);
}
