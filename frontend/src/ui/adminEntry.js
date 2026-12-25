import { state } from './state.js';

/** Its code loads only here, as hardly anybody ever opens it; the server decides what it shows. */
export async function openAdminPage() {
  const { showAdminPage } = await import('./admin.js');
  // Signed out while it loaded.
  if (state.user) await showAdminPage();
}
