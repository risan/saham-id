import fs from 'node:fs/promises';
import path from 'node:path';
import { HttpError, clearPendingRange, mergeRowsByDate, readCsvRows, readPendingRange, sleep, toCsv, withRetries, writeFileAtomic, writePendingRange } from './lib.js';

const ENDPOINT = 'https://www.idx.id/primary/TradingSummary/GetIndexSummary';
const DATA_DIR = path.join(import.meta.dirname, '..', 'data', 'indices');
const PENDING_FILE = path.join(import.meta.dirname, '..', '.scrape-state', 'indices.json');
const HEADER = ['date', 'value'];
const REQUEST_DELAY_MS = 300;
const REQUEST_TIMEOUT_MS = 60 * 1000;
const DEFAULT_DAYS = 7;
const MAX_DAYS = 15;
const DAY_MS = 24 * 60 * 60 * 1000;
const JAKARTA_OFFSET_MS = 7 * 60 * 60 * 1000;

export const indexId = (code) => (code === 'COMPOSITE' ? 'ihsg' : code.toLowerCase().replaceAll(/[^a-z0-9]+/g, '-'));

const indexName = (code) => (code === 'COMPOSITE' ? 'IHSG (Composite Index)' : code);

const isoDate = (time) => new Date(time).toISOString().slice(0, 10);

const toTime = (date) => Date.parse(`${date}T00:00:00Z`);

const addDays = (date, days) => isoDate(toTime(date) + days * DAY_MS);

const isWeekend = (date) => [0, 6].includes(new Date(toTime(date)).getUTCDay());

// IDX answers for one trading day. A holiday, or a date before its history, has no rows.
export const parseIndexSummary = (json, date) => {
  if (!Array.isArray(json?.data)) {
    throw new Error(`The answer for ${date} has no data list`);
  }

  return json.data
    .filter((row) => row.Date?.slice(0, 10) === date && row.IndexCode && Number(row.Close) > 0)
    .map((row) => ({ code: row.IndexCode, id: indexId(row.IndexCode), value: String(Number(row.Close)) }));
};

export const listDates = (from, to) => {
  const dates = [];

  for (let time = toTime(from); time <= toTime(to); time += DAY_MS) {
    const date = isoDate(time);

    if (!isWeekend(date)) {
      dates.push(date);
    }
  }

  return dates;
};

export const chooseRange = ({ backfillFrom, backfillTo, newestStored, today }) => {
  if (backfillFrom) {
    return { from: backfillFrom, to: backfillTo && backfillTo < today ? backfillTo : today };
  }

  const earliest = isoDate(toTime(today) - (MAX_DAYS - 1) * DAY_MS);

  if (!newestStored) {
    return { from: isoDate(toTime(today) - (DEFAULT_DAYS - 1) * DAY_MS), to: today };
  }

  const next = isoDate(toTime(newestStored) + DAY_MS);

  if (next < earliest) {
    const chunkEnd = isoDate(toTime(next) + (MAX_DAYS - 1) * DAY_MS);

    return { from: next, to: chunkEnd < today ? chunkEnd : today };
  }

  return { from: earliest, to: today };
};

const fetchSummary = (date) => withRetries(async () => {
  const url = `${ENDPOINT}?length=9999&start=0&date=${date.replaceAll('-', '')}`;

  try {
    const response = await fetch(url, {
      headers: { Accept: 'application/json', 'User-Agent': 'Mozilla/5.0 (X11; Linux x86_64) saham-id-scraper' },
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });

    if (!response.ok) {
      throw new HttpError(url, response.status, response.statusText);
    }

    return await response.json();
  } finally {
    await sleep(REQUEST_DELAY_MS);
  }
});

const readMetadata = async (file) => {
  try {
    return JSON.parse(await fs.readFile(file, 'utf8'));
  } catch (error) {
    if (error.code === 'ENOENT') {
      return [];
    }

    throw error;
  }
};

