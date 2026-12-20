import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fetchBulkList, parseReport, pickAttachments, rowsFromList, scrapeBulk, scrapeCodesExplicit, shouldSkipZip } from './financials.js';
import { readCsvRows } from './lib.js';

const fixture = (name) => fs.readFile(new URL(`./fixtures/${name}`, import.meta.url), 'utf8');

const storedZip = (name, text) => {
  const fileName = Buffer.from(name);
  const data = Buffer.from(text);
  const local = Buffer.alloc(30);
  const central = Buffer.alloc(46);
  const end = Buffer.alloc(22);

  local.writeUInt32LE(0x04034b50, 0);
  local.writeUInt16LE(20, 4);
  local.writeUInt32LE(data.length, 18);
  local.writeUInt32LE(data.length, 22);
  local.writeUInt16LE(fileName.length, 26);

  const localRecord = Buffer.concat([local, fileName, data]);

  central.writeUInt32LE(0x02014b50, 0);
  central.writeUInt16LE(20, 4);
  central.writeUInt16LE(20, 6);
  central.writeUInt32LE(data.length, 20);
  central.writeUInt32LE(data.length, 24);
  central.writeUInt16LE(fileName.length, 28);

  const centralRecord = Buffer.concat([central, fileName]);

  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(1, 8);
  end.writeUInt16LE(1, 10);
  end.writeUInt32LE(centralRecord.length, 12);
  end.writeUInt32LE(localRecord.length, 16);

  return Buffer.concat([localRecord, centralRecord, end]);
};

test('parseReport reads scaled figures of the current period', async () => {
  const report = parseReport([{ name: 'a.html', text: await fixture('financials-report.html') }]);

  assert.equal(report.periodEnd, '2025-12-31');
  assert.equal(report.currency, 'IDR');
  assert.equal(report.revenue, '98912652000000');
  assert.equal(report.netProfit, '57537287000000');
  assert.equal(report.totalAssets, '1586828536000000');
  assert.equal(report.totalLiabilities, '1294508286000000');
  assert.equal(report.totalEquity, '281687555000000');
  assert.equal(report.eps, '467');
});


test('parseReport reads the IDX insurance premium revenue concept', () => {
  const report = parseReport([{
    name: 'insurer.html',
    text: `
      <ix:nonFraction name="idx-dei:CurrentPeriodEndDate" contextRef="CurrentYearInstant">March 31, 2025</ix:nonFraction>
      <ix:nonFraction name="idx-cor:RevenueFromInsurancePremiums" contextRef="CurrentYearDuration" unitRef="IDR" scale="6">12,345</ix:nonFraction>
      <ix:nonFraction name="idx-cor:Assets" contextRef="CurrentYearInstant" unitRef="IDR" scale="6">1,000,000</ix:nonFraction>
    `,
  }]);

  assert.equal(report.revenue, '12345000000');
});

test('parseReport rescales EPS emitted with scale="0" in scaled millions/billions statements', () => {
  const tlkmHtml = `
    <ix:nonFraction name="idx-dei:CurrentPeriodEndDate" contextRef="CurrentYearInstant">December 31, 2025</ix:nonFraction>
    <ix:nonFraction name="idx-dei:DescriptionOfPresentationCurrency" contextRef="CurrentYearInstant">Rupiah / IDR</ix:nonFraction>
    <ix:nonFraction name="idx-cor:Assets" contextRef="CurrentYearInstant" unitRef="IDR" scale="9">287,759</ix:nonFraction>
    <ix:nonFraction name="idx-cor:SalesAndRevenue" contextRef="CurrentYearDuration" unitRef="IDR" scale="9">146,742</ix:nonFraction>
    <ix:nonFraction name="idx-cor:BasicEarningsLossPerShareFromContinuingOperations" contextRef="CurrentYearDuration" unitRef="IDRPerShares" xsi:nil="true"> </ix:nonFraction>
    <ix:nonFraction name="idx-cor:BasicEarningsLossPerShareFromContinuingOperations" contextRef="CurrentYearDuration" unitRef="IDRPerShares" scale="0">0.00000017983</ix:nonFraction>
  `;
  const tlkm = parseReport([{ name: 'a.html', text: tlkmHtml }]);

  assert.equal(tlkm.revenue, '146742000000000');
  assert.equal(tlkm.totalAssets, '287759000000000');
  assert.equal(tlkm.eps, '179.83');

  const bbriHtml = `
    <ix:nonFraction name="idx-cor:Assets" contextRef="CurrentYearInstant" unitRef="IDR" scale="6">2,123,446,818</ix:nonFraction>
    <ix:nonFraction name="idx-cor:BasicEarningsLossPerShareFromContinuingOperations" contextRef="CurrentYearDuration" unitRef="IDRPerShares" scale="0">0.000271</ix:nonFraction>
  `;
  const bbri = parseReport([{ name: 'b.html', text: bbriHtml }]);

  assert.equal(bbri.eps, '271');
});

