import { state } from './state.js';

/** Whoever is signed in, as what this device keeps for them names them. Dev auth has no Entra account. */
export const riderId = () => state.user?.accountId ?? state.user?.id ?? '';
