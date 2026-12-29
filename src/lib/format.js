import { intlLocale } from './i18n.js';

const EN_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const ID_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];

export function formatDate(iso, locale) {
  if (!iso) {
    return '-';
  }

  const [year, month, day] = iso.split('-').map(Number);
  const months = locale === 'en' ? EN_MONTHS : ID_MONTHS;

  return `${day} ${months[month - 1]} ${year}`;
}

export function formatNumber(value, locale, digits = 0) {
  if (value === null || value === undefined || Number.isNaN(value)) {
    return '-';
  }

  return new Intl.NumberFormat(intlLocale(locale), { maximumFractionDigits: digits, minimumFractionDigits: digits }).format(value);
}

// A dollar per share is often a small fraction, so EPS in another currency than rupiah has its code and four
// significant digits.
export function formatEps(value, currency, locale) {
  if (value === null || value === undefined || !currency || currency === 'IDR') {
    return formatNumber(value, locale, 2);
  }

  const figure = new Intl.NumberFormat(intlLocale(locale), { maximumSignificantDigits: 4 }).format(value);

  return `${currency} ${figure}`;
}

export function formatCompact(value, locale) {
  if (value === null || value === undefined || Number.isNaN(value)) {
    return '-';
  }

  return new Intl.NumberFormat(intlLocale(locale), { notation: 'compact', maximumFractionDigits: 1 }).format(value);
}

export function formatPercent(ratio, locale) {
  if (ratio === null || ratio === undefined || Number.isNaN(ratio)) {
    return '-';
  }

  return `${formatNumber(ratio * 100, locale, 2)}%`;
}

// Tabular figures give the decimal comma and the thousands period the width of a digit, which reads as gaps in "16 , 9".
// Setting those marks in a span with normal widths keeps the digits in their columns without the gaps. Text inside tags is left alone.
export function tightenSeparators(html) {
  return html
    .split(/(<[^>]*>)/)
    .map((part) => (part.startsWith('<') ? part : part.replace(/(\d)([.,])(?=\d)/g, '$1<span class="sep">$2</span>')))
    .join('');
}
