import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createTextFetcher, readCsvRecords, readCsvRows, toCsv, writeFileAtomic } from './lib.js';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const HEADER = ['date', 'holder', 'shares', 'percentage', 'source'];
const SOURCE = 'IDX';
const PROFILE_URL = 'https://www.idx.id/primary/ListedCompany/GetCompanyProfilesDetail';

export const todayInJakarta = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Jakarta' });

// IDX publishes no date for this list, so the snapshot date is the day we fetched it.
export const parseHolders = (text, date) => {
  const profile = JSON.parse(text);

  if (!Array.isArray(profile.PemegangSaham)) {
    throw new Error('response has no PemegangSaham list');
  }

  return profile.PemegangSaham
    .filter((holder) => holder.Nama && Number.isFinite(holder.Jumlah))
    .map((holder) => [date, holder.Nama.trim(), String(holder.Jumlah), String(holder.Persentase ?? ''), SOURCE]);
};

// A snapshot date in the new rows replaces every stored row of that date; other dates stay.
export const mergeSnapshots = (storedRows, newRows) => {
  const newDates = new Set(newRows.map((row) => row[0]));
  const kept = storedRows.filter((row) => !newDates.has(row[0]));

  return [...kept, ...newRows].sort((a, b) => a[0].localeCompare(b[0]));
};

export const scrapeCode = async ({ code, fetchText, dir, date }) => {
  const text = await fetchText(`${PROFILE_URL}?KodeEmiten=${encodeURIComponent(code)}&language=id-id`);
  const newRows = parseHolders(text, date);

  if (newRows.length === 0) {
    return 0;
  }

  const file = path.join(dir, `${code}.csv`);
  const merged = mergeSnapshots(await readCsvRows(file), newRows);

  await writeFileAtomic(file, toCsv(HEADER, merged));

  return newRows.length;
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
    delayMs: 1000,
  });
  const dir = path.join(ROOT, 'data/shareholders');
  const date = todayInJakarta();
  let failures = 0;

  for (const code of codes) {
    try {
      const count = await scrapeCode({ code, fetchText, dir, date });

      console.log(`${code}: ${count} holders`);
    } catch (error) {
      failures++;
      console.warn(`${code}: skipped, ${error.message}`);
    }
  }

  console.log(`shareholders: ${codes.length - failures}/${codes.length} done`);
};

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    console.error(error.message);
    process.exit(1);
  });
}