const main = async () => {
  const argv = process.argv.slice(2);
  const backfill = argv.includes('--backfill');
  const fromFlag = argv.indexOf('--from');
  const toFlag = argv.indexOf('--to');
  const from = fromFlag === -1 ? undefined : argv[fromFlag + 1];
  const to = toFlag === -1 ? undefined : argv[toFlag + 1];

  if (backfill && !/^\d{4}-\d{2}-\d{2}$/.test(from ?? '')) {
    throw new Error('--backfill needs --from YYYY-MM-DD');
  }

  if (to && !/^\d{4}-\d{2}-\d{2}$/.test(to)) {
    throw new Error('--to needs YYYY-MM-DD');
  }

  const today = isoDate(Date.now() + JAKARTA_OFFSET_MS);
  const newestStored = (await readCsvRows(path.join(DATA_DIR, 'ihsg.csv'))).at(-1)?.[0];
  let pendingRange = backfill ? null : await readPendingRange(PENDING_FILE);
  const earliestRecentDate = addDays(today, 1 - MAX_DAYS);
  const nextMissingDate = newestStored ? addDays(newestStored, 1) : null;

  if (!backfill && !pendingRange && nextMissingDate && nextMissingDate < earliestRecentDate) {
    pendingRange = { from: nextMissingDate };
    await writePendingRange(PENDING_FILE, pendingRange);
  }

  const scrapeRange = async (range) => {
    const rowsById = new Map();
    const codesById = new Map();
    const dates = listDates(range.from, range.to);
    let requestCount = 0;

    // Every fetch happens before the first write, so one failed request leaves the stored files as they were.
    for (const date of dates) {
      requestCount++;

      for (const { code, id, value } of parseIndexSummary(await fetchSummary(date), date)) {
        codesById.set(id, code);
        rowsById.set(id, [...(rowsById.get(id) ?? []), [date, value]]);
      }
    }

    console.log(`${requestCount} requests, ${rowsById.size} indices with rows, range ${range.from}..${range.to}`);

    if (rowsById.size === 0) {
      return;
    }

    const metadataFile = path.join(DATA_DIR, 'indices.json');
    const metadata = new Map((await readMetadata(metadataFile)).map((entry) => [entry.id, entry]));

    for (const [id, newRows] of rowsById) {
      const file = path.join(DATA_DIR, `${id}.csv`);
      const rows = mergeRowsByDate(await readCsvRows(file), newRows);
      const code = codesById.get(id);

      await writeFileAtomic(file, toCsv(HEADER, rows));

      metadata.set(id, { id, code, name: indexName(code), source: 'IDX', start_date: rows[0][0] });
    }

    const sorted = [...metadata.values()].sort((a, b) => a.id.localeCompare(b.id));

    await writeFileAtomic(metadataFile, `${JSON.stringify(sorted, null, 2)}\n`);
  };

  if (pendingRange) {
    const chunkEnd = addDays(pendingRange.from, MAX_DAYS - 1);
    const chunkTo = chunkEnd < today ? chunkEnd : today;

    try {
      await scrapeRange({ from: pendingRange.from, to: chunkTo });

      if (chunkTo < today) {
        await writePendingRange(PENDING_FILE, { from: addDays(chunkTo, 1) });
      } else {
        await clearPendingRange(PENDING_FILE);
      }
    } catch (error) {
      console.error(`Catch-up range ${pendingRange.from}..${chunkTo} failed: ${error.message}`);
      process.exitCode = 1;
    }
  }

  const recentRange = backfill
    ? chooseRange({ backfillFrom: from, backfillTo: to, today })
    : pendingRange
      ? { from: earliestRecentDate, to: today }
      : chooseRange({ newestStored, today });

  try {
    await scrapeRange(recentRange);
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
};

if (process.argv[1] === import.meta.filename) {
  try {
    await main();
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
