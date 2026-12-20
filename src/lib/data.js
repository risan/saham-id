import { existsSync, readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';

const DATA_DIR = path.join(process.cwd(), 'data');
const STOCKS_FILE = path.join(DATA_DIR, 'idx', 'stocks.csv');
const PRICES_DIR = path.join(DATA_DIR, 'idx', 'prices');
const CODES_FILE = path.join(DATA_DIR, 'stock-codes.csv');

export function parseCsv(text) {
  const rows = [];
  let row = [];
  let cell = '';
  let quoted = false;

  for (let i = 0; i < text.length; i += 1) {
    const char = text[i];

    if (quoted) {
      if (char === '"' && text[i + 1] === '"') {
        cell += '"';
        i += 1;
      } else if (char === '"') {
        quoted = false;
      } else {
        cell += char;
      }
    } else if (char === '"') {
      quoted = true;
    } else if (char === ',') {
      row.push(cell);
      cell = '';
    } else if (char === '\n' || char === '\r') {
      if (char === '\r' && text[i + 1] === '\n') {
        i += 1;
      }

      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else {
      cell += char;
    }
  }

  if (cell !== '' || row.length > 0) {
    row.push(cell);
    rows.push(row);
  }

  return rows.filter((r) => r.length > 1 || r[0] !== '');
}

export function readTable(file) {
  if (!existsSync(file)) {
    return [];
  }

  const [header, ...rows] = parseCsv(readFileSync(file, 'utf8'));

  if (!header) {
    return [];
  }

  return rows.map((cells) => Object.fromEntries(header.map((name, index) => [name, cells[index] ?? ''])));
}

const toNumber = (value) => {
  if (value === '' || value === undefined) {
    return null;
  }

  const number = Number(value);

  return Number.isFinite(number) ? number : null;
};

export function oneYearReturn(history) {
  const last = history.at(-1);

  if (!last || last.close === null) {
    return null;
  }

  const target = new Date(`${last.date}T00:00:00Z`);

  target.setUTCFullYear(target.getUTCFullYear() - 1);

  const targetDate = target.toISOString().slice(0, 10);
  const base = [...history].reverse().find((point) => point.date <= targetDate && point.close);

  if (!base || history[0].date > targetDate) {
    return null;
  }

  return last.close / base.close - 1;
}

export function readHistory(code) {
  return readTable(path.join(PRICES_DIR, `${code}.csv`))
    .map((row) => ({
      date: row.date,
      open: toNumber(row.open),
      high: toNumber(row.high),
      low: toNumber(row.low),
      close: toNumber(row.close),
      change: toNumber(row.change),
      volume: toNumber(row.volume),
      value: toNumber(row.value),
      listedShares: toNumber(row.listed_shares),
    }))
    .filter((point) => point.date);
}

function buildStock(row) {
  const history = readHistory(row.code);
  const last = history.at(-1) ?? null;
  const listedShares = toNumber(row.listed_shares) ?? last?.listedShares ?? null;
  const close = last?.close ?? null;

  return {
    code: row.code,
    name: row.name,
    sector: row.sector || null,
    subSector: row.sub_sector || null,
    industry: row.industry || null,
    subIndustry: row.sub_industry || null,
    board: row.board || null,
    listingDate: row.listing_date || null,
    listedShares,
    status: row.status || 'active',
    delistingDate: row.delisting_date || null,
    website: row.website || null,
    lastDate: last?.date ?? null,
    close,
    change: last?.change ?? null,
    volume: last?.volume ?? null,
    value: last?.value ?? null,
    marketValue: close !== null && listedShares !== null ? close * listedShares : null,
    return1y: oneYearReturn(history),
    history,
  };
}

let cache;

export function allStocks() {
  if (!cache) {
    cache = readTable(STOCKS_FILE)
      .filter((row) => row.code)
      .map(buildStock)
      .sort((a, b) => a.code.localeCompare(b.code));
  }

  return cache;
}

export function stockSummary(stock) {
  const { history, ...summary } = stock;

  return summary;
}

export function latestDataDate() {
  return allStocks().reduce((latest, stock) => (stock.lastDate && stock.lastDate > latest ? stock.lastDate : latest), '') || null;
}

export function oldCodes() {
  return readTable(CODES_FILE).filter((row) => row.code);
}

export function priceFileCount() {
  return existsSync(PRICES_DIR) ? readdirSync(PRICES_DIR).length : 0;
}

export const CSV_COLUMNS = ['code', 'name', 'sector', 'board', 'status', 'lastDate', 'close', 'change', 'volume', 'value', 'marketValue', 'return1y'];

const csvCell = (value) => {
  if (value === null || value === undefined) {
    return '';
  }

  const text = String(value);

  return /[",\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
};

export function toCsv(rows, columns = CSV_COLUMNS) {
  return `${[columns.join(','), ...rows.map((row) => columns.map((column) => csvCell(row[column])).join(','))].join('\n')}\n`;
}
