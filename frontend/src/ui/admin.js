import * as i18n from './i18n.js';
import { formatBytes, formatDate } from '../lib/format.js';
import {
  MORE_SPACE_BYTES,
  byUsedSpace,
  fromMegabytes,
  spaceOf,
  toMegabytes,
} from '../lib/riders.js';
import { parseErrorMessage } from '../lib/upload.js';
import { apiRequest } from './api.js';
import { openModal, closeModal, wireModalClose } from './modal.js';
import { showSpace } from './spaceBar.js';
import { state } from './state.js';
import { toast } from './toast.js';
import {
  createTextSpan,
  setVisible,
  adminModal,
  closeAdminButton,
  adminTitle,
  adminLoading,
  adminProblem,
  adminProblemText,
  adminRetryButton,
  adminContent,
  adminLimitsForm,
  adminRiderLimitInput,
  adminSpaceLimitInput,
  adminPauseInput,
  adminPlaces,
  adminRiders,
} from './dom.js';

const t = i18n.t;

const NOT_ADMIN = 403;
// Another device changed the limits, or the rider is gone: what is on screen is out of date.
const OUTDATED = [404, 409];

let limits = {};
// Per rider on screen, what shows their space again.
let spaceRenderers = [];
// One change at a time, as each names the revision the one before it answered.
let lastChange = Promise.resolve();

function showOnly(part) {
  for (const each of [adminLoading, adminProblem, adminContent]) setVisible(each, each === part);
}

function showLimitInputs() {
  adminRiderLimitInput.value = String(limits.riderLimit);
  adminSpaceLimitInput.value = String(toMegabytes(limits.spaceLimitBytes));
}

function showWhatLimitsAllow() {
  adminPauseInput.checked = limits.paused;
  adminPlaces.textContent = t('admin.placesTaken', {
    taken: spaceRenderers.length,
    limit: limits.riderLimit,
  });
  spaceRenderers.forEach((renderSpace) => renderSpace());
}

function createSpace(rider) {
  const element = document.createElement('div');
  element.className = 'rider-space';
  const track = document.createElement('div');
  track.className = 'progress';
  track.setAttribute('aria-hidden', 'true');
  const bar = document.createElement('div');
  bar.className = 'progress-bar';
  track.append(bar);
  const text = createTextSpan('rider-used', '');
  text.dataset.testid = 'rider-used';
  element.append(track, text);
  const render = () =>
    showSpace({ bar, text, space: spaceOf({ rider, spaceLimitBytes: limits.spaceLimitBytes }) });
  return { element, render };
}

function createSpaceSwitch({ rider, nameId, onAnswer }) {
  const label = document.createElement('label');
  label.className = 'switch-row';
  const text = createTextSpan(
    '',
    t('admin.moreSpace', { space: formatBytes(MORE_SPACE_BYTES, i18n.intlLocale()) }),
  );
  text.id = `${nameId}-more-space`;
  const input = document.createElement('input');
  input.type = 'checkbox';
  input.className = 'switch';
  input.setAttribute('role', 'switch');
  // Heard on its own, a switch has to say whose it is.
  input.setAttribute('aria-labelledby', `${nameId} ${text.id}`);
  input.dataset.testid = 'rider-more-space';
  input.checked = rider.moreSpace;
  input.addEventListener('change', async () => {
    await changeMoreSpace(rider, input.checked);
    input.checked = rider.moreSpace;
    onAnswer();
  });
  label.append(text, input);
  return label;
}

// textContent only: names are the riders' own.
function createRow(rider, index) {
  const row = document.createElement('li');
  row.className = 'rider';
  row.dataset.testid = 'rider-row';
  const head = document.createElement('div');
  head.className = 'rider-head';
  const name = createTextSpan('rider-name', rider.name || t('admin.noName'));
  name.id = `rider-${index}`;
  name.dataset.testid = 'rider-name';
  head.append(name);
  if (rider.isAdmin) head.append(createTextSpan('badge', t('admin.badge')));
  const joined = formatDate(rider.joinedAt, i18n.intlLocale());
  head.append(createTextSpan('rider-joined', t('admin.joined', { date: joined })));

  const space = createSpace(rider);
  row.append(head, space.element);
  // The admin has the most space there is, whatever the list says.
  if (!rider.isAdmin) {
    row.append(createSpaceSwitch({ rider, nameId: name.id, onAnswer: space.render }));
  }
  spaceRenderers.push(space.render);
  return row;
}

