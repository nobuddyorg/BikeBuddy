// The elements of the quick note and of the photos that wait, and of nothing else.
const byId = (id) => document.getElementById(id);

export const waitingPhotos = byId('waiting-photos');
export const waitingList = byId('waiting-list');
export const waitingPhotoInput = byId('waiting-photo-input');

export const noteModal = byId('note-modal');
export const noteTitle = byId('note-title');
export const noteForm = byId('note-form');
export const noteText = byId('note-text');
export const closeNoteButton = byId('btn-close-note');
