import fs from 'node:fs/promises';
import path from 'node:path';
import { HttpError, clearPendingRange, createTextFetcher, mergeRowsByDate, readCsvRows, readPendingRange, toCsv, writeFileAtomic, writePendingRange } from './lib.js';

const SECURITIES_URL = 'https://www.idx.id/primary/StockData/GetSecuritiesStock?start=0&length=9999&code=&sector=&board=';
const PROFILES_URL = 'https://www.idx.id/primary/ListedCompany/GetCompanyProfiles?start=0&length=9999';
const SUMMARY_URL = 'https://www.idx.id/primary/TradingSummary/GetStockSummary?length=9999&start=0&date=';

const DATA_DIR = 'data/idx';
const STOCKS_FILE = `${DATA_DIR}/stocks.csv`;
const PRICES_DIR = `${DATA_DIR}/prices`;
const CODES_FILE = 'data/stock-codes.csv';
const PENDING_FILE = path.join(import.meta.dirname, '..', '.scrape-state', 'idx.json');

export const STOCKS_HEADER = 'code,name,sector,sub_sector,industry,sub_industry,board,listing_date,listed_shares,status,delisting_date,website';
export const PRICES_HEADER = 'date,open,high,low,close,previous,change,volume,value,frequency,foreign_buy,foreign_sell,listed_shares,tradable_shares,bid,offer,non_regular_volume,non_regular_value';
const CODES_HEADER = 'code,first_published,current_code';

const DEFAULT_DAYS = 7;
const MAX_DAYS = 15;
const DAY_IN_MS = 24 * 60 * 60 * 1000;

const text = (value) => String(value ?? '').trim();
const number = (value) => (value === null || value === undefined || value === '' ? '' : String(value));
const normalizedName = (value) => text(value).toUpperCase().replace(/[^A-Z0-9]/g, '');

const isIssuerName = (sector, name) => {
  const value = text(sector);

  return /(?:^|\s)TBK\.?$/i.test(value) || (value !== '' && normalizedName(value) === normalizedName(name));
};

const day = (value) => {
  const date = text(value).slice(0, 10);

  return date === '0001-01-01' ? '' : date;
};

export class BlockedError extends Error {}

export const parseAnswer = (body) => {
  let answer;

  try {
    answer = JSON.parse(body);
  } catch {
    throw new BlockedError('IDX did not answer with JSON');
  }

  if (!Array.isArray(answer?.data)) {
    throw new BlockedError('IDX answer has no data list');
  }

  return answer.data;
};

export const parseSecurities = (body) => parseAnswer(body).map((item) => ({
  code: text(item.Code).toUpperCase(),
  name: text(item.Name),
  listingDate: day(item.ListingDate),
  listedShares: number(item.Shares),
  board: text(item.ListingBoard),
}));

export const parseProfiles = (body) => parseAnswer(body).map((item) => {
  const name = text(item.NamaEmiten);
  const sector = text(item.Sektor);

  return {
    code: text(item.KodeEmiten).toUpperCase(),
    name,
    sector: isIssuerName(sector, name) ? '' : sector,
    subSector: text(item.SubSektor),
    industry: text(item.Industri),
    subIndustry: text(item.SubIndustri),
    board: text(item.PapanPencatatan),
    listingDate: day(item.TanggalPencatatan),
    website: text(item.Website),
  };
});

export const parsePrices = (body) => parseAnswer(body).map((item) => ({
  code: text(item.StockCode).toUpperCase(),
  name: text(item.StockName),
  listedShares: number(item.ListedShares),
  delistingDate: day(item.DelistingDate),
  row: [
    day(item.Date),
    number(item.OpenPrice),
    number(item.High),
    number(item.Low),
    number(item.Close),
    number(item.Previous),
    number(item.Change),
    number(item.Volume),
    number(item.Value),
    number(item.Frequency),
    number(item.ForeignBuy),
    number(item.ForeignSell),
    number(item.ListedShares),
    number(item.TradebleShares),
    number(item.Bid),
    number(item.Offer),
    number(item.NonRegularVolume),
    number(item.NonRegularValue),
  ],
}));

