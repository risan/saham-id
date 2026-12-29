import fs from 'node:fs/promises';
import path from 'node:path';
import {
  HttpError, mergeRowsByDate, readCsvRecords, readCsvRows, reportFailures, runPool, sleep, toCsv, withRetries, writeFileAtomic,
} from './lib.js';

const DATA_DIR = path.join(import.meta.dirname, '..', 'data');
const STOCKS_FILE = path.join(DATA_DIR, 'idx', 'stocks.csv');
const YAHOO_HOSTS = ['https://query2.finance.yahoo.com', 'https://query1.finance.yahoo.com'];
const USER_AGENT = 'Mozilla/5.0 (X11; Linux x86_64) saham-id-scraper';
const WIB_OFFSET_SECONDS = 7 * 60 * 60;
const REQUEST_DELAY_MS = 500;
const REQUEST_TIMEOUT_MS = 60 * 1000;
const CONCURRENCY = 2;
// Yahoo computes the adjusted closes again on every request, so their last digits move without any market change.
const ADJ_CLOSE_NOISE = 1e-4;

export const PRICE_HEADER = ['date', 'open', 'high', 'low', 'close', 'adj_close', 'volume'];
export const DIVIDEND_HEADER = ['ex_date', 'amount', 'currency', 'source'];
export const SPLIT_HEADER = ['date', 'numerator', 'denominator', 'source'];

const round = (value, digits) => Number(value.toFixed(digits));

// Yahoo stamps each IDX day at 09:00 WIB (02:00 UTC); adding the +7h exchange offset gives the trading date.
export const toWibDate = (timestampSeconds) => new Date((timestampSeconds + WIB_OFFSET_SECONDS) * 1000).toISOString().slice(0, 10);

export class UnknownCodeError extends Error {
  constructor(message) {
    super(message);
    this.retryable = false;
  }
}


const getResult = (json) => {
  const error = json?.chart?.error;

  if (error) {
    if (error.code === 'Not Found') {
      throw new UnknownCodeError(error.description ?? 'Not Found');
    }

    throw new Error(`Yahoo Finance error: ${error.description ?? error.code}`);
  }

  const result = json?.chart?.result?.[0];

  if (!result) {
    throw new Error('Yahoo Finance answer has no result');
  }

  return result;
};

export const parseYahooPrices = (json) => {
  const result = getResult(json);
  const timestamps = result.timestamp ?? [];
  const quote = result.indicators?.quote?.[0];
  const adjClose = result.indicators?.adjclose?.[0]?.adjclose;

  if (!Array.isArray(timestamps) || !quote || !Array.isArray(quote.close)) {
    throw new Error('Yahoo Finance answer has no daily prices');
  }

  const byDate = new Map();

  for (let i = 0; i < timestamps.length; i++) {
    const close = quote.close[i];

    if (!Number.isFinite(timestamps[i]) || !Number.isFinite(close) || close <= 0) {
      continue;
    }

    const adjusted = Number.isFinite(adjClose?.[i]) ? String(round(adjClose[i], 4)) : '';
    const volume = Number.isFinite(quote.volume?.[i]) ? String(quote.volume[i]) : '';
    const [open, high, low] = [quote.open, quote.high, quote.low].map((series) => (Number.isFinite(series?.[i]) ? String(round(series[i], 4)) : ''));

    byDate.set(toWibDate(timestamps[i]), [toWibDate(timestamps[i]), open, high, low, String(round(close, 4)), adjusted, volume]);
  }

  const rows = [...byDate.values()].sort((a, b) => a[0].localeCompare(b[0]));

  if (rows.length === 0) {
    throw new Error('Yahoo Finance answer has no daily price rows');
  }

  return rows;
};

export const parseYahooDividends = (json) => {
  const events = getResult(json).events?.dividends ?? {};

  return Object.entries(events)
    .filter(([, event]) => Number.isFinite(event?.amount) && event.amount > 0)
    .map(([key, event]) => [toWibDate(Number(event.date ?? key)), String(round(event.amount, 6)), 'IDR', 'yahoo'])
    .sort((a, b) => a[0].localeCompare(b[0]));
};

export const parseYahooSplits = (json) => {
  const events = getResult(json).events?.splits ?? {};

  return Object.entries(events)
    .filter(([, event]) => event?.numerator > 0 && event?.denominator > 0)
    .map(([key, event]) => [toWibDate(Number(event.date ?? key)), String(event.numerator), String(event.denominator), 'yahoo'])
    .sort((a, b) => a[0].localeCompare(b[0]));
};