test('shouldSkipZip skips rows with the same year, period, published date, and stored assets', () => {
  const stored = [
    ['2025-12-31', 'FY', 'IDR', '100', '50', '500', '200', '300', '10', '2026-01-27', 'https://example.test/a.zip'],
    ['2025-09-30', 'Q3', 'IDR', '', '', '', '', '', '', '2025-10-20', 'https://example.test/b.pdf'],
  ];

  assert.equal(shouldSkipZip(stored, 2025, 'FY', '2026-01-27'), true);
  assert.equal(shouldSkipZip(stored, 2025, 'FY', '2026-02-01'), false);
  assert.equal(shouldSkipZip(stored, 2025, 'Q3', '2025-10-20'), false);
});

test('pickAttachments finds the XBRL zip and a document', async () => {
  const list = JSON.parse(await fixture('financials-list-bbca.json'));
  const { zip, document } = pickAttachments(list.Results[0]);

  assert.equal(zip.File_Name, 'inlineXBRL.zip');
  assert.equal(document.File_Type, '.pdf');
});

test('rowsFromList leaves a changed report retryable when its XBRL zip cannot be read', async () => {
  const list = JSON.parse(await fixture('financials-list-bbca.json'));
  list.Results[0].File_Modified = '2026-02-20T00:00:00';
  const stored = [['2025-12-31', 'FY', 'IDR', '100', '50', '500', '200', '300', '10', '2026-01-27', 'https://www.idx.id/old.zip']];
  const rows = await rowsFromList(list, '2025', 'FY', async () => {
    throw new Error('blocked');
  }, { storedByCode: new Map([['BBCA', stored]]) });

  assert.deepEqual(rows, []);
  assert.equal(shouldSkipZip(stored, 2025, 'FY', '2026-02-20'), false);
});


test('rowsFromList does not relabel stored figures when a replacement ZIP has no parseable assets', async () => {
  const list = {
    Results: [{
      KodeEmiten: 'BBCA',
      File_Modified: '2026-02-20T00:00:00',
      Attachments: [{ File_Name: 'inlineXBRL.zip', File_Path: '/report.zip' }],
    }],
  };
  const stored = [['2025-12-31', 'FY', 'IDR', '100', '50', '500', '200', '300', '10', '2026-01-27', 'https://www.idx.id/old.zip']];
  const warnings = [];
  const previousWarn = console.warn;
  console.warn = (message) => warnings.push(message);

  try {
    const rows = await rowsFromList(list, '2025', 'FY', async () => storedZip('empty.html', '<html></html>'), {
      storedByCode: new Map([['BBCA', stored]]),
    });

    assert.deepEqual(rows, []);
    assert.match(warnings.join(' '), /prior stored figures retained/);
  } finally {
    console.warn = previousWarn;
  }

  assert.equal(stored[0][9], '2026-01-27');
});

test('rowsFromList keeps stored figures when a changed listing has only a PDF', async () => {
  const list = {
    Results: [{
      KodeEmiten: 'BBCA',
      File_Modified: '2026-02-20T00:00:00',
      Attachments: [{ File_Name: 'report.pdf', File_Type: '.pdf', File_Path: '/report.pdf' }],
    }],
  };
  const stored = [['2025-12-31', 'FY', 'IDR', '100', '50', '500', '200', '300', '10', '2026-01-27', 'https://www.idx.id/old.zip']];
  const warnings = [];
  const previousWarn = console.warn;
  console.warn = (message) => warnings.push(message);

  try {
    const rows = await rowsFromList(list, '2025', 'FY', async () => Buffer.alloc(0), {
      storedByCode: new Map([['BBCA', stored]]),
    });

    assert.deepEqual(rows, []);
    assert.match(warnings.join(' '), /no XBRL ZIP; prior stored figures retained/);
  } finally {
    console.warn = previousWarn;
  }

  assert.equal(stored[0][9], '2026-01-27');
});