// Both lists describe the same shares; a share missing from one still gets a row from the other.
// summaryMetaByCode covers extra share classes on the newest trading day (like GOTOM) and historical delisted codes.
export const mergeMasterList = (storedRows, securities, profiles, summaryMetaByCode = new Map()) => {
  const profilesByCode = new Map(profiles.map((profile) => [profile.code, profile]));
  const securitiesByCode = new Map(securities.map((security) => [security.code, security]));
  const storedByCode = new Map(storedRows.map((row) => [row[0], row]));
  const activeCodes = new Set([...securitiesByCode.keys(), ...profilesByCode.keys()]);

  for (const [code, meta] of summaryMetaByCode) {
    if (meta.active) {
      activeCodes.add(code);
    }
  }

  const allCodes = new Set([...activeCodes, ...summaryMetaByCode.keys()]);
  const rows = [];

  for (const code of allCodes) {
    const security = securitiesByCode.get(code) ?? {};
    const profile = profilesByCode.get(code) ?? {};
    const summary = summaryMetaByCode.get(code) ?? {};
    const stored = storedByCode.get(code) ?? [];

    if (!activeCodes.has(code)) {
      const delistingDate = summary.delistingDate || stored[10] || '';
      const hasSummaryData = summaryMetaByCode.size > 0;
      const status = delistingDate ? 'delisted' : hasSummaryData ? 'delisted' : stored[9] || 'delisted';

      rows.push([
        code,
        stored[1] || summary.name || '',
        stored[2] || '',
        stored[3] || '',
        stored[4] || '',
        stored[5] || '',
        stored[6] || '',
        stored[7] || '',
        stored[8] || summary.listedShares || '',
        status,
        delistingDate,
        stored[11] || '',
      ]);
      continue;
    }

    rows.push([
      code,
      security.name || profile.name || summary.name || stored[1] || '',
      profile.sector || stored[2] || '',
      profile.subSector || stored[3] || '',
      profile.industry || stored[4] || '',
      profile.subIndustry || stored[5] || '',
      security.board || profile.board || stored[6] || '',
      security.listingDate || profile.listingDate || stored[7] || '',
      security.listedShares || summary.listedShares || stored[8] || '',
      'active',
      '',
      profile.website || stored[11] || '',
    ]);
  }

  // Some listed share classes only appear in the daily summary, so omission alone does not prove delisting.
  for (const stored of storedRows) {
    if (!allCodes.has(stored[0])) {
      const delistingDate = stored[10] ?? '';
      const hasSummaryData = summaryMetaByCode.size > 0;
      const status = delistingDate ? 'delisted' : hasSummaryData ? 'delisted' : stored[9] || 'active';

      rows.push([...stored.slice(0, 9), status, delistingDate, stored[11] ?? '']);
    }
  }

  return rows.sort((a, b) => a[0].localeCompare(b[0]));
};

export const addDays = (isoDate, days) => new Date(Date.parse(isoDate) + days * DAY_IN_MS).toISOString().slice(0, 10);

export const jakartaToday = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(new Date());

export const isCurrentSummaryDate = ({ date, today, backfill, hasFailures = false }) => Boolean(!backfill && !hasFailures && date && date >= addDays(today, 1 - MAX_DAYS));

const isWeekend = (isoDate) => [0, 6].includes(new Date(`${isoDate}T00:00:00Z`).getUTCDay());

export const datesToFetch = ({ newestStored, today, from, to }) => {
  let first;
  let last = to ?? today;

  if (from) {
    first = from;
  } else if (newestStored) {
    const next = addDays(newestStored, 1);
    const earliestAllowed = addDays(today, 1 - MAX_DAYS);

    if (next < earliestAllowed) {
      first = next;
      const chunkEnd = addDays(first, MAX_DAYS - 1);

      if (chunkEnd < last) {
        last = chunkEnd;
      }
    } else {
      first = earliestAllowed;
    }
  } else {
    first = addDays(today, 1 - DEFAULT_DAYS);
  }

  const dates = [];

  for (let date = first; date <= last; date = addDays(date, 1)) {
    if (!isWeekend(date)) {
      dates.push(date);
    }
  }

  return dates;
};

const readNewestStoredDate = async (pricesDir) => {
  let files;

  try {
    files = await fs.readdir(pricesDir);
  } catch (error) {
    if (error.code === 'ENOENT') {
      return null;
    }

    throw error;
  }

  let newest = null;

  for (const file of files.filter((name) => name.endsWith('.csv'))) {
    const lines = (await fs.readFile(path.join(pricesDir, file), 'utf8')).trimEnd().split('\n');
    const date = lines.at(-1).split(',')[0];

    if (/^\d{4}-\d{2}-\d{2}$/.test(date) && (!newest || date > newest)) {
      newest = date;
    }
  }

  return newest;
};

const createFetcher = () => createTextFetcher({
  headers: { 'User-Agent': 'Mozilla/5.0 (X11; Linux x86_64) saham-id-scraper', Accept: 'application/json' },
  timeoutMs: 60000,
  delayMs: 300,
});

