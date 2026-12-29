import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  HttpError,
  createTextFetcher,
  mergeRowsByDate,
  readCsvRows,
  reportFailures,
  runPool,
  sleep,
  stopAfterForbidden,
  toCsv,
  unzipText,
  withRetries,
  writeFileAtomic,
} from './lib.js';

export { unzipText };

const HOST = 'https://www.idx.id';
const USER_AGENT = 'Mozilla/5.0 (X11; Linux x86_64) saham-id-scraper';
const DELAY_MS = 500;
const BULK_PAGE_SIZE = 1000;
const CONCURRENCY = 2;
const MAX_FORBIDDEN_IN_A_ROW = 25;
const HEADER = ['period_end', 'period', 'currency', 'revenue', 'net_profit', 'total_assets', 'total_liabilities', 'total_equity', 'eps', 'published', 'source_url'];
const PERIODS = [
  { periode: 'tw1', period: 'Q1' },
  { periode: 'tw2', period: 'Q2' },
  { periode: 'tw3', period: 'Q3' },
  { periode: 'audit', period: 'FY' },
];
const REVENUE_CONCEPTS = ['SalesAndRevenue', 'Revenue', 'RevenueFromContractsWithCustomers', 'RevenueFromInsurancePremiums', 'InterestIncome'];
const EPS_CONCEPTS = ['BasicEarningsLossPerShareFromContinuingOperations', 'BasicEarningsLossPerShare'];
// revenue, net_profit, total_assets, total_liabilities, total_equity
const MONEY_COLUMNS = [3, 4, 5, 6, 7];
// The money columns and eps
const FIGURE_COLUMNS = [...MONEY_COLUMNS, 8];
const UNIT_TOLERANCE = 1.5;
// Total assets that a listed company can have. Figures outside are in a wrong unit.
const ASSET_RANGE = { IDR: [1e9, 1e17], USD: [1e5, 1e13] };
const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];

const fetcher = createTextFetcher({ headers: { 'User-Agent': USER_AGENT }, timeoutMs: 30000, delayMs: DELAY_MS });

export const reportListUrl = (code, year, periode, indexFrom = 0, pageSize = 12) => `${HOST}/primary/ListedCompany/GetFinancialReport?indexFrom=${indexFrom}&pageSize=${pageSize}&year=${year}&reportType=rdf&EmitenType=s&periode=${periode}&kodeEmiten=${encodeURIComponent(code)}&SortColumn=KodeEmiten&SortOrder=asc`;

const encodePath = (filePath) => HOST + filePath.split('/').map(encodeURIComponent).join('/');

// Find the first non-nil fact for a concept and context prefix.
const findFactMatch = (html, concept, contextPrefix) => {
  const patterns = [
    new RegExp(`<ix:nonFraction([^>]*name="idx-cor(?:-[^:"]+)?:${concept}"[^>]*contextRef="${contextPrefix}[A-Za-z]*"[^>]*)>([^<]*)`, 'g'),
    new RegExp(`<idx-cor(?:-[^:>]+)?:${concept}\\b([^>]*\\bcontextRef="${contextPrefix}[A-Za-z]*"[^>]*)>([^<]*)`, 'g'),
  ];

  for (const pattern of patterns) {
    for (const match of html.matchAll(pattern)) {
      if (/xsi:nil="true"/.test(match[1])) {
        continue;
      }

      const raw = match[2].replaceAll(',', '').trim();

      if (raw === '' || raw === '-') {
        continue;
      }

      const value = Number(raw);

      if (Number.isNaN(value)) {
        continue;
      }

      return {
        attrs: match[1],
        scale: Number(match[1].match(/scale="(-?\d+)"/)?.[1] ?? 0),
        sign: /sign="-"/.test(match[1]) ? -1 : 1,
        value,
      };
    }
  }

  return null;
};

