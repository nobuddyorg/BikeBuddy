import * as i18n from './i18n.js';
import { parseErrorMessage } from '../lib/upload.js';
import { openModal, closeModal } from './modal.js';
import {
  setVisible,
  hideElement,
  refusalModal,
  closeRefusalButton,
  refusalReason,
  refusalAccount,
  refusalStatus,
  refusalError,
  refusalDeleteButton,
} from './dom.js';

const t = i18n.t;

let deleteAccount;

function showError(message) {
  refusalError.textContent = message;
  setVisible(refusalError, message !== '');
}

// The access token goes with the dialog.
function closeRefusal() {
  deleteAccount = undefined;
  closeModal(refusalModal);
}

/** For somebody without a place: `deleteSignInAccount` still works once they are signed out here. */
export function showRefusal({ reason, deleteSignInAccount }) {
  deleteAccount = deleteSignInAccount;
  refusalReason.textContent = reason;
  refusalStatus.textContent = '';
  showError('');
  setVisible(refusalAccount, true);
  setVisible(refusalDeleteButton, true);
  openModal(refusalModal, closeRefusal);
}

async function requestDeletion() {
  try {
    const response = await deleteAccount();
    if (response.ok) return '';
    return i18n.tApi(parseErrorMessage(await response.text(), 'toast.accountDeleteError'));
  } catch (networkError) {
    console.warn(networkError);
    return t('errors.network');
  }
}

async function deleteSignInAccountPressed() {
  showError('');
  refusalDeleteButton.disabled = true;
  const problem = await requestDeletion();
  refusalDeleteButton.disabled = false;
  if (problem) {
    showError(problem);
    refusalDeleteButton.focus();
    return;
  }
  hideElement(refusalAccount);
  hideElement(refusalDeleteButton);
  refusalStatus.textContent = t('refused.deleted');
  closeRefusalButton.focus();
}

// Not closed by the backdrop: a stray click must not take the way to delete the account away.
closeRefusalButton.addEventListener('click', closeRefusal);
refusalDeleteButton.addEventListener('click', deleteSignInAccountPressed);