export const updateMasterList = async ({ fetchText, stocksFile = STOCKS_FILE, summaryMetaByCode = new Map() }) => {
  const securities = parseSecurities(await fetchText(SECURITIES_URL));
  const profiles = parseProfiles(await fetchText(PROFILES_URL));

  if (securities.length === 0 || profiles.length === 0) {
    throw new BlockedError('IDX answered an empty master list');
  }

  const rows = mergeMasterList(await readCsvRows(stocksFile), securities, profiles, summaryMetaByCode);

  await fs.mkdir(path.dirname(stocksFile), { recursive: true });
  await writeFileAtomic(stocksFile, toCsv(STOCKS_HEADER.split(','), rows));

  return rows.map((row) => row[0]);
};

// Returns the days that IDX answered, so a failure on a later day still saves the earlier ones.
export const fetchPrices = async ({ fetchText, dates }) => {
  const rowsByCode = new Map();
  const metaByCode = new Map();
  const failures = [];
  let newestAnsweredDate = null;

  for (const date of dates) {
    let entries;

    try {
      entries = parsePrices(await fetchText(`${SUMMARY_URL}${date.replaceAll('-', '')}`));
    } catch (error) {
      failures.push(`${date}: ${error.message}`);

      break;
    }

    if (entries.length > 0 && (!newestAnsweredDate || date > newestAnsweredDate)) {
      newestAnsweredDate = date;
    }

    for (const { code, name, listedShares, delistingDate, row } of entries) {
      if (!rowsByCode.has(code)) {
        rowsByCode.set(code, []);
      }

      rowsByCode.get(code).push(row);

      const previous = metaByCode.get(code);

      if (!previous || date >= previous.lastDate) {
        metaByCode.set(code, {
          name: name || previous?.name || '',
          listedShares: listedShares || previous?.listedShares || '',
          delistingDate: delistingDate || previous?.delistingDate || '',
          lastDate: date,
          active: false,
        });
      }
    }
  }

  if (newestAnsweredDate) {
    for (const meta of metaByCode.values()) {
      meta.active = meta.lastDate === newestAnsweredDate;
    }
  }

  return { rowsByCode, metaByCode, failures, newestAnsweredDate };
};

// Adds share classes present in GetStockSummary but missing from GetSecuritiesStock/GetCompanyProfiles
// (such as GOTOM), and records historical delisted codes encountered during backfill.
export const reconcileMasterListFromSummary = async ({ metaByCode, isNewestDayCurrent = true, stocksFile = STOCKS_FILE }) => {
  if (!metaByCode || metaByCode.size === 0) {
    return 0;
  }

  const stored = await readCsvRows(stocksFile);
  const byCode = new Map(stored.map((row) => [row[0], row]));
  let changed = 0;

  for (const [code, meta] of metaByCode) {
    const existing = byCode.get(code);

    if (existing) {
      let updated = false;
      const next = [...existing];

      if (!next[1] && meta.name) {
        next[1] = meta.name;
        updated = true;
      }

      if (!next[8] && meta.listedShares) {
        next[8] = meta.listedShares;
        updated = true;
      }

      if (isNewestDayCurrent && meta.active && next[9] !== 'active') {
        next[9] = 'active';
        next[10] = '';
        updated = true;
      }

      if (!meta.active && meta.delistingDate && (next[9] !== 'delisted' || next[10] !== meta.delistingDate)) {
        next[9] = 'delisted';
        next[10] = meta.delistingDate;
        updated = true;
      }

      if (updated) {
        byCode.set(code, next);
        changed++;
      }

      continue;
    }

    const status = isNewestDayCurrent && meta.active ? 'active' : 'delisted';

    byCode.set(code, [
      code,
      meta.name || '',
      '',
      '',
      '',
      '',
      '',
      '',
      meta.listedShares || '',
      status,
      status === 'delisted' ? (meta.delistingDate || '') : '',
      '',
    ]);
    changed++;
  }

  if (changed === 0) {
    return 0;
  }

  const rows = [...byCode.values()].sort((a, b) => a[0].localeCompare(b[0]));

  await writeFileAtomic(stocksFile, toCsv(STOCKS_HEADER.split(','), rows));

  return changed;
};

export const storePrices = async (rowsByCode, pricesDir = PRICES_DIR) => {
  await fs.mkdir(pricesDir, { recursive: true });

  for (const [code, rows] of rowsByCode) {
    const file = path.join(pricesDir, `${code}.csv`);

    await writeFileAtomic(file, toCsv(PRICES_HEADER.split(','), mergeRowsByDate(await readCsvRows(file), rows)));
  }
};

