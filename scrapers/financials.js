import fs from 'node:fs/promises';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { HttpError, createTextFetcher, mergeRowsByDate, readCsvRecords, readCsvRows, sleep, toCsv, writeFileAtomic } from './lib.js';

const HOST = 'https://www.idx.id';
const USER_AGENT = 'Mozilla/5.0 (X11; Linux x86_64) saham-id-scraper';
const DELAY_MS = 1000;
const HEADER = ['period_end', 'period', 'currency', 'revenue', 'net_profit', 'total_assets', 'total_liabilities', 'total_equity', 'eps', 'published', 'source_url'];
const PERIODS = [
  { periode: 'tw1', period: 'Q1' },
  { periode: 'tw2', period: 'Q2' },
  { periode: 'tw3', period: 'Q3' },
  { periode: 'audit', period: 'FY' },
];
const REVENUE_CONCEPTS = ['SalesAndRevenue', 'Revenue', 'RevenueFromContractsWithCustomers', 'InterestIncome'];
const EPS_CONCEPTS = ['BasicEarningsLossPerShareFromContinuingOperations', 'BasicEarningsLossPerShare'];
const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];

const fetcher = createTextFetcher({ headers: { 'User-Agent': USER_AGENT }, timeoutMs: 30000, delayMs: DELAY_MS });

export const reportListUrl = (code, year, periode) => `${HOST}/primary/ListedCompany/GetFinancialReport?indexFrom=0&pageSize=12&year=${year}&reportType=rdf&EmitenType=s&periode=${periode}&kodeEmiten=${code}&SortColumn=KodeEmiten&SortOrder=asc`;

const encodePath = (filePath) => HOST + filePath.split('/').map(encodeURIComponent).join('/');

// Reads the files of a zip with node:zlib; the report zips use stored or deflate entries.
export const unzipText = (buffer) => {
  const endOffset = buffer.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  const entryCount = buffer.readUInt16LE(endOffset + 10);
  let offset = buffer.readUInt32LE(endOffset + 16);
  const files = [];

  for (let entry = 0; entry < entryCount; entry++) {
    const method = buffer.readUInt16LE(offset + 10);
    const compressedSize = buffer.readUInt32LE(offset + 20);
    const nameLength = buffer.readUInt16LE(offset + 28);
    const extraLength = buffer.readUInt16LE(offset + 30);
    const commentLength = buffer.readUInt16LE(offset + 32);
    const localOffset = buffer.readUInt32LE(offset + 42);
    const name = buffer.toString('utf8', offset + 46, offset + 46 + nameLength);
    const dataStart = localOffset + 30 + buffer.readUInt16LE(localOffset + 26) + buffer.readUInt16LE(localOffset + 28);
    const data = buffer.subarray(dataStart, dataStart + compressedSize);

    files.push({ name, text: (method === 0 ? data : zlib.inflateRawSync(data)).toString('utf8') });
    offset += 46 + nameLength + extraLength + commentLength;
  }

  return files;
};

// Values are printed scaled (scale="6" means millions), so they are multiplied back to full units.
const readFact = (html, concept, contextPrefix) => {
  const pattern = new RegExp(`<ix:nonFraction[^>]*name="idx-cor:${concept}"[^>]*contextRef="${contextPrefix}[A-Za-z]*"[^>]*>([^<]*)`);
  const match = html.match(pattern);

  if (!match) {
    return '';
  }

  const scale = Number(match[0].match(/scale="(-?\d+)"/)?.[1] ?? 0);
  const sign = /sign="-"/.test(match[0]) ? -1 : 1;
  const value = Number(match[1].replaceAll(',', '').trim());

  // A per-share figure printed in a scaled unit loses its digits, so it is left empty.
  if (/PerShare/.test(concept) && scale !== 0) {
    return '';
  }

  if (Number.isNaN(value)) {
    return '';
  }

  return String(Number((sign * value * 10 ** scale).toFixed(4)));
};

const readDate = (html, concept) => {
  const text = html.match(new RegExp(`name="idx-dei:${concept}"[^>]*>([^<]*)`))?.[1];
  const match = text?.match(/([A-Za-z]+)\s+(\d{1,2}),\s*(\d{4})/);

  if (!match) {
    return '';
  }

  const month = MONTHS.indexOf(match[1].toLowerCase()) + 1;

  return `${match[3]}-${String(month).padStart(2, '0')}-${match[2].padStart(2, '0')}`;
};

