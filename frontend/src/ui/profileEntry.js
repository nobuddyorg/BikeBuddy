import { lazily } from './screens.js';

// Not in screens.js: the profile imports auth.js, which imports that through plannerEntry.js.
export const loadProfile = lazily(() => import('./profile.js'));