const fetchChart = (code, nowSeconds) => {
  const query = new URLSearchParams({ period1: '0', period2: String(nowSeconds), interval: '1d', events: 'div|split' });
  let attempt = 0;

  return withRetries(async () => {
    const host = YAHOO_HOSTS[attempt++ % YAHOO_HOSTS.length];
    const url = `${host}/v8/finance/chart/${encodeURIComponent(code)}.JK?${query}`;

    try {
      const response = await fetch(url, {
        headers: { Accept: 'application/json', 'User-Agent': USER_AGENT },
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });

      if (response.status === 404) {
        throw new UnknownCodeError(`${code} is not on Yahoo Finance`);
      }

      if (!response.ok) {
        throw new HttpError(url, response.status, response.statusText);
      }

      return await response.json();
    } finally {
      await sleep(REQUEST_DELAY_MS);
    }
  });
};

const mergeYahooDividends = (storedRows, newRows) => {
  const rowsByDate = new Map(storedRows.map((row) => [row[0], row]));

  for (const row of newRows) {
    const stored = rowsByDate.get(row[0]);

    if (stored?.[3]?.toLowerCase() === 'idx') {
      continue;
    }

    rowsByDate.set(row[0], stored ? row.map((value, index) => (value === '' ? stored[index] ?? '' : value)) : row);
  }

  return [...rowsByDate.values()].sort((a, b) => a[0].localeCompare(b[0]));
};

// Keeps the stored row when only the noise of its adjusted close differs.
const mergeYahooPrices = (storedRows, newRows) => {
  const rowsByDate = new Map(storedRows.map((row) => [row[0], row]));
  const changedRows = newRows.filter((row) => {
    const stored = rowsByDate.get(row[0]);

    return !stored
      || row.some((value, column) => column !== 5 && value !== stored[column])
      || Math.abs(row[5] - stored[5]) > Math.abs(stored[5]) * ADJ_CLOSE_NOISE;
  });

  return mergeRowsByDate(storedRows, changedRows);
};

const mergeIntoFile = async (file, header, newRows, merge = mergeRowsByDate) => {
  const merged = merge(await readCsvRows(file), newRows);

  await fs.mkdir(path.dirname(file), { recursive: true });
  await writeFileAtomic(file, toCsv(header, merged));
};

// Parses everything before writing, so a bad answer never changes a stored file.
export const storeChart = async (json, code, dataDir = DATA_DIR) => {
  const prices = parseYahooPrices(json);
  const dividends = parseYahooDividends(json);
  const splits = parseYahooSplits(json);

  await mergeIntoFile(path.join(dataDir, 'yahoo', 'prices', `${code}.csv`), PRICE_HEADER, prices, mergeYahooPrices);

  if (dividends.length > 0) {
    await mergeIntoFile(path.join(dataDir, 'corporate-actions', 'dividends', `${code}.csv`), DIVIDEND_HEADER, dividends, mergeYahooDividends);
  }

  if (splits.length > 0) {
    await mergeIntoFile(path.join(dataDir, 'corporate-actions', 'splits', `${code}.csv`), SPLIT_HEADER, splits);
  }

  return { prices: prices.length, dividends: dividends.length, splits: splits.length };
};

const readCodes = async (argv) => {
  const flagIndex = argv.indexOf('--codes');

  if (flagIndex !== -1) {
    return argv[flagIndex + 1].split(',').map((code) => code.trim().toUpperCase()).filter(Boolean);
  }

  const records = await readCsvRecords(STOCKS_FILE);

  return records.filter((record) => record.status === 'active').map((record) => record.code);
};

const main = async () => {
  const codes = await readCodes(process.argv.slice(2));
  const nowSeconds = Math.floor(Date.now() / 1000);
  const skipped = [];

  if (codes.length === 0) {
    console.log('No codes to fetch');

    return;
  }

  const failures = await runPool({
    items: codes,
    concurrency: CONCURRENCY,
    label: 'yahoo',
    describeItem: (code) => code,
    worker: async (code) => {
      try {
        await storeChart(await fetchChart(code, nowSeconds), code);
      } catch (error) {
        if (error instanceof UnknownCodeError) {
          skipped.push(code);

          return;
        }

        throw error;
      }
    },
  });

  if (skipped.length > 0) {
    console.log(`Not on Yahoo, skipped: ${skipped.join(', ')}`);
  }

  reportFailures(failures, codes.length);
};

if (process.argv[1] === import.meta.filename) {
  await main();
}
