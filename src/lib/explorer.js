import Fuse from 'fuse.js';
import { formatCompact, formatNumber, formatPercent } from './format.js';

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

export function cellText(value, kind, locale) {
  if (value === null || value === undefined || value === '') {
    return '-';
  }

  if (kind === 'percent') {
    return formatPercent(value, locale);
  }

  if (kind === 'ratio') {
    return formatNumber(value, locale, 2);
  }

  if (kind === 'number') {
    return Math.abs(value) >= 1e6 ? formatCompact(value, locale) : formatNumber(value, locale, 0);
  }

  return value;
}