export const updateCodes = async (codes, today, codesFile = CODES_FILE) => {
  const stored = await readCsvRows(codesFile);
  const known = new Set(stored.map((row) => row[0]));
  const added = [...codes].filter((code) => !known.has(code)).map((code) => [code, today, code]);

  if (added.length === 0) {
    return;
  }

  const rows = [...stored, ...added].sort((a, b) => a[0].localeCompare(b[0]));

  await fs.mkdir(path.dirname(codesFile), { recursive: true });
  await writeFileAtomic(codesFile, toCsv(CODES_HEADER.split(','), rows));
};

const readOption = (name) => {
  const index = process.argv.indexOf(name);

  return index === -1 ? undefined : process.argv[index + 1];
};

const main = async () => {
  const { fetchText } = createFetcher();
  const today = jakartaToday();
  const backfill = process.argv.includes('--backfill');
  const from = backfill ? readOption('--from') : undefined;
  const to = backfill ? readOption('--to') : undefined;

  if (backfill && !/^\d{4}-\d{2}-\d{2}$/.test(from ?? '')) {
    throw new Error('--backfill needs --from YYYY-MM-DD');
  }

  if (to && !/^\d{4}-\d{2}-\d{2}$/.test(to)) {
    throw new Error('--to needs YYYY-MM-DD');
  }

  const newestStored = await readNewestStoredDate(PRICES_DIR);
  let pendingRange = backfill ? null : await readPendingRange(PENDING_FILE);
  const earliestRecentDate = addDays(today, 1 - MAX_DAYS);
  const nextMissingDate = newestStored ? addDays(newestStored, 1) : null;

  if (!backfill && !pendingRange && nextMissingDate && nextMissingDate < earliestRecentDate) {
    pendingRange = { from: nextMissingDate };
    await writePendingRange(PENDING_FILE, pendingRange);
  }

  const runRange = async (dates) => {
    const result = await fetchPrices({ fetchText, dates });

    await storePrices(result.rowsByCode);
    await updateCodes(result.rowsByCode.keys(), today);

    return result;
  };
  const failures = [];
  const changedCodes = new Set();

  if (pendingRange) {
    const chunkEnd = addDays(pendingRange.from, MAX_DAYS - 1);
    const chunkTo = chunkEnd < today ? chunkEnd : today;
    const catchupDates = datesToFetch({ from: pendingRange.from, to: chunkTo, today });
    const catchup = await runRange(catchupDates);

    for (const code of catchup.rowsByCode.keys()) {
      changedCodes.add(code);
    }

    failures.push(...catchup.failures);

    if (catchup.failures.length === 0) {
      if (chunkTo < today) {
        await writePendingRange(PENDING_FILE, { from: addDays(chunkTo, 1) });
      } else {
        await clearPendingRange(PENDING_FILE);
      }
    }
  }

  const dates = backfill
    ? datesToFetch({ newestStored: null, today, from, to })
    : pendingRange
      ? datesToFetch({ from: earliestRecentDate, to: today, today })
      : datesToFetch({ newestStored, today });
  const current = await runRange(dates);

  for (const code of current.rowsByCode.keys()) {
    changedCodes.add(code);
  }

  failures.push(...current.failures);

  const summaryIsCurrent = isCurrentSummaryDate({
    date: current.newestAnsweredDate,
    today,
    backfill,
    hasFailures: current.failures.length > 0,
  });

  try {
    const summaryMetaByCode = summaryIsCurrent ? current.metaByCode : new Map();
    const codes = await updateMasterList({ fetchText, summaryMetaByCode });

    await updateCodes(codes, today);
    console.log(`Master list: ${codes.length} shares`);
  } catch (error) {
    console.log(`::warning::IDX master list not updated: ${error.message}`);
    process.exitCode = 1;
  }

  const isNewestDayCurrent = Boolean(summaryIsCurrent && (!newestStored || current.newestAnsweredDate >= newestStored));
  const reconciled = await reconcileMasterListFromSummary({ metaByCode: current.metaByCode, isNewestDayCurrent });

  console.log(`Prices: ${changedCodes.size} shares updated; asked ${dates.length} recent days${pendingRange ? ` plus ${pendingRange.from} catch-up days` : ''}; ${reconciled} master rows reconciled`);

  for (const failure of failures) {
    console.log(`::warning::IDX prices not updated, ${failure}`);
    process.exitCode = 1;
  }
};

if (process.argv[1] === import.meta.filename) {
  main().catch((error) => {
    console.log(`::warning::${error instanceof HttpError ? error.message : error.stack}`);
    process.exitCode = 1;
  });
}