test('fetchBulkList reports an incomplete page while retaining the first page results', async () => {
  const pages = [
    JSON.stringify({ ResultCount: 2, Results: [{ KodeEmiten: 'BBCA' }] }),
    JSON.stringify({ ResultCount: 0, Results: [] }),
  ];
  const offsets = [];
  const result = await fetchBulkList(2025, 'tw1', async (url) => {
    offsets.push(new URL(url).searchParams.get('indexFrom'));

    return pages.shift();
  });

  assert.deepEqual(offsets, ['1', '2']);
  assert.equal(result.expectedCount, 2);
  assert.equal(result.complete, false);
  assert.deepEqual(result.results.map((entry) => entry.KodeEmiten), ['BBCA']);
});

test('scrapeBulk saves partial filings and sets a failing exit code for a pagination shortfall', async () => {
  const outDir = await fs.mkdtemp(path.join(os.tmpdir(), 'financials-pagination-'));
  const previousExitCode = process.exitCode;
  const entry = {
    KodeEmiten: 'BBCA',
    File_Modified: '2026-01-27T00:00:00',
    Attachments: [{ File_Name: 'report.pdf', File_Type: '.pdf', File_Path: '/report.pdf' }],
  };
  const fetchText = async (url) => {
    const query = new URL(url).searchParams;

    if (query.get('periode') !== 'tw1') {
      return JSON.stringify({ ResultCount: 0, Results: [] });
    }

    if (query.get('indexFrom') === '1') {
      return JSON.stringify({ ResultCount: 2, Results: [entry] });
    }

    return JSON.stringify({ ResultCount: 0, Results: [] });
  };

  try {
    process.exitCode = undefined;
    const result = await scrapeBulk([2025], outDir, false, fetchText);
    const rows = await readCsvRows(path.join(outDir, 'BBCA.csv'));

    assert.equal(result.listFailures.length, 1);
    assert.equal(process.exitCode, 1);
    assert.equal(rows.length, 1);
    assert.equal(rows[0][0], '2025-03-31');
  } finally {
    process.exitCode = previousExitCode;
    await fs.rm(outDir, { recursive: true, force: true });
  }
});

test('scrapeBulk counts saved reports from both concurrent workers', async () => {
  const outDir = await fs.mkdtemp(path.join(os.tmpdir(), 'financials-count-'));
  const entries = ['BBCA', 'BBRI'].map((code) => ({
    KodeEmiten: code,
    File_Modified: '2026-01-27T00:00:00',
    Attachments: [{ File_Name: 'report.pdf', File_Type: '.pdf', File_Path: `/${code}.pdf` }],
  }));
  const fetchText = async (url) => {
    const query = new URL(url).searchParams;

    if (query.get('periode') !== 'tw1') {
      return JSON.stringify({ ResultCount: 0, Results: [] });
    }

    return JSON.stringify({ ResultCount: entries.length, Results: entries });
  };

  try {
    const result = await scrapeBulk([2025], outDir, false, fetchText);

    assert.equal(result.saved, 2);
    assert.equal((await readCsvRows(path.join(outDir, 'BBCA.csv'))).length, 1);
    assert.equal((await readCsvRows(path.join(outDir, 'BBRI.csv'))).length, 1);
  } finally {
    await fs.rm(outDir, { recursive: true, force: true });
  }
});

test('scrapeCodesExplicit counts saved reports from both concurrent workers', async () => {
  const outDir = await fs.mkdtemp(path.join(os.tmpdir(), 'financials-explicit-count-'));
  const fetchText = async (url) => {
    const query = new URL(url).searchParams;
    const code = query.get('kodeEmiten');

    if (query.get('periode') !== 'tw1') {
      return JSON.stringify({ Results: [] });
    }

    return JSON.stringify({
      Results: [{
        KodeEmiten: code,
        File_Modified: '2026-01-27T00:00:00',
        Attachments: [{ File_Name: 'report.pdf', File_Type: '.pdf', File_Path: `/${code}.pdf` }],
      }],
    });
  };

  try {
    const saved = await scrapeCodesExplicit(['BBCA', 'BBRI'], [2025], outDir, false, fetchText);

    assert.equal(saved, 2);
    assert.equal((await readCsvRows(path.join(outDir, 'BBCA.csv'))).length, 1);
    assert.equal((await readCsvRows(path.join(outDir, 'BBRI.csv'))).length, 1);
  } finally {
    await fs.rm(outDir, { recursive: true, force: true });
  }
});