export const parseReport = (files) => {
  const html = files.map((file) => file.text).join('\n');
  const firstOf = (concepts, contextPrefix) => concepts.map((concept) => readFact(html, concept, contextPrefix)).find((value) => value !== '') ?? '';
  const currency = html.match(/name="idx-dei:DescriptionOfPresentationCurrency"[^>]*>[^<]*?\/\s*([A-Z]{3})/)?.[1] ?? 'IDR';

  return {
    periodEnd: readDate(html, 'CurrentPeriodEndDate'),
    currency,
    revenue: firstOf(REVENUE_CONCEPTS, 'CurrentYearDuration'),
    netProfit: firstOf(['ProfitLossAttributableToParentEntity', 'ProfitLoss'], 'CurrentYearDuration'),
    totalAssets: firstOf(['Assets'], 'CurrentYearInstant'),
    totalLiabilities: firstOf(['Liabilities'], 'CurrentYearInstant'),
    totalEquity: firstOf(['Equity'], 'CurrentYearInstant'),
    eps: firstOf(EPS_CONCEPTS, 'CurrentYearDuration'),
  };
};

// The inline XBRL zip holds the figures; the PDF is the fallback link when there is no zip.
export const pickAttachments = (entry) => ({
  zip: entry.Attachments?.find((attachment) => /inlineXBRL\.zip$/i.test(attachment.File_Name)),
  document: entry.Attachments?.find((attachment) => attachment.File_Type === '.pdf') ?? entry.Attachments?.[0],
});

const fetchZip = async (url) => {
  const response = await fetch(url, { headers: { 'User-Agent': USER_AGENT }, signal: AbortSignal.timeout(60000) });

  await sleep(DELAY_MS);

  if (!response.ok) {
    throw new HttpError(url, response.status, response.statusText);
  }

  return Buffer.from(await response.arrayBuffer());
};

const periodEndFallback = (year, period) => ({ Q1: `${year}-03-31`, Q2: `${year}-06-30`, Q3: `${year}-09-30`, FY: `${year}-12-31` })[period];

export const rowsFromList = async (list, year, period, loadZip) => {
  const rows = [];

  for (const entry of list.Results ?? []) {
    const { zip, document } = pickAttachments(entry);
    const published = (entry.File_Modified ?? '').slice(0, 10);
    const sourceFile = zip ?? document;
    let figures = {};

    if (zip) {
      try {
        figures = parseReport(unzipText(await loadZip(encodePath(zip.File_Path))));
      } catch (error) {
        console.warn(`${entry.KodeEmiten} ${year} ${period}: figures skipped (${error.message})`);
      }
    }

    rows.push([
      figures.periodEnd || periodEndFallback(year, period),
      period,
      figures.currency ?? '',
      figures.revenue ?? '',
      figures.netProfit ?? '',
      figures.totalAssets ?? '',
      figures.totalLiabilities ?? '',
      figures.totalEquity ?? '',
      figures.eps ?? '',
      published,
      sourceFile ? encodePath(sourceFile.File_Path) : '',
    ]);
  }

  return rows;
};

const scrapeCode = async (code, years, outDir) => {
  const file = path.join(outDir, `${code}.csv`);
  const stored = await readCsvRows(file);
  const fresh = [];

  for (const year of years) {
    for (const { periode, period } of PERIODS) {
      const list = JSON.parse(await fetcher.fetchText(reportListUrl(code, year, periode)));

      fresh.push(...await rowsFromList(list, year, period, fetchZip));
    }
  }

  if (fresh.length === 0) {
    return 0;
  }

  await writeFileAtomic(file, toCsv(HEADER, mergeRowsByDate(stored, fresh)));

  return fresh.length;
};

const readCodes = async (root, argv) => {
  const flag = argv.indexOf('--codes');

  if (flag !== -1) {
    return argv[flag + 1].split(',').map((code) => code.trim().toUpperCase()).filter(Boolean);
  }

  const stocks = await readCsvRecords(path.join(root, 'data/idx/stocks.csv'));

  return stocks.filter((stock) => stock.status !== 'delisted').map((stock) => stock.code);
};

const main = async () => {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const argv = process.argv.slice(2);
  const fromFlag = argv.indexOf('--from');
  const thisYear = new Date().getFullYear();
  const firstYear = fromFlag === -1 ? thisYear - 2 : Number(argv[fromFlag + 1]);
  const years = Array.from({ length: thisYear - firstYear + 1 }, (_, index) => firstYear + index);
  const outDir = path.join(root, 'data/financials');
  const codes = await readCodes(root, argv);
  const failures = [];

  await fs.mkdir(outDir, { recursive: true });

  for (const code of codes) {
    try {
      console.log(`${code}: ${await scrapeCode(code, years, outDir)} reports`);
    } catch (error) {
      failures.push(code);
      console.warn(`${code}: skipped, stored file unchanged (${error.message})`);
    }
  }

  if (failures.length === codes.length && codes.length > 0) {
    process.exitCode = 1;
  }
};

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  await main();
}
