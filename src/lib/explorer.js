import { formatCompact, formatNumber, formatPercent } from './format.js';

export function filterRows(rows, { q, sector, board, status }) {
  const needle = (q ?? '').trim().toLowerCase();

  return rows.filter((row) => {
    if (status && status !== 'all' && row.status !== status) {
      return false;
    }

    if (sector && row.sector !== sector) {
      return false;
    }

    if (board && row.board !== board) {
      return false;
    }

    return needle === '' || row.code.toLowerCase().includes(needle) || (row.name ?? '').toLowerCase().includes(needle);
  });
}

export function sortRows(rows, key, direction) {
  return [...rows].sort((a, b) => {
    const left = a[key];
    const right = b[key];

    if (left === null || left === undefined || left === '') {
      return 1;
    }

    if (right === null || right === undefined || right === '') {
      return -1;
    }

    const order = typeof left === 'number' ? left - right : String(left).localeCompare(String(right));

    return order * direction;
  });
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
