import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  createTextFetcher,
  mergeRowsByDate,
  readCsvRecords,
  readCsvRows,
  reportFailures,
  runPool,
  stopAfterForbidden,
  toCsv,
  writeFileAtomic,
} from './lib.js';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const HEADER = ['date', 'holder', 'shares', 'percentage', 'source'];
const DIVIDEND_HEADER = ['ex_date', 'amount', 'currency', 'source'];
const SOURCE = 'IDX';
const PROFILE_URL = 'https://www.idx.id/primary/ListedCompany/GetCompanyProfilesDetail';
const CONCURRENCY = 2;
const DELAY_MS = 500;
const MAX_FORBIDDEN_IN_A_ROW = 25;

export const todayInJakarta = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Jakarta' });

// IDX publishes no date for this list, so the snapshot date is the day we fetched it.
export const parseHolders = (text, date) => {
  const profile = JSON.parse(text);

  if (!Array.isArray(profile.PemegangSaham)) {
    throw new Error('response has no PemegangSaham list');
  }

  const rows = profile.PemegangSaham
    .filter((holder) => holder.Nama && Number.isFinite(holder.Jumlah))
    .map((holder) => [date, holder.Nama.trim(), String(holder.Jumlah), String(holder.Persentase ?? ''), SOURCE]);

  if (rows.length === 0) {
    throw new Error('response has no valid shareholder rows');
  }

  return rows;
};

export const parseDividends = (text) => {
  const profile = JSON.parse(text);

  if (!Array.isArray(profile.Dividen)) {
    return [];
  }

  const byDate = new Map();

  for (const item of profile.Dividen) {
    const exDate = String(item.TanggalExRegulerDanNegosiasi ?? '').slice(0, 10);
    const amount = Number(item.CashDividenPerSaham);

    if (!/^\d{4}-\d{2}-\d{2}$/.test(exDate) || exDate === '0001-01-01' || !Number.isFinite(amount) || amount <= 0) {
      continue;
    }

    const currency = String(item.CashDividenPerSahamMU ?? 'IDR').trim().toUpperCase() || 'IDR';

    byDate.set(exDate, [exDate, String(amount), currency, 'idx']);
  }

  return [...byDate.values()].sort((a, b) => a[0].localeCompare(b[0]));
};

// A new source/date pair replaces only the matching stored pair; other sources and dates stay.
// Only changes are kept: a snapshot with the same figures as the one before it from its source is left out.
export const mergeSnapshots = (storedRows, newRows) => {
  const newSnapshots = new Set(newRows.map((row) => `${row[0]}:${row[4]}`));
  const kept = storedRows.filter((row) => !newSnapshots.has(`${row[0]}:${row[4]}`));
  const rows = [...kept, ...newRows].sort((a, b) => a[0].localeCompare(b[0]));
  const latestBySource = new Map();

  return [...Map.groupBy(rows, (row) => `${row[0]}:${row[4]}`).values()]
    .filter((snapshot) => {
      const source = snapshot[0][4];
      const figures = JSON.stringify(snapshot.map((row) => row.slice(1)).sort());
      const changed = latestBySource.get(source) !== figures;

      latestBySource.set(source, figures);

      return changed;
    })
    .flat();
};

export const scrapeCode = async ({ code, fetchText, dir, dividendsDir, date }) => {
  const text = await fetchText(`${PROFILE_URL}?KodeEmiten=${encodeURIComponent(code)}&language=id-id`);
  const newRows = parseHolders(text, date);
  const dividends = parseDividends(text);

  if (newRows.length > 0) {
    const file = path.join(dir, `${code}.csv`);
    const merged = mergeSnapshots(await readCsvRows(file), newRows);

    await writeFileAtomic(file, toCsv(HEADER, merged));
  }

  if (dividends.length > 0 && dividendsDir) {
    const divFile = path.join(dividendsDir, `${code}.csv`);
    const mergedDivs = mergeRowsByDate(await readCsvRows(divFile), dividends);

    await writeFileAtomic(divFile, toCsv(DIVIDEND_HEADER, mergedDivs));
  }

  return { holders: newRows.length, dividends: dividends.length };
};

const readCodes = async (args) => {
  const index = args.indexOf('--codes');

  if (index !== -1) {
    return args[index + 1].split(',').map((code) => code.trim().toUpperCase()).filter(Boolean);
  }

  const stocks = await readCsvRecords(path.join(ROOT, 'data/idx/stocks.csv'));

  return stocks.filter((stock) => stock.status !== 'delisted').map((stock) => stock.code);
};

const main = async () => {
  const codes = await readCodes(process.argv.slice(2));

  if (codes.length === 0) {
    throw new Error('no codes: pass --codes or build data/idx/stocks.csv first');
  }

  const { fetchText } = createTextFetcher({
    headers: { 'User-Agent': 'Mozilla/5.0 (X11; Linux x86_64) saham-id-scraper' },
    timeoutMs: 30000,
    delayMs: DELAY_MS,
  });
  const dir = path.join(ROOT, 'data/shareholders');
  const dividendsDir = path.join(ROOT, 'data/corporate-actions/dividends');
  const date = todayInJakarta();

  const { worker, hasStopped } = stopAfterForbidden(async (code) => {
    await scrapeCode({ code, fetchText, dir, dividendsDir, date });
  }, MAX_FORBIDDEN_IN_A_ROW);

  const failures = await runPool({
    items: codes,
    worker,
    concurrency: CONCURRENCY,
    label: 'shareholders',
    describeItem: (code) => code,
  });

  if (hasStopped()) {
    console.log('::warning::IDX shareholders stopped after repeated 403 responses');
  }

  reportFailures(failures, codes.length);
};

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    console.error(error.message);
    process.exit(1);
  });
}
