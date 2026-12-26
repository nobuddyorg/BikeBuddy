import { t } from './i18n.js';
import { openModal, closeModal, wireModalClose } from './modal.js';
import {
  confirmModal,
  confirmTitle,
  confirmMessage,
  confirmOkButton,
  confirmCancelButton,
  confirmCloseButton,
} from './dom.js';

const settleNothing = () => {};
let resolvePending = settleNothing;

function finish(result) {
  closeModal(confirmModal);
  const resolve = resolvePending;
  resolvePending = settleNothing;
  resolve(result);
}

// Escape and Back cancel through this, so the pending promise always settles.
const cancelConfirm = () => finish(false);

confirmOkButton.addEventListener('click', () => finish(true));
confirmCancelButton.addEventListener('click', cancelConfirm);
wireModalClose({ modal: confirmModal, closeButton: confirmCloseButton, onClose: cancelConfirm });

const NAMES_SHOWN = 3;

// Names what goes, since a search or another page can hide it.
function namedMessage(message, names) {
  if (names.length === 0) return message;
  const lines = names.slice(0, NAMES_SHOWN).map((name) => `• ${name}`);
  if (names.length > NAMES_SHOWN) lines.push(`+ ${names.length - NAMES_SHOWN}`);
  return [message, '', ...lines].join('\n');
}

export function confirmDialog({
  title,
  message,
  names = [],
  confirmLabel,
  cancelLabel = t('common.cancel'),
}) {
  confirmTitle.textContent = title;
  confirmMessage.textContent = namedMessage(message, names);
  confirmOkButton.textContent = confirmLabel;
  confirmCancelButton.textContent = cancelLabel;
  openModal(confirmModal, cancelConfirm);
  return new Promise((resolve) => {
    resolvePending = resolve;
  });
}