function showOverview(overview) {
  limits = overview.limits;
  spaceRenderers = [];
  adminRiders.replaceChildren(...byUsedSpace(overview.riders).map(createRow));
  showLimitInputs();
  showWhatLimitsAllow();
  showOnly(adminContent);
}

function showProblem({ message, canRetry }) {
  showOnly(adminProblem);
  adminProblemText.textContent = message;
  setVisible(adminRetryButton, canRetry);
}

async function loadOverview() {
  const { response, networkError } = await apiRequest('/api/v1/admin/riders');
  if (networkError) return showProblem({ message: t('errors.network'), canRetry: true });
  if (!response.ok) {
    const message = i18n.tApi(parseErrorMessage(await response.text(), 'admin.loadError'));
    return showProblem({ message, canRetry: response.status !== NOT_ADMIN });
  }
  const overview = await response.json();
  // Closed meanwhile: nobody's data stays behind in the page.
  if (state.adminPage) showOverview(overview);
}

async function showCurrentOverview() {
  await loadOverview();
  // The focused switch went with its row.
  if (document.activeElement === document.body) adminTitle.focus();
}

/** The API's answer, or none once the problem has been shown. */
async function requestChange(path, change) {
  const { response, networkError } = await apiRequest(`/api/v1/admin/${path}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(change),
  });
  if (networkError) {
    toast(t('errors.network'), { type: 'error' });
    return {};
  }
  if (response.ok) return { answer: await response.json() };
  toast(i18n.tApi(parseErrorMessage(await response.text(), 'errors.saveChanges')), {
    type: 'error',
  });
  if (OUTDATED.includes(response.status)) await showCurrentOverview();
  return {};
}

function inTurn(change) {
  lastChange = lastChange.then(change, change);
  return lastChange;
}

const changeMoreSpace = (rider, moreSpace) =>
  inTurn(async () => {
    const { answer } = await requestChange(`riders/${encodeURIComponent(rider.id)}`, { moreSpace });
    if (answer) rider.moreSpace = answer.moreSpace;
  });

/** Resolves to whether the change is stored; if not, the page shows again what is. */
const changeLimits = (change) =>
  inTurn(async () => {
    const { answer } = await requestChange('limits', { ...change, revision: limits.revision });
    if (answer) limits = answer;
    showWhatLimitsAllow();
    return Boolean(answer);
  });

async function saveLimits(event) {
  event.preventDefault();
  const saved = await changeLimits({
    riderLimit: adminRiderLimitInput.valueAsNumber,
    spaceLimitBytes: fromMegabytes(adminSpaceLimitInput.valueAsNumber),
  });
  if (saved) toast(t('admin.limitsSaved'), { type: 'success' });
}

async function retry() {
  showOnly(adminLoading);
  // The button is gone now.
  adminTitle.focus();
  await loadOverview();
}

function closeAdminPage() {
  state.adminPage = false;
  adminRiders.replaceChildren();
  spaceRenderers = [];
  closeModal(adminModal);
}

export async function showAdminPage() {
  // First, as opening writes it into the address.
  state.adminPage = true;
  showOnly(adminLoading);
  openModal(adminModal, closeAdminPage);
  adminTitle.focus();
  // After a change still on its way from before the page was closed.
  await inTurn(loadOverview);
}

wireModalClose({ modal: adminModal, closeButton: closeAdminButton, onClose: closeAdminPage });
adminRetryButton.addEventListener('click', retry);
adminLimitsForm.addEventListener('submit', saveLimits);
adminPauseInput.addEventListener('change', () => changeLimits({ paused: adminPauseInput.checked }));
