import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  HttpError,
  mergeRowsByDate,
  readCsvRows,
  sleep,
  toCsv,
  unzipText,
  withRetries,
  writeFileAtomic,
} from './lib.js';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const PAGE_URL = 'https://web.ksei.co.id/archive_download/holding_composition';
const OUT_DIR = path.join(ROOT, 'data', 'shareholders', 'investor-types');
const USER_AGENT = 'Mozilla/5.0 (X11; Linux x86_64) saham-id-scraper';
const SOURCE = 'KSEI';
const DELAY_MS = 500;

export const HEADER = [
  'date',
  'local_is', 'local_cp', 'local_pf', 'local_ib', 'local_id', 'local_mf', 'local_sc', 'local_fd', 'local_ot', 'local_total',
  'foreign_is', 'foreign_cp', 'foreign_pf', 'foreign_ib', 'foreign_id', 'foreign_mf', 'foreign_sc', 'foreign_fd', 'foreign_ot', 'foreign_total',
  'source',
];

const MONTHS = {
  JAN: '01', FEB: '02', MAR: '03', APR: '04', MAY: '05', JUN: '06',
  JUL: '07', AUG: '08', SEP: '09', OCT: '10', NOV: '11', DEC: '12',
};

const toIsoDate = (raw) => {
  const match = /^(\d{2})-([A-Z]{3})-(\d{4})$/.exec(String(raw ?? '').trim().toUpperCase());

  if (!match || !MONTHS[match[2]]) {
    return null;
  }

  return `${match[3]}-${MONTHS[match[2]]}-${match[1]}`;
};

export const parseZipLinks = (html) => {
  const urlsByDate = new Map();

  for (const match of html.matchAll(/href\s*=\s*["']([^"']+)["']/gi)) {
    let url;

    try {
      url = new URL(match[1].replaceAll('&amp;', '&'), PAGE_URL);
    } catch {
      continue;
    }

    if (!['web.ksei.co.id', 'www.ksei.co.id'].includes(url.hostname)) {
      continue;
    }

    const dateMatch = /\/(?:storage\/)?Download\/BalanceposEfek(\d{8})\.zip$/i.exec(url.pathname);

    if (dateMatch && !urlsByDate.has(dateMatch[1])) {
      urlsByDate.set(dateMatch[1], url.href);
    }
  }

  return [...urlsByDate.values()].sort();
};

const urlDate = (url) => {
  const match = /BalanceposEfek(\d{4})(\d{2})(\d{2})\.zip/.exec(url);

  return match ? `${match[1]}-${match[2]}-${match[3]}` : null;
};

export const parseBalanceposText = (text) => {
  const rowsByCode = new Map();
  const lines = text.split(/\r?\n/);

  for (let i = 1; i < lines.length; i++) {
    const line = lines[i].trim();

    if (!line) {
      continue;
    }

    const parts = line.split('|');

    if (parts.length < 25 || parts[2].trim().toUpperCase() !== 'EQUITY') {
      continue;
    }

    const date = toIsoDate(parts[0]);
    const code = parts[1].trim().toUpperCase();

    if (!date || !code) {
      continue;
    }

    const local = parts.slice(5, 15).map((value) => String(Number(value) || 0));
    const foreign = parts.slice(15, 25).map((value) => String(Number(value) || 0));

    if (!rowsByCode.has(code)) {
      rowsByCode.set(code, []);
    }

    rowsByCode.get(code).push([date, ...local, ...foreign, SOURCE]);
  }

  if (rowsByCode.size === 0) {
    throw new Error('response has no equity rows');
  }

  return rowsByCode;
};

const fetchText = (url) => withRetries(async () => {
  try {
    const response = await fetch(url, { headers: { 'User-Agent': USER_AGENT }, signal: AbortSignal.timeout(60000) });

    if (!response.ok) {
      throw new HttpError(url, response.status, response.statusText);
    }

    return await response.text();
  } finally {
    await sleep(DELAY_MS);
  }
});

const fetchBuffer = (url) => withRetries(async () => {
  try {
    const response = await fetch(url, { headers: { 'User-Agent': USER_AGENT }, signal: AbortSignal.timeout(60000) });

    if (!response.ok) {
      throw new HttpError(url, response.status, response.statusText);
    }

    return Buffer.from(await response.arrayBuffer());
  } finally {
    await sleep(DELAY_MS);
  }
});

const storeRows = async (rowsByCode, outDir = OUT_DIR) => {
  for (const [code, newRows] of rowsByCode) {
    const file = path.join(outDir, `${code}.csv`);
    const merged = mergeRowsByDate(await readCsvRows(file), newRows);

    await writeFileAtomic(file, toCsv(HEADER, merged));
  }
};

const main = async () => {
  const force = process.argv.includes('--force');
  const html = await fetchText(PAGE_URL);
  const links = parseZipLinks(html);

  if (links.length === 0) {
    throw new Error('No BalanceposEfek zip links found on KSEI page');
  }

  const storedBbca = await readCsvRows(path.join(OUT_DIR, 'BBCA.csv'));
  const storedDates = new Set(storedBbca.map((row) => row[0]));
  const pending = force ? links : links.filter((url) => !storedDates.has(urlDate(url)));

  console.log(`ksei: ${links.length} monthly files found, ${pending.length} to fetch`);

  for (const url of pending) {
    const files = unzipText(await fetchBuffer(url));
    const txt = files.find((file) => /\.txt$/i.test(file.name)) ?? files[0];

    if (!txt) {
      throw new Error(`No text file inside ${url}`);
    }

    const rowsByCode = parseBalanceposText(txt.text);

    await storeRows(rowsByCode, OUT_DIR);
    console.log(`ksei: ${urlDate(url)} -> ${rowsByCode.size} equity codes`);
  }
};

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    console.error(error.message);
    process.exit(1);
  });
}
