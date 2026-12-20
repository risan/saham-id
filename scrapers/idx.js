import fs from 'node:fs/promises';
import path from 'node:path';
import { HttpError, createTextFetcher, mergeRowsByDate, readCsvRows, toCsv, writeFileAtomic } from './lib.js';

const SECURITIES_URL = 'https://www.idx.id/primary/StockData/GetSecuritiesStock?start=0&length=9999&code=&sector=&board=';
const PROFILES_URL = 'https://www.idx.id/primary/ListedCompany/GetCompanyProfiles?start=0&length=9999';
const SUMMARY_URL = 'https://www.idx.id/primary/TradingSummary/GetStockSummary?length=9999&start=0&date=';

const DATA_DIR = 'data/idx';
const STOCKS_FILE = `${DATA_DIR}/stocks.csv`;
const PRICES_DIR = `${DATA_DIR}/prices`;
const CODES_FILE = 'data/stock-codes.csv';

export const STOCKS_HEADER = 'code,name,sector,sub_sector,industry,sub_industry,board,listing_date,listed_shares,status,delisting_date,website';
export const PRICES_HEADER = 'date,open,high,low,close,previous,change,volume,value,frequency,foreign_buy,foreign_sell,listed_shares,tradable_shares,bid,offer,non_regular_volume,non_regular_value';
const CODES_HEADER = 'code,first_published,current_code';

const DEFAULT_DAYS = 7;
const MAX_DAYS = 15;
const DAY_IN_MS = 24 * 60 * 60 * 1000;

const text = (value) => String(value ?? '').trim();
const number = (value) => (value === null || value === undefined || value === '' ? '' : String(value));
const day = (value) => text(value).slice(0, 10);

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

export const parseProfiles = (body) => parseAnswer(body).map((item) => ({
  code: text(item.KodeEmiten).toUpperCase(),
  name: text(item.NamaEmiten),
  sector: text(item.Sektor),
  subSector: text(item.SubSektor),
  industry: text(item.Industri),
  subIndustry: text(item.SubIndustri),
  board: text(item.PapanPencatatan),
  listingDate: day(item.TanggalPencatatan),
  website: text(item.Website),
}));

export const parsePrices = (body) => parseAnswer(body).map((item) => ({
  code: text(item.StockCode).toUpperCase(),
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
export const mergeMasterList = (storedRows, securities, profiles) => {
  const profilesByCode = new Map(profiles.map((profile) => [profile.code, profile]));
  const securitiesByCode = new Map(securities.map((security) => [security.code, security]));
  const storedByCode = new Map(storedRows.map((row) => [row[0], row]));
  const codes = new Set([...securitiesByCode.keys(), ...profilesByCode.keys()]);
  const rows = [];

  for (const code of codes) {
    const security = securitiesByCode.get(code) ?? {};
    const profile = profilesByCode.get(code) ?? {};
    const stored = storedByCode.get(code) ?? [];

    rows.push([
      code,
      security.name || profile.name || stored[1] || '',
      profile.sector || stored[2] || '',
      profile.subSector || stored[3] || '',
      profile.industry || stored[4] || '',
      profile.subIndustry || stored[5] || '',
      security.board || profile.board || stored[6] || '',
      security.listingDate || profile.listingDate || stored[7] || '',
      security.listedShares || stored[8] || '',
      'active',
      '',
      profile.website || stored[11] || '',
    ]);
  }

  for (const stored of storedRows) {
    if (!codes.has(stored[0])) {
      rows.push([...stored.slice(0, 9), 'delisted', stored[10] ?? '', stored[11] ?? '']);
    }
  }

  return rows.sort((a, b) => a[0].localeCompare(b[0]));
};

export const addDays = (isoDate, days) => new Date(Date.parse(isoDate) + days * DAY_IN_MS).toISOString().slice(0, 10);

export const jakartaToday = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(new Date());

const isWeekend = (isoDate) => [0, 6].includes(new Date(`${isoDate}T00:00:00Z`).getUTCDay());

export const datesToFetch = ({ newestStored, today, from, to }) => {
  let first;
  let last = to ?? today;

  if (from) {
    first = from;
  } else if (newestStored) {
    first = addDays(newestStored, 1);

    const earliestAllowed = addDays(today, 1 - MAX_DAYS);

    if (first < earliestAllowed) {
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

export const updateMasterList = async ({ fetchText, stocksFile = STOCKS_FILE }) => {
  const securities = parseSecurities(await fetchText(SECURITIES_URL));
  const profiles = parseProfiles(await fetchText(PROFILES_URL));

  if (securities.length === 0 || profiles.length === 0) {
    throw new BlockedError('IDX answered an empty master list');
  }

  const rows = mergeMasterList(await readCsvRows(stocksFile), securities, profiles);

  await fs.mkdir(path.dirname(stocksFile), { recursive: true });
  await writeFileAtomic(stocksFile, toCsv(STOCKS_HEADER.split(','), rows));

  return rows.map((row) => row[0]);
};

// Returns the days that IDX answered, so a failure on a later day still saves the earlier ones.
export const fetchPrices = async ({ fetchText, dates }) => {
  const rowsByCode = new Map();
  const failures = [];

  for (const date of dates) {
    let entries;

    try {
      entries = parsePrices(await fetchText(`${SUMMARY_URL}${date.replaceAll('-', '')}`));
    } catch (error) {
      failures.push(`${date}: ${error.message}`);

      break;
    }

    for (const { code, row } of entries) {
      if (!rowsByCode.has(code)) {
        rowsByCode.set(code, []);
      }

      rowsByCode.get(code).push(row);
    }
  }

  return { rowsByCode, failures };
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

  try {
    const codes = await updateMasterList({ fetchText });

    await updateCodes(codes, today);
    console.log(`Master list: ${codes.length} shares`);
  } catch (error) {
    console.log(`::warning::IDX master list not updated: ${error.message}`);
    process.exitCode = 1;
  }

  const from = backfill ? readOption('--from') : undefined;
  const newestStored = backfill ? null : await readNewestStoredDate(PRICES_DIR);
  const dates = datesToFetch({ newestStored, today, from, to: backfill ? readOption('--to') : undefined });
  const { rowsByCode, failures } = await fetchPrices({ fetchText, dates });

  await storePrices(rowsByCode);
  await updateCodes(rowsByCode.keys(), today);
  console.log(`Prices: ${dates.length} days asked, ${rowsByCode.size} shares updated`);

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
