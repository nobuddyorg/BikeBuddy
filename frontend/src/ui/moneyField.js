// An amount and its currency, typed with a comma or a point.
import { decimalOf } from '../lib/tripCosts.js';
import { usualCurrency } from '../lib/stayForm.js';
import * as i18n from './i18n.js';
import { trip } from './tripStore.js';

const WHOLE_CENTS = 2;

/** For an input, in the digits of the language. @param {number | undefined} value */
const writtenDecimal = (value) =>
  value === undefined
    ? ''
    : new Intl.NumberFormat(i18n.intlLocale(), {
        useGrouping: false,
        maximumFractionDigits: 3,
      }).format(value);

/**
 * Says at once what is no number, and keeps the form from being sent.
 *
 * @param {HTMLInputElement} input @param {{ mostDecimals: number, most?: number }} limits
 * @returns {{ read: () => number | undefined, show: (value?: number) => void }}
 */
export function wireDecimal(input, { mostDecimals, most = Infinity }) {
  const read = () => decimalOf(input.value, mostDecimals);
  const check = () => {
    const value = read();
    const isWrong = input.value.trim() !== '' && (value === undefined || value > most);
    input.setCustomValidity(isWrong ? i18n.t('costs.amountInvalid') : '');
  };
  input.addEventListener('input', check);
  return {
    read,
    show(value) {
      input.value = writtenDecimal(value);
      check();
    },
  };
}

/** @param {HTMLElement} field with an input for each @param {{ mostDecimals?: number }} [limits] */
export function createMoneyField(field, { mostDecimals = WHOLE_CENTS } = {}) {
  const [amountInput, currencyInput] = field.querySelectorAll('input');
  const amount = wireDecimal(amountInput, { mostDecimals });
  return {
    /** @returns {import('../lib/tripDays.js').Money | undefined} nothing without an amount */
    read() {
      const value = amount.read();
      const currency = currencyInput.value.trim().toUpperCase() || usualCurrency(trip());
      return value === undefined ? undefined : { amount: value, currency };
    },
    /** @param {import('../lib/tripDays.js').Money} [money] @param {string} [currency] for one without an amount */
    show(money, currency = usualCurrency(trip())) {
      amount.show(money?.amount);
      currencyInput.value = money?.currency ?? currency;
    },
  };
}
