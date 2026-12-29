import Fuse from 'fuse.js';
import { formatCompact, formatEps, formatNumber, formatPercent } from './format.js';

export function createStockSearch(stocks) {
  const index = new Fuse(stocks, {
    keys: [
      { name: 'code', weight: 3 },
      { name: 'name', weight: 2 },
      'sector',
      'sub_sector',
      'industry',
      'sub_industry',
    ],
    threshold: 0.28,
    ignoreLocation: true,
  });

  return (query) => {
    const terms = query.trim().split(/\s+/).filter(Boolean);

    if (!terms.length) {
      return stocks;
    }

    const [first, ...rest] = terms.map((term) => index.search(term).map(({ item }) => item));
    const matches = rest.map((items) => new Set(items));

    return first.filter((item) => matches.every((set) => set.has(item)));
  };
}

export function filterRows(rows, { sector, board, status }) {
  return rows.filter(
    (row) =>
      (status === 'all' || row.status === status) &&
      (sector === 'all' || row.sector === sector) &&
      (board === 'all' || row.board === board),
  );
}

function median(values) {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);

  if (!sorted.length) {
    return null;
  }

  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

// How many stocks there are, and the middle one of their 1-year returns.
export function summarizeRows(rows) {
  const returns = rows.map((row) => row.return_1y).filter(Number.isFinite);

  return { count: rows.length, returnCount: returns.length, median: median(returns) };
}

const csvCell = (value) => {
  if (value === null || value === undefined) {
    return '';
  }

  const text = String(value);

  return /[",\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
};

export function rowsToCsv(rows, keys) {
  return `${[keys.join(','), ...rows.map((row) => keys.map((key) => csvCell(row[key])).join(','))].join('\n')}\n`;
}

// Green for a rise, red for a fall.
export function changeClass(value) {
  if (!value) {
    return '';
  }

  return value > 0 ? 'up' : 'down';
}

const withSign = (value, text) => (value < 0 ? text.replace('-', '−') : `${value > 0 ? '+' : ''}${text}`);

export function cellText(value, kind, locale, currency) {
  if (value === null || value === undefined || value === '') {
    return '—';
  }

  if (kind === 'return') {
    return withSign(value, formatPercent(value, locale));
  }

  if (kind === 'change') {
    return withSign(value, formatNumber(value, locale, 0));
  }

  if (kind === 'percent') {
    return formatPercent(value, locale).replace('-', '−');
  }

  if (kind === 'eps') {
    return formatEps(value, currency, locale).replace('-', '−');
  }

  if (kind === 'ratio') {
    return formatNumber(value, locale, 2).replace('-', '−');
  }

  if (kind === 'number') {
    return Math.abs(value) >= 1e6 ? formatCompact(value, locale) : formatNumber(value, locale, 0);
  }

  return value;
}

// The known values in their own order, then the ones that only the data has, such as a new sector of the exchange.
export function knownFirst(known, values) {
  return [...new Set([...known, ...values.filter(Boolean).sort()])];
}
