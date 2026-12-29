import path from 'node:path';
import fs from 'node:fs/promises';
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
const STATE_DIR = path.join(ROOT, '.scrape-state', 'ksei');
const USER_AGENT = 'Mozilla/5.0 (X11; Linux x86_64) saham-id-scraper';
const SOURCE = 'KSEI';
const DELAY_MS = 500;
// A month's file appears in the first days of the next month.
const MAX_MISSING_DAYS = 45;
const DAY_IN_MS = 24 * 60 * 60 * 1000;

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

const fetchWithRetries = (url, read) => withRetries(async () => {
  try {
    const response = await fetch(url, { headers: { 'User-Agent': USER_AGENT }, signal: AbortSignal.timeout(60000) });

    if (!response.ok) {
      throw new HttpError(url, response.status, response.statusText);
    }

    return await read(response);
  } finally {
    await sleep(DELAY_MS);
  }
});

const fetchText = (url) => fetchWithRetries(url, (response) => response.text());
const fetchBuffer = (url) => fetchWithRetries(url, async (response) => Buffer.from(await response.arrayBuffer()));

const storeRows = async (rowsByCode, outDir = OUT_DIR) => {
  for (const [code, newRows] of rowsByCode) {
    const file = path.join(outDir, `${code}.csv`);
    const merged = mergeRowsByDate(await readCsvRows(file), newRows);

    await writeFileAtomic(file, toCsv(HEADER, merged));
  }
};

const parseArchive = (bytes, source) => {
  const files = unzipText(bytes);
  const txt = files.find((file) => /\.txt$/i.test(file.name)) ?? files[0];

  if (!txt) {
    throw new Error(`No text file inside ${source}`);
  }

  return parseBalanceposText(txt.text);
};

// A month is complete only after every company's file has been written. A single company's
// date cannot prove completion because a previous run may have stopped halfway through.
const storeMonth = async ({ date, rowsByCode, outDir, stateDir }) => {
  const marker = path.join(stateDir, `${date}.json`);

  await fs.rm(marker, { force: true });
  await storeRows(rowsByCode, outDir);
  await writeFileAtomic(marker, `${JSON.stringify({ date, companies: rowsByCode.size })}\n`);
  console.log(`ksei: ${date} -> ${rowsByCode.size} equity codes`);
};

export const scrapeArchives = async (links, { force = false, outDir = OUT_DIR, stateDir = STATE_DIR, loadArchive = fetchBuffer } = {}) => {
  for (const url of links) {
    const date = urlDate(url);
    const marker = path.join(stateDir, `${date}.json`);

    if (!force) {
      try {
        await fs.access(marker);
        continue;
      } catch (error) {
        if (error.code !== 'ENOENT') {
          throw error;
        }
      }
    }

    await storeMonth({ date, rowsByCode: parseArchive(await loadArchive(url), url), outDir, stateDir });
  }
};

const monthNumber = (date) => Number(date.slice(0, 4)) * 12 + Number(date.slice(5, 7));

// The newest month without a missing one before it, so that a month nobody imported counts as missing.
const readNewestMonth = async (stateDir) => {
  const markers = (await fs.readdir(stateDir)).filter((name) => /^\d{4}-\d{2}-\d{2}\.json$/.test(name)).sort();

  const newest = markers.find((marker, index) => index === markers.length - 1 || monthNumber(markers[index + 1]) > monthNumber(marker) + 1);

  return newest?.slice(0, 10) ?? '1970-01-01';
};

// KSEI's firewall started to refuse this scraper at the end of December 2026, also from a home connection. That is only a
// warning while no month is missing.
export const updateMonths = async ({ loadPage = fetchText, today = new Date(), ...options } = {}) => {
  let problem = null;

  try {
    const links = parseZipLinks(await loadPage(PAGE_URL));

    console.log(`ksei: ${links.length} monthly files found`);
    await scrapeArchives(links, options);

    if (links.length === 0) {
      problem = 'the page has no BalanceposEfek files';
    }
  } catch (error) {
    if (!(error instanceof HttpError) || error.status !== 403) {
      throw error;
    }

    problem = 'KSEI refuses this scraper (HTTP 403)';
  }

  const newest = await readNewestMonth(options.stateDir ?? STATE_DIR);
  const daysOld = Math.floor((today - Date.parse(newest)) / DAY_IN_MS);

  if (daysOld > MAX_MISSING_DAYS) {
    throw new Error(`${problem ?? 'KSEI has no newer month'}; the newest stored month is ${newest}`);
  }

  if (problem) {
    console.log(`::warning::${problem}; the newest stored month is ${newest}, so no month is missing yet`);
  }
};

// Files that a person downloaded in a browser, for the months that KSEI refuses to give to this scraper. The month comes
// from the rows, because the name of a file can be changed.
export const importFiles = async (files, { outDir = OUT_DIR, stateDir = STATE_DIR } = {}) => {
  for (const file of files) {
    const rowsByCode = parseArchive(await fs.readFile(file), file);
    const dates = new Set([...rowsByCode.values()].flat().map(([date]) => date));

    if (dates.size !== 1) {
      throw new Error(`${file} has rows of more than one date: ${[...dates].join(', ')}`);
    }

    await storeMonth({ date: [...dates][0], rowsByCode, outDir, stateDir });
  }
};

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const files = process.argv.slice(2).filter((argument) => !argument.startsWith('--'));
  const run = files.length > 0 ? importFiles(files) : updateMonths({ force: process.argv.includes('--force') });

  run.catch((error) => {
    console.error(error.message);
    process.exit(1);
  });
}
