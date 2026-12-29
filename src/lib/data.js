import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { dedupeDividends, mergeAndAdjustHistory, oneYearReturn } from './history.js';
import { computeRatios } from './ratios.js';

const DATA_DIR = path.join(process.cwd(), 'data');
const STOCKS_FILE = path.join(DATA_DIR, 'idx', 'stocks.csv');
const PRICES_DIR = path.join(DATA_DIR, 'idx', 'prices');
const YAHOO_PRICES_DIR = path.join(DATA_DIR, 'yahoo', 'prices');
const DIVIDENDS_DIR = path.join(DATA_DIR, 'corporate-actions', 'dividends');
const SPLITS_DIR = path.join(DATA_DIR, 'corporate-actions', 'splits');
const FINANCIALS_DIR = path.join(DATA_DIR, 'financials');
const SHAREHOLDERS_DIR = path.join(DATA_DIR, 'shareholders');
const INVESTOR_TYPES_DIR = path.join(DATA_DIR, 'shareholders', 'investor-types');
const INDICES_DIR = path.join(DATA_DIR, 'indices');
const INDICES_META_FILE = path.join(INDICES_DIR, 'indices.json');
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
  if (value === '' || value === undefined || value === null) {
    return null;
  }

  const number = Number(value);

  return Number.isFinite(number) ? number : null;
};

export function readIdxHistory(code) {
  return readTable(path.join(PRICES_DIR, `${code}.csv`))
    .map((row) => ({
      date: row.date,
      // IDX sends 0 when it has no opening price.
      open: toNumber(row.open) || null,
      high: toNumber(row.high),
      low: toNumber(row.low),
      close: toNumber(row.close),
      previous: toNumber(row.previous),
      change: toNumber(row.change),
      volume: toNumber(row.volume),
      value: toNumber(row.value),
      listed_shares: toNumber(row.listed_shares),
    }))
    .filter((point) => point.date);
}

export function readYahooHistory(code) {
  return readTable(path.join(YAHOO_PRICES_DIR, `${code}.csv`))
    .map((row) => ({
      date: row.date,
      open: toNumber(row.open),
      high: toNumber(row.high),
      low: toNumber(row.low),
      close: toNumber(row.close),
      adj_close: toNumber(row.adj_close),
      volume: toNumber(row.volume),
    }))
    .filter((point) => point.date);
}

export function readDividends(code) {
  return readTable(path.join(DIVIDENDS_DIR, `${code}.csv`));
}

export function readSplits(code) {
  return readTable(path.join(SPLITS_DIR, `${code}.csv`))
    .map((row) => ({
      date: row.date,
      numerator: toNumber(row.numerator),
      denominator: toNumber(row.denominator),
      source: row.source || 'yahoo',
    }))
    .filter((split) => split.date && split.numerator > 0 && split.denominator > 0)
    .sort((a, b) => a.date.localeCompare(b.date));
}

export function readFinancials(code) {
  return readTable(path.join(FINANCIALS_DIR, `${code}.csv`))
    .map((row) => ({
      period_end: row.period_end,
      period: row.period,
      currency: row.currency || null,
      revenue: toNumber(row.revenue),
      net_profit: toNumber(row.net_profit),
      total_assets: toNumber(row.total_assets),
      total_liabilities: toNumber(row.total_liabilities),
      total_equity: toNumber(row.total_equity),
      eps: toNumber(row.eps),
      published: row.published || null,
      source_url: row.source_url || null,
    }))
    .filter((row) => row.period_end)
    .sort((a, b) => a.period_end.localeCompare(b.period_end));
}

export function readShareholders(code) {
  return readTable(path.join(SHAREHOLDERS_DIR, `${code}.csv`))
    .map((row) => ({
      date: row.date,
      holder: row.holder,
      shares: toNumber(row.shares),
      percentage: toNumber(row.percentage),
      source: row.source || 'IDX',
    }))
    .filter((row) => row.date && row.holder);
}