// Values are printed scaled (scale="6" means millions), so they are multiplied back to full units.
// Some issuers emit EPS with scale="0" while dividing it by the statement's unit scale (e.g. 0.000271 in
// millions = 271, or 0.00000017983 in billions = 179.83); rescale when statementScale >= 6. Only rupiah: a few
// thousandths of a dollar per share are a normal figure.
const readFact = (html, concept, contextPrefix, statementScale) => {
  const fact = findFactMatch(html, concept, contextPrefix);

  if (!fact) {
    return '';
  }

  let effectiveScale = fact.scale;

  if (/PerShare/.test(concept) && fact.scale === 0 && statementScale >= 6 && Math.abs(fact.value) > 0 && Math.abs(fact.value) < 0.01) {
    effectiveScale = statementScale;
  }

  return String(Number((fact.sign * fact.value * 10 ** effectiveScale).toFixed(4)));
};

const readDate = (html, concept) => {
  const text = html.match(new RegExp(`name="idx-dei(?:-[^:"]+)?:${concept}"[^>]*>([^<]*)`))?.[1]
    ?? html.match(new RegExp(`<idx-dei(?:-[^:>]+)?:${concept}\\b[^>]*>([^<]*)`))?.[1];
  const match = text?.match(/([A-Za-z]+)\s+(\d{1,2}),\s*(\d{4})/);

  if (!match) {
    return '';
  }

  const month = MONTHS.indexOf(match[1].toLowerCase()) + 1;

  return `${match[3]}-${String(month).padStart(2, '0')}-${match[2].padStart(2, '0')}`;
};

export const parseReport = (files) => {
  const html = files.map((file) => file.text).join('\n');
  const statementFact = findFactMatch(html, 'Assets', 'CurrentYearInstant')
    ?? findFactMatch(html, 'SalesAndRevenue', 'CurrentYearDuration')
    ?? findFactMatch(html, 'InterestIncome', 'CurrentYearDuration');
  const statementScale = statementFact?.scale ?? 0;
  const currencyText = html.match(/name="idx-dei(?:-[^:"]+)?:DescriptionOfPresentationCurrency"[^>]*>([^<]*)/)?.[1]
    ?? html.match(/<idx-dei(?:-[^:>]+)?:DescriptionOfPresentationCurrency\b[^>]*>([^<]*)/)?.[1];
  const currency = currencyText?.trim().match(/(?:^|\/\s*)([A-Z]{3})$/)?.[1] ?? '';
  const firstOf = (concepts, contextPrefix) => currency
    ? concepts.map((concept) => readFact(html, concept, contextPrefix, currency === 'IDR' ? statementScale : 0)).find((value) => value !== '') ?? ''
    : '';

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

const documentPriority = (attachment) => {
  const name = String(attachment.File_Name ?? '').toLowerCase();

  if (/cover|checklist|surat|director statement|^esg/i.test(name)) {
    return -1;
  }

  if (/\.xlsx$/i.test(name) && /financialstatement|financial statement|financial report|laporan keuangan|lapkeu|^fs[\s_-]/i.test(name)) {
    return 4;
  }

  if (/financialstatement|financial statement|financial report|laporan keuangan|lapkeu|^fs[\s_-]/i.test(name)) {
    return 3;
  }

  if (/\.xlsx$/i.test(name)) {
    return 2;
  }

  return 0;
};

// IDX listings may provide the inline report, its XBRL instance, or only a document.
export const pickAttachments = (entry) => {
  const attachments = entry.Attachments ?? [];
  const document = [...attachments]
    .sort((left, right) => documentPriority(right) - documentPriority(left))
    .find((attachment) => String(attachment.File_Type ?? '').toLowerCase() === '.pdf' || /\.xlsx$/i.test(attachment.File_Name))
    ?? attachments[0];

  return {
    zip: attachments.find((attachment) => /inlineXBRL\.zip$/i.test(attachment.File_Name)),
    instance: attachments.find((attachment) => /^instance\.zip$/i.test(attachment.File_Name)),
    document,
  };
};

