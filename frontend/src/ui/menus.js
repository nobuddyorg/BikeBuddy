import { SUPPORTED_LOCALES } from '../lib/i18n.js';
import { THEME_CHOICES } from '../lib/themeChoice.js';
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
import { loadThemeChoice, saveThemeChoice } from './theme.js';
import { state } from './state.js';
import { redrawRoutes } from './routes.js';
import { loadProfile } from './profileEntry.js';
import { createMapSheet } from './menuSheet.js';
import { placeMenu } from './placeMenu.js';
import { wirePopover } from './popover.js';
import { wireSortMenu } from './sortMenu.js';
import {
  createIcon,
  createTextSpan,
  lineStyleControl,
  lineStyleButton,
  lineStyleMenu,
  closeLineStyleButton,
  lineStyleColorInput,
  lineStyleWidthInput,
  lineStyleWidthValue,
  lineStyleOpacityInput,
  lineStyleOpacityValue,
  lineStyleResetButton,
  languageButton,
  languageMenu,
  languageSwitcher,
  themeButton,
  themeMenu,
  themeSwitcher,
  signedOutLanguageSelect,
} from './dom.js';

const t = i18n.t;

const nameOf = ({ flag, label }) => `${flag} ${label}`;

export function setupLanguageSwitcher() {
  const name = nameOf(i18n.getLocaleMeta());
  languageButton.append(createTextSpan('', name), createIcon('chevron-right'));
  languageButton.setAttribute('aria-label', `${name}, ${t('profile.langAria')}`);
  wireSortMenu({
    container: languageSwitcher,
    trigger: languageButton,
    menu: languageMenu,
    options: SUPPORTED_LOCALES.map((locale) => ({ key: locale.code, name: nameOf(locale) })),
    chosen: i18n.getLocale,
    onChoose: async (code) => {
      const { selectLanguage } = await loadProfile();
      await selectLanguage(code);
    },
  });
}

const THEME_LABELS = {
  system: 'profile.themeSystem',
  light: 'profile.themeLight',
  dark: 'profile.themeDark',
};
const THEME_ICONS = { system: 'display', light: 'sun', dark: 'moon' };

// The theme is this device's alone and applies without a reload, so unlike the language the
// trigger itself is re-rendered with the choice it now holds.
function renderThemeButton(choice) {
  const name = t(THEME_LABELS[choice]);
  themeButton.replaceChildren(
    createIcon(THEME_ICONS[choice]),
    createTextSpan('', name),
    createIcon('chevron-right'),
  );
  themeButton.setAttribute('aria-label', `${name}, ${t('profile.themeAria')}`);
}

export function setupThemeSwitcher() {
  renderThemeButton(loadThemeChoice());
  wireSortMenu({
    container: themeSwitcher,
    trigger: themeButton,
    menu: themeMenu,
    options: THEME_CHOICES.map((key) => ({
      key,
      labelKey: THEME_LABELS[key],
      icon: THEME_ICONS[key],
    })),
    chosen: loadThemeChoice,
    onChoose: (choice) => {
      saveThemeChoice(choice);
      renderThemeButton(choice);
    },
  });
}

// Signed out the choice is this browser's alone; an account's own language still wins at sign-in.
export function setupSignedOutLanguage() {
  signedOutLanguageSelect.append(
    ...SUPPORTED_LOCALES.map((locale) => new Option(nameOf(locale), locale.code)),
  );
  signedOutLanguageSelect.value = i18n.getLocale();
  signedOutLanguageSelect.addEventListener('change', () =>
    i18n.setLanguage(signedOutLanguageSelect.value),
  );
}

function showLineStyle() {
  lineStyleColorInput.value = state.lineStyle.color;
  lineStyleWidthInput.value = String(state.lineStyle.weight);
  lineStyleWidthValue.textContent = `${state.lineStyle.weight} px`;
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
  const { close } = wirePopover({
    trigger: lineStyleButton,
    panel: lineStyleMenu,
    container: lineStyleControl,
    onOpen: () => {
      placeMenu({ menu: lineStyleMenu, anchor: lineStyleButton.getBoundingClientRect() });
      sheet.enter();
      lineStyleColorInput.focus({ preventScroll: true });
    },
    onClose: () => sheet.leave(),
  });
  const sheet = createMapSheet({ close });
  closeLineStyleButton.addEventListener('click', close);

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