const INVESTOR_TYPE_KEYS = [
  'local_is', 'local_cp', 'local_pf', 'local_ib', 'local_id', 'local_mf', 'local_sc', 'local_fd', 'local_ot', 'local_total',
  'foreign_is', 'foreign_cp', 'foreign_pf', 'foreign_ib', 'foreign_id', 'foreign_mf', 'foreign_sc', 'foreign_fd', 'foreign_ot', 'foreign_total',
];

export function readInvestorTypes(code) {
  return readTable(path.join(INVESTOR_TYPES_DIR, `${code}.csv`))
    .map((row) => {
      const entry = { date: row.date, source: row.source || 'KSEI' };

      for (const key of INVESTOR_TYPE_KEYS) {
        entry[key] = toNumber(row[key]) ?? 0;
      }

      return entry;
    })
    .filter((row) => row.date)
    .sort((a, b) => a.date.localeCompare(b.date));
}

export function canonicalCode(code, registry = oldCodes()) {
  const aliases = new Map(registry.filter((row) => row.current_code).map((row) => [row.code, row.current_code]));
  const seen = new Set();
  let current = code;

  while (aliases.has(current) && aliases.get(current) !== current) {
    if (seen.has(current)) {
      throw new Error(`Stock-code alias cycle at ${current}`);
    }

    seen.add(current);
    current = aliases.get(current);
  }

  return current;
}

function readMerged(codes, read, key = (row) => row.date) {
  const rows = new Map();

  for (const code of codes) {
    for (const row of read(code)) {
      rows.set(key(row), row);
    }
  }

  return [...rows.values()].sort((a, b) => key(a).localeCompare(key(b)));
}

// Some filings state EPS in another unit than the other figures. It is corrected only when that brings it close to
// the profit per share. Other gaps, such as a factor of 100, stay as filed.
export function fixEpsUnit(report, listedShares) {
  const perShare = report.net_profit / listedShares;
  const steps = Math.round(Math.log(Math.abs(report.eps / perShare)) / Math.log(1000));

  if (!steps || !Number.isFinite(steps)) {
    return report;
  }

  const eps = steps > 0 ? report.eps / 1000 ** steps : report.eps * 1000 ** -steps;
  const ratio = Math.abs(eps / perShare);

  return ratio >= 1 / 3 && ratio <= 3 ? { ...report, eps: Number(eps.toPrecision(12)) } : report;
}

let tradingDaysCache;

// Every day of the exchange has a level of its main index.
function tradingDays() {
  tradingDaysCache ??= readIndexHistory('ihsg').map((point) => point.date);

  return tradingDaysCache;
}

function buildStock(row, codes = [row.code]) {
  const idxRows = readMerged(codes, readIdxHistory);
  const yahooRows = readMerged(codes, readYahooHistory);
  const splits = readMerged(codes, readSplits);
  const dividends = dedupeDividends([...codes].reverse().flatMap(readDividends), splits);
  const shareholders = readMerged(codes, readShareholders, (holder) => `${holder.date}:${holder.holder}`);
  const investorTypes = readMerged(codes, readInvestorTypes);
  const history = mergeAndAdjustHistory({ idxRows, yahooRows, splits, dividends, tradingDays: tradingDays() });
  const lastIdx = idxRows.at(-1) ?? null;
  const last = history.at(-1) ?? null;
  const listedShares = toNumber(row.listed_shares) ?? lastIdx?.listed_shares ?? null;
  const financials = readMerged(codes, readFinancials, (report) => `${report.period_end}:${report.period}`)
    // The shares of that time, because a split or new shares change the count.
    .map((report) => fixEpsUnit(
      report,
      idxRows.findLast((point) => point.date <= report.period_end && point.listed_shares > 0)?.listed_shares
        ?? listedShares,
    ));
  const close = lastIdx?.close ?? last?.close ?? null;
  const ratios = computeRatios({ financials, close, listedShares });

  return {
    code: row.code,
    name: row.name,
    sector: row.sector || null,
    sub_sector: row.sub_sector || null,
    industry: row.industry || null,
    sub_industry: row.sub_industry || null,
    board: row.board || null,
    listing_date: row.listing_date || null,
    listed_shares: listedShares,
    status: row.status || 'active',
    delisting_date: row.delisting_date || null,
    website: row.website || null,
    last_date: last?.date ?? null,
    close,
    adj_close: last?.adj_close ?? null,
    change: lastIdx?.change ?? null,
    volume: last?.volume ?? null,
    value: lastIdx?.value ?? null,
    market_value: close !== null && listedShares !== null ? close * listedShares : null,
    return_1y: oneYearReturn(history),
    pe_ratio: ratios.pe_ratio,
    pb_ratio: ratios.pb_ratio,
    roe: ratios.roe,
    eps_ttm: ratios.eps_ttm,
    eps_currency: ratios.eps_ttm === null ? null : ratios.currency,
    ratios,
    history: history.map(({ listed_shares: _shares, previous: _previous, change: _change, ...point }) => point),
    dividends,
    splits,
    financials,
    shareholders,
    investor_types: investorTypes,
  };
}

