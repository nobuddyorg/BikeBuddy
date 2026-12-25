import { SUPPORTED_LOCALES, filterLocales } from '../lib/i18n.js';
import { SORT_OPTIONS } from '../lib/tours.js';
import { centeredLeft, menuTop } from '../lib/layout.js';
import {
  DEFAULT_LINE_STYLE,
  WEIGHT_MIN,
  WEIGHT_MAX,
  OPACITY_MIN,
  OPACITY_MAX,
  opacityToPercent,
  percentToOpacity,
} from '../lib/lineStyle.js';
import { formatPercent } from '../lib/format.js';
import * as i18n from './i18n.js';
import { saveLineStyle } from './lineStyleStorage.js';
import { state } from './state.js';
import { redrawRoutes } from './routes.js';
import { loadProfile } from './profileEntry.js';
import { wirePopover } from './popover.js';
import {
  setVisible,
  tourSortSelect,
  sortMenu,
  sortMenuButton,
  sortMenuList,
  lineStyleControl,
  lineStyleButton,
  lineStyleMenu,
  lineStyleColorInput,
  lineStyleWidthInput,
  lineStyleWidthValue,
  lineStyleOpacityInput,
  lineStyleOpacityValue,
  lineStyleResetButton,
  languageButton,
  languageMenu,
  languageSearchInput,
  languageList,
  languageSwitcher,
  signedOutLanguageSelect,
} from './dom.js';

const t = i18n.t;

const MENU_EDGE_MARGIN_PX = 16;
const MENU_OFFSET_PX = 6;

const topBelow = (button, menu) =>
  menuTop({
    buttonBottom: button.getBoundingClientRect().bottom,
    offset: MENU_OFFSET_PX,
    menuHeight: menu.offsetHeight,
    viewportHeight: window.innerHeight,
    edgeMargin: MENU_EDGE_MARGIN_PX,
  });

// textContent, so no locale string is parsed as markup.
function spans(parts) {
  return parts.map(([className, text]) => {
    const span = document.createElement('span');
    if (className) span.className = className;
    span.textContent = text;
    return span;
  });
}

const SVG_NAMESPACE = 'http://www.w3.org/2000/svg';

function chevronIcon() {
  const icon = document.createElementNS(SVG_NAMESPACE, 'svg');
  icon.setAttribute('class', 'lang-chevron');
  icon.setAttribute('aria-hidden', 'true');
  const use = document.createElementNS(SVG_NAMESPACE, 'use');
  use.setAttribute('href', 'icons.svg#chevron-right');
  icon.appendChild(use);
  return icon;
}

function createLanguageOption(locale) {
  const item = document.createElement('li');
  const option = document.createElement('button');
  option.type = 'button';
  option.className = 'lang-option';
  option.id = `lang-option-${locale.code}`;
  option.setAttribute('role', 'option');
  option.dataset.code = locale.code;
  option.setAttribute('aria-selected', String(locale.code === i18n.getLocale()));
  option.append(
    ...spans([
      ['lang-flag', locale.flag],
      ['', locale.label],
      ['lang-code', locale.short],
    ]),
  );
  option.addEventListener('click', async () => {
    const { selectLanguage } = await loadProfile();
    await selectLanguage(locale.code);
  });
  item.appendChild(option);
  return item;
}

function showMatchingLanguages() {
  const matching = new Set(filterLocales(languageSearchInput.value).map((locale) => locale.code));
  languageList.querySelectorAll('.lang-option').forEach((option) => {
    setVisible(option.parentElement, matching.has(option.dataset.code));
  });
}

// Fixed position, centred on the modal card: centred on the narrow switcher it overflows.
function positionLanguageMenu() {
  const modalRect = languageButton.closest('.modal').getBoundingClientRect();
  const left = centeredLeft({
    containerLeft: modalRect.left,
    containerWidth: modalRect.width,
    elementWidth: languageMenu.offsetWidth,
    minimumLeft: MENU_EDGE_MARGIN_PX,
  });
  languageMenu.style.top = `${topBelow(languageButton, languageMenu)}px`;
  languageMenu.style.left = `${left}px`;
}