const fetchZip = (url) => withRetries(async () => {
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

const periodEndFallback = (year, period) => ({ Q1: `${year}-03-31`, Q2: `${year}-06-30`, Q3: `${year}-09-30`, FY: `${year}-12-31` })[period];

export const shouldSkipZip = (storedRows, year, period, published) => {
  const periodEndPrefix = `${year}-`;

  return storedRows.some((row) => (
    row[0]?.startsWith(periodEndPrefix)
    && row[1] === period
    && row[9] === published
    && row[5] !== ''
  ));
};

export const rowsFromList = async (list, year, period, loadZip, { storedByCode = new Map(), force = false } = {}) => {
  const rows = [];

  for (const entry of list.Results ?? []) {
    const code = String(entry.KodeEmiten ?? '').trim().toUpperCase();
    const { zip, instance, document } = pickAttachments(entry);
    const published = (entry.File_Modified ?? '').slice(0, 10);
    const stored = storedByCode.get(code) ?? [];

    if (!force && shouldSkipZip(stored, year, period, published)) {
      continue;
    }

    const hasStoredFigures = stored.some((row) => (
      row[0]?.startsWith(`${year}-`)
      && row[1] === period
      && row[5] !== ''
    ));
    let figures = { totalAssets: '' };
    let sourceFile = document;
    const xbrlFiles = [zip, instance].filter((attachment, index, attachments) => (
      attachment && attachments.findIndex((candidate) => candidate?.File_Path === attachment.File_Path) === index
    ));
    const parseErrors = [];

    for (const attachment of xbrlFiles) {
      try {
        const parsed = parseReport(unzipText(await loadZip(encodePath(attachment.File_Path))));

        if (parsed.totalAssets !== '') {
          figures = parsed;
          sourceFile = attachment;
          break;
        }

        parseErrors.push(`${attachment.File_Name}: ${parsed.currency ? 'no parseable assets' : 'no verified presentation currency'}`);
      } catch (error) {
        parseErrors.push(`${attachment.File_Name}: ${error.message}`);
      }
    }

    if (xbrlFiles.length > 0 && figures.totalAssets === '') {
      const retained = hasStoredFigures ? '; prior stored figures retained' : '';

      console.warn(`${code} ${year} ${period}: figures skipped (${parseErrors.join('; ')})${retained}`);
      continue;
    }

    if (xbrlFiles.length === 0 && hasStoredFigures) {
      console.warn(`${code} ${year} ${period}: no XBRL ZIP; prior stored figures retained`);
      continue;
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

export const fetchBulkList = async (year, periode, fetchText = fetcher.fetchText) => {
  const results = [];
  let pageNumber = 1;
  let expectedCount = null;

  while (true) {
    const page = JSON.parse(await fetchText(reportListUrl('', year, periode, pageNumber, BULK_PAGE_SIZE)));
    const batch = page.Results ?? [];
    const reportedCount = Number(page.ResultCount);

    if (expectedCount === null) {
      expectedCount = Number.isFinite(reportedCount) && reportedCount >= 0 ? reportedCount : null;
    }

    results.push(...batch);

    if (expectedCount === null || batch.length === 0) {
      return { results, expectedCount, complete: expectedCount !== null && results.length >= expectedCount };
    }

    if (results.length >= expectedCount) {
      return { results, expectedCount, complete: true };
    }

    pageNumber++;
  }
};

const isAbout = (value, target) => value / target <= UNIT_TOLERANCE && value / target >= 1 / UNIT_TOLERANCE;

const isPossible = (row) => Number(row[5]) >= ASSET_RANGE[row[2]]?.[0] && Number(row[5]) <= ASSET_RANGE[row[2]][1];

// How many powers of 1,000 the total assets of two reports are apart.
const unitSteps = (row, other) => Math.round(Math.log(Number(row[5]) / Number(other?.[5])) / Math.log(1000)) || 0;

// The middle one by total assets.
const middleReport = (rows) => rows.toSorted((a, b) => Number(a[5]) - Number(b[5]))[Math.floor(rows.length / 2)];

// New reports are measured against the stored ones. A first scrape has none, so three new ones have to agree.
const referenceReports = (storedRows, freshRows) => {
  const stored = storedRows.filter(isPossible);

  if (stored.length > 0) {
    return stored;
  }

  const fresh = freshRows.filter(isPossible);
  const middle = middleReport(fresh);
  const agreeing = fresh.filter((row) => row[2] === middle[2] && isAbout(Number(row[5]), Number(middle[5])));

  return agreeing.length >= 3 ? agreeing : [];
};

// Some filings name the wrong currency or unit. Similar figures under another currency are a wrong currency,
// because rupiah figures are thousands of times larger. Total assets that are off by about a power of 1,000 are
// a wrong unit; any other jump can be real.
const correctReport = (filed, reference) => {
  const typical = middleReport(reference);
  const hasWrongCurrency = typical && filed[2] !== typical[2] && [filed[2], typical[2]].includes('IDR')
    && isAbout(Number(filed[5]), Number(typical[5]));
  const row = hasWrongCurrency ? filed.with(2, typical[2]) : filed;
  const measure = middleReport(reference.filter((other) => other[2] === row[2]));
  const steps = unitSteps(row, measure);

  if (!steps || !isAbout(Number(row[5]) / Number(measure[5]), 1000 ** steps)) {
    return row;
  }

  // Dividing by a whole number is exact, multiplying by 0.000001 is not.
  const rescale = (value) => (steps > 0 ? value / 1000 ** steps : value * 1000 ** -steps);

  return row.map((value, column) => (
    MONEY_COLUMNS.includes(column) && value !== '' ? String(Number(rescale(Number(value)).toFixed(4))) : value
  ));
};

// Adds newly read reports to the stored ones. Only the new ones are corrected.
export const mergeReports = (storedRows, freshRows, warn = console.warn) => {
  const storedByDate = new Map(storedRows.map((row) => [row[0], row]));
  const reference = referenceReports(storedRows, freshRows);
  const corrected = freshRows.map((filed) => {
    const stored = storedByDate.get(filed[0]);

    // A filing that is read again, with the figures that are stored, stays as it is.
    if (stored && [2, ...MONEY_COLUMNS].every((column) => filed[column] === '' || filed[column] === stored[column])) {
      return filed;
    }

    const row = correctReport(filed, reference);
    const isDoubtful = reference.length === 0
      && freshRows.some((other) => isPossible(other) && other[2] === row[2] && unitSteps(row, other) !== 0);

    if (row !== filed) {
      warn(`${row[0]}: corrected the currency or unit of the filing`);
    } else if (Number(row[5]) > 0 && (!isPossible(row) || isDoubtful)) {
      warn(`${row[0]}: the unit of the filing looks wrong; kept as filed`);
    }

    return row;
  });
  // A stored figure fills a gap only when both are in the same currency.
  const currencies = new Map(corrected.map((row) => [row[0], row[2]]));
  const fillers = storedRows.map((row) => (
    currencies.has(row[0]) && currencies.get(row[0]) !== row[2]
      ? row.map((value, column) => (FIGURE_COLUMNS.includes(column) ? '' : value))
      : row
  ));

  return mergeRowsByDate(fillers, corrected);
};

const scrapeCodeGroup = async ({ code, items, outDir, force }) => {
  const file = path.join(outDir, `${code}.csv`);
  const stored = await readCsvRows(file);
  const fresh = [];

  for (const { entry, year, period } of items) {
    const published = (entry.File_Modified ?? '').slice(0, 10);

    if (!force && shouldSkipZip(stored, year, period, published)) {
      continue;
    }

    const rows = await rowsFromList({ Results: [entry] }, year, period, fetchZip, {
      storedByCode: new Map([[code, stored]]),
      force,
    });

    fresh.push(...rows);
  }

  if (fresh.length === 0) {
    return 0;
  }

  const merged = mergeReports(stored, fresh, (message) => console.warn(`${code} ${message}`));

  await writeFileAtomic(file, toCsv(HEADER, merged));

  return fresh.length;
};

export const scrapeCodesExplicit = async (codes, years, outDir, force, fetchText = fetcher.fetchText) => {
  let saved = 0;
  const { worker, hasStopped } = stopAfterForbidden(async (code) => {
    const items = [];

    for (const year of years) {
      for (const { periode, period } of PERIODS) {
        const list = JSON.parse(await fetchText(reportListUrl(code, year, periode)));

        for (const entry of list.Results ?? []) {
          items.push({ entry, year, period });
        }
      }
    }

    const updated = await scrapeCodeGroup({ code, items, outDir, force });

    saved += updated;
  }, MAX_FORBIDDEN_IN_A_ROW);

  const failures = await runPool({
    items: codes,
    worker,
    concurrency: CONCURRENCY,
    label: 'financials',
    describeItem: (code) => code,
  });

  if (hasStopped()) {
    console.log('::warning::IDX financial reports stopped after repeated 403 responses');
  }

  console.log(`financials: ${saved} reports updated`);
  reportFailures(failures, codes.length);

  return saved;
};

export const scrapeBulk = async (years, outDir, force, fetchText = fetcher.fetchText) => {
  const entries = [];
  const listFailures = [];

  for (const year of years) {
    for (const { periode, period } of PERIODS) {
      let list;

      try {
        list = await fetchBulkList(year, periode, fetchText);
      } catch (error) {
        const failure = `${year} ${period}: ${error.message}`;

        listFailures.push(failure);
        console.error(`::error::financials list failed for ${failure}`);
        continue;
      }

      console.log(`financials list ${year} ${period}: ${list.results.length}/${list.expectedCount ?? '?'} filings`);

      if (!list.complete) {
        const failure = `${year} ${period}: expected ${list.expectedCount ?? 'a known count'} filings, received ${list.results.length}`;

        listFailures.push(failure);
        console.error(`::error::financials list incomplete for ${failure}`);
      }

      for (const entry of list.results) {
        const code = String(entry.KodeEmiten ?? '').trim().toUpperCase();

        if (code) {
          entries.push({ entry, code, year, period });
        }
      }
    }
  }

  // Filter out filings already stored and group by code so two workers never write the same CSV at once.
  const pendingByCode = new Map();
  const storedCache = new Map();
  let pendingCount = 0;

  for (const item of entries) {
    if (!force) {
      if (!storedCache.has(item.code)) {
        storedCache.set(item.code, await readCsvRows(path.join(outDir, `${item.code}.csv`)));
      }

      const published = (item.entry.File_Modified ?? '').slice(0, 10);

      if (shouldSkipZip(storedCache.get(item.code), item.year, item.period, published)) {
        continue;
      }
    }

    if (!pendingByCode.has(item.code)) {
      pendingByCode.set(item.code, []);
    }

    pendingByCode.get(item.code).push(item);
    pendingCount++;
  }

  const groups = [...pendingByCode.entries()].map(([code, items]) => ({ code, items }));

  console.log(`financials: ${pendingCount} new/changed filings across ${groups.length} companies (${entries.length - pendingCount} already stored)`);

  if (groups.length === 0) {
    if (listFailures.length > 0) {
      process.exitCode = 1;
    }

    return { saved: 0, pendingCount, listFailures };
  }

  let saved = 0;
  const { worker, hasStopped } = stopAfterForbidden(async (group) => {
    const updated = await scrapeCodeGroup({ ...group, outDir, force });

    saved += updated;
  }, MAX_FORBIDDEN_IN_A_ROW);

  const failures = await runPool({
    items: groups,
    worker,
    concurrency: CONCURRENCY,
    label: 'financials',
    describeItem: (group) => group.code,
  });

  if (hasStopped()) {
    console.log('::warning::IDX financial reports stopped after repeated 403 responses');
  }

  console.log(`financials: ${saved} reports updated`);
  reportFailures(failures, groups.length);

  if (listFailures.length > 0) {
    process.exitCode = 1;
  }

  return { saved, pendingCount, listFailures };
};

const main = async () => {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const argv = process.argv.slice(2);
  const fromFlag = argv.indexOf('--from');
  const codesFlag = argv.indexOf('--codes');
  const force = argv.includes('--force');
  const thisYear = new Date().getFullYear();
  const firstYear = fromFlag === -1 ? thisYear - 1 : Number(argv[fromFlag + 1]);
  const years = Array.from({ length: thisYear - firstYear + 1 }, (_, index) => firstYear + index);
  const outDir = path.join(root, 'data/financials');

  await fs.mkdir(outDir, { recursive: true });

  if (codesFlag !== -1) {
    const codes = argv[codesFlag + 1].split(',').map((code) => code.trim().toUpperCase()).filter(Boolean);

    await scrapeCodesExplicit(codes, years, outDir, force);

    return;
  }

  await scrapeBulk(years, outDir, force);
};

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  await main();
}