let stocksCache;

export function allStocks() {
  if (!stocksCache) {
    const registry = oldCodes();
    const masters = readTable(STOCKS_FILE).filter((row) => row.code);
    const knownCodes = new Set([...registry.map((row) => row.code), ...masters.map((row) => row.code)]);

    const canonicalByCode = new Map([...knownCodes].map((code) => [code, canonicalCode(code, registry)]));

    stocksCache = masters
      .filter((row) => canonicalByCode.get(row.code) === row.code)
      .map((row) => {
        const aliases = [...knownCodes].filter((code) => code !== row.code && canonicalByCode.get(code) === row.code);

        return buildStock(row, [...aliases, row.code]);
      })
      .sort((a, b) => a.code.localeCompare(b.code));
  }

  return stocksCache;
}

export function stockSummary(stock) {
  const { history, dividends, splits, financials, shareholders, investor_types: _it, ratios: _r, ...summary } = stock;

  return summary;
}

export function latestDataDate() {
  return allStocks().reduce((latest, stock) => (stock.last_date && stock.last_date > latest ? stock.last_date : latest), '') || null;
}

export function oldCodes() {
  return readTable(CODES_FILE).filter((row) => row.code);
}

export function readIndexHistory(id) {
  return readTable(path.join(INDICES_DIR, `${id}.csv`))
    .map((row) => ({ date: row.date, value: toNumber(row.value) }))
    .filter((point) => point.date && point.value !== null)
    .sort((a, b) => a.date.localeCompare(b.date));
}

let indicesCache;

export function allIndices() {
  if (!indicesCache) {
    const metadata = existsSync(INDICES_META_FILE) ? JSON.parse(readFileSync(INDICES_META_FILE, 'utf8')) : [];

    indicesCache = metadata
      .map((entry) => {
        const series = readIndexHistory(entry.id);
        const last = series.at(-1) ?? null;

        return {
          id: entry.id,
          code: entry.code,
          name: entry.name,
          source: entry.source || 'IDX',
          start_date: series[0]?.date ?? entry.start_date ?? null,
          last_date: last?.date ?? null,
          value: last?.value ?? null,
          return_1y: oneYearReturn(series.map((point) => ({ date: point.date, close: point.value, adj_close: point.value }))),
          series,
        };
      })
      .sort((a, b) => {
        if (a.id === 'ihsg') {
          return -1;
        }

        if (b.id === 'ihsg') {
          return 1;
        }

        return a.id.localeCompare(b.id);
      });
  }

  return indicesCache;
}

export function indexSummary(index) {
  const { series: _series, ...summary } = index;

  return summary;
}

export const CSV_COLUMNS = [
  'code', 'name', 'sector', 'sub_sector', 'board', 'status', 'last_date',
  'close', 'adj_close', 'change', 'volume', 'value', 'market_value',
  'return_1y', 'pe_ratio', 'pb_ratio', 'roe', 'eps_ttm', 'eps_currency',
];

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