export function setupLanguageSwitcher() {
  const meta = i18n.getLocaleMeta();
  languageButton.replaceChildren(
    ...spans([
      ['lang-flag', meta.flag],
      ['lang-name', meta.label],
    ]),
    chevronIcon(),
  );
  languageButton.setAttribute('aria-label', `${meta.flag} ${meta.label}, ${t('profile.langAria')}`);
  languageList.append(...SUPPORTED_LOCALES.map(createLanguageOption));

  wirePopover({
    trigger: languageButton,
    panel: languageMenu,
    container: languageSwitcher,
    onOpen: () => {
      languageSearchInput.value = '';
      showMatchingLanguages();
      positionLanguageMenu();
      languageSearchInput.focus();
    },
  });
  languageSearchInput.addEventListener('input', showMatchingLanguages);
}

// Signed out the choice is this browser's alone; an account's own language still wins at sign-in.
export function setupSignedOutLanguage() {
  signedOutLanguageSelect.append(
    ...SUPPORTED_LOCALES.map(({ code, label, flag }) => new Option(`${flag} ${label}`, code)),
  );
  signedOutLanguageSelect.value = i18n.getLocale();
  signedOutLanguageSelect.addEventListener('change', () =>
    i18n.setLanguage(signedOutLanguageSelect.value),
  );
}

// applyI18n translates these labels like the static markup.
export function populateSortSelect() {
  for (const { key, labelKey } of SORT_OPTIONS) {
    const option = document.createElement('option');
    option.value = key;
    option.dataset.i18n = labelKey;
    tourSortSelect.appendChild(option);
  }
}

// Fixed position escapes the sidebar's clipping, so it is placed from the button's rect.
function positionSortMenu() {
  sortMenuList.querySelectorAll('.sort-menu-option').forEach((option) => {
    option.setAttribute('aria-current', String(option.dataset.value === state.sort));
  });
  const rect = sortMenuButton.getBoundingClientRect();
  sortMenuList.style.top = `${topBelow(sortMenuButton, sortMenuList)}px`;
  sortMenuList.style.right = `${window.innerWidth - rect.right}px`;
}

// The mobile menu drives the <select>, so the sorting logic stays in one place.
export function setupSortMenu() {
  const { close } = wirePopover({
    trigger: sortMenuButton,
    panel: sortMenuList,
    container: sortMenu,
    onOpen: positionSortMenu,
  });
  for (const { key, labelKey } of SORT_OPTIONS) {
    const item = document.createElement('li');
    const option = document.createElement('button');
    option.type = 'button';
    option.className = 'sort-menu-option';
    option.dataset.value = key;
    option.textContent = t(labelKey);
    option.addEventListener('click', () => {
      tourSortSelect.value = key;
      tourSortSelect.dispatchEvent(new Event('change'));
      close();
    });
    item.appendChild(option);
    sortMenuList.appendChild(item);
  }
}

function showLineStyle() {
  lineStyleColorInput.value = state.lineStyle.color;
  lineStyleWidthInput.value = String(state.lineStyle.weight);
  lineStyleWidthValue.textContent = `${state.lineStyle.weight}px`;
  lineStyleOpacityInput.value = String(opacityToPercent(state.lineStyle.opacity));
  lineStyleOpacityValue.textContent = formatPercent(state.lineStyle.opacity, i18n.intlLocale());
}

function updateLineStyle(patch) {
  state.lineStyle = { ...state.lineStyle, ...patch };
  showLineStyle();
  redrawRoutes();
}

export function setupLineStyleMenu() {
  lineStyleWidthInput.min = String(WEIGHT_MIN);
  lineStyleWidthInput.max = String(WEIGHT_MAX);
  lineStyleOpacityInput.min = String(opacityToPercent(OPACITY_MIN));
  lineStyleOpacityInput.max = String(opacityToPercent(OPACITY_MAX));
  showLineStyle();
  wirePopover({ trigger: lineStyleButton, panel: lineStyleMenu, container: lineStyleControl });

  // Saved on 'change', not on every 'input' tick of a drag.
  const commitLineStyle = () => saveLineStyle(state.lineStyle);
  const controls = [
    [lineStyleColorInput, () => ({ color: lineStyleColorInput.value })],
    [lineStyleWidthInput, () => ({ weight: Number(lineStyleWidthInput.value) })],
    [
      lineStyleOpacityInput,
      () => ({ opacity: percentToOpacity(Number(lineStyleOpacityInput.value)) }),
    ],
  ];
  for (const [input, readPatch] of controls) {
    input.addEventListener('input', () => updateLineStyle(readPatch()));
    input.addEventListener('change', commitLineStyle);
  }
  lineStyleResetButton.addEventListener('click', () => {
    updateLineStyle(DEFAULT_LINE_STYLE);
    commitLineStyle();
  });
}
