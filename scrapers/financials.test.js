import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fetchBulkList, mergeReports, parseReport, pickAttachments, rowsFromList, scrapeBulk, scrapeCodesExplicit, shouldSkipZip } from './financials.js';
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
      <ix:nonNumeric name="idx-dei:DescriptionOfPresentationCurrency">Rupiah / IDR</ix:nonNumeric>
      <ix:nonFraction name="idx-cor:RevenueFromInsurancePremiums" contextRef="CurrentYearDuration" unitRef="IDR" scale="6">12,345</ix:nonFraction>
      <ix:nonFraction name="idx-cor:Assets" contextRef="CurrentYearInstant" unitRef="IDR" scale="6">1,000,000</ix:nonFraction>
    `,
  }]);

  assert.equal(report.revenue, '12345000000');
});

test('parseReport reads current facts with versioned IDX taxonomy prefixes', () => {
  const prefix = 'idx-cor-2025-01-01-m';
  const deiPrefix = 'idx-dei-2025-01-01-m';
  const report = parseReport([{
    name: 'versioned-taxonomy.html',
    text: `
      <ix:nonFraction name="${deiPrefix}:CurrentPeriodEndDate" contextRef="CurrentYearInstant">September 30, 2026</ix:nonFraction>
      <ix:nonFraction name="${deiPrefix}:DescriptionOfPresentationCurrency" contextRef="CurrentYearInstant">Dollar Amerika / USD</ix:nonFraction>
      <ix:nonFraction name="${prefix}:Assets" contextRef="CurrentYearInstant" unitRef="USD" scale="6">1,200</ix:nonFraction>
      <ix:nonFraction name="${prefix}:Liabilities" contextRef="CurrentYearInstant" unitRef="USD" scale="6">700</ix:nonFraction>
      <ix:nonFraction name="${prefix}:Equity" contextRef="CurrentYearInstant" unitRef="USD" scale="6">500</ix:nonFraction>
      <ix:nonFraction name="${prefix}:SalesAndRevenue" contextRef="CurrentYearDuration" unitRef="USD" scale="6">300</ix:nonFraction>
      <ix:nonFraction name="${prefix}:ProfitLoss" contextRef="CurrentYearDuration" unitRef="USD" scale="6">50</ix:nonFraction>
      <ix:nonFraction name="${prefix}:BasicEarningsLossPerShare" contextRef="CurrentYearDuration" unitRef="USDPerShares" scale="0">12.5</ix:nonFraction>
    `,
  }]);

  assert.deepEqual(report, {
    periodEnd: '2026-09-30',
    currency: 'USD',
    revenue: '300000000',
    netProfit: '50000000',
    totalAssets: '1200000000',
    totalLiabilities: '700000000',
    totalEquity: '500000000',
    eps: '12.5',
  });
});

test('parseReport reads fact values from an XBRL instance ZIP', () => {
  const report = parseReport([{
    name: 'instance.xbrl',
    text: `
      <idx-dei:CurrentPeriodEndDate contextRef="CurrentYearInstant">March 31, 2026</idx-dei:CurrentPeriodEndDate>
      <idx-dei:DescriptionOfPresentationCurrency contextRef="CurrentYearInstant">Dollar Amerika / USD</idx-dei:DescriptionOfPresentationCurrency>
      <idx-cor:Assets contextRef="CurrentYearInstant" unitRef="USD" decimals="0">1200000</idx-cor:Assets>
      <idx-cor:Liabilities contextRef="CurrentYearInstant" unitRef="USD" decimals="0">700000</idx-cor:Liabilities>
      <idx-cor:Equity contextRef="CurrentYearInstant" unitRef="USD" decimals="0">500000</idx-cor:Equity>
      <idx-cor:SalesAndRevenue contextRef="CurrentYearDuration" unitRef="USD" decimals="0">300000</idx-cor:SalesAndRevenue>
      <idx-cor:ProfitLoss contextRef="CurrentYearDuration" unitRef="USD" decimals="0">50000</idx-cor:ProfitLoss>
      <idx-cor:BasicEarningsLossPerShare contextRef="CurrentYearDuration" unitRef="USDPerShares" decimals="2">12.5</idx-cor:BasicEarningsLossPerShare>
    `,
  }]);

  assert.deepEqual(report, {
    periodEnd: '2026-03-31',
    currency: 'USD',
    revenue: '300000',
    netProfit: '50000',
    totalAssets: '1200000',
    totalLiabilities: '700000',
    totalEquity: '500000',
    eps: '12.5',
  });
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
    <ix:nonNumeric name="idx-dei:DescriptionOfPresentationCurrency">IDR</ix:nonNumeric>
    <ix:nonFraction name="idx-cor:Assets" contextRef="CurrentYearInstant" unitRef="IDR" scale="6">2,123,446,818</ix:nonFraction>
    <ix:nonFraction name="idx-cor:BasicEarningsLossPerShareFromContinuingOperations" contextRef="CurrentYearDuration" unitRef="IDRPerShares" scale="0">0.000271</ix:nonFraction>
  `;
  const bbri = parseReport([{ name: 'b.html', text: bbriHtml }]);

  assert.equal(bbri.eps, '271');
});

test('parseReport keeps a tiny dollar EPS as filed', () => {
  const report = parseReport([{ name: 'a.html', text: `
    <ix:nonNumeric name="idx-dei:DescriptionOfPresentationCurrency">Dollar Amerika / USD</ix:nonNumeric>
    <ix:nonFraction name="idx-cor:Assets" contextRef="CurrentYearInstant" unitRef="USD" scale="6">7,281</ix:nonFraction>
    <ix:nonFraction name="idx-cor:BasicEarningsLossPerShare" contextRef="CurrentYearDuration" unitRef="USDPerShares" scale="0" sign="-">0.00048</ix:nonFraction>
  ` }]);

  assert.equal(report.eps, '-0.0005');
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
  assert.equal(document.File_Name, 'FinancialStatement-2025-Tahunan-BBCA.xlsx');
});

test('pickAttachments prefers a financial statement over a cover letter or checklist', () => {
  const { document } = pickAttachments({
    Attachments: [
      { File_Name: 'Cover Letter.pdf', File_Type: '.pdf', File_Path: '/cover.pdf' },
      { File_Name: 'Checklist.pdf', File_Type: '.pdf', File_Path: '/checklist.pdf' },
      { File_Name: 'FinancialStatement-2026-I-BUMI.pdf', File_Type: '.pdf', File_Path: '/financials.pdf' },
    ],
  });

  assert.equal(document.File_Name, 'FinancialStatement-2026-I-BUMI.pdf');
});

test('rowsFromList falls back to the instance ZIP when the inline ZIP is invalid', async () => {
  const list = {
    Results: [{
      KodeEmiten: 'MBMA',
      File_Modified: '2025-06-30T00:00:00',
      Attachments: [
        { File_Name: 'inlineXBRL.zip', File_Path: '/inline.zip' },
        { File_Name: 'instance.zip', File_Path: '/instance.zip' },
      ],
    }],
  };
  const calls = [];
  const rows = await rowsFromList(list, '2025', 'Q1', async (url) => {
    calls.push(url);

    if (url.endsWith('/inline.zip')) {
      return Buffer.from('not a zip');
    }

    return storedZip('instance.xbrl', `
      <idx-dei:DescriptionOfPresentationCurrency contextRef="CurrentYearInstant">USD</idx-dei:DescriptionOfPresentationCurrency>
      <idx-cor:Assets contextRef="CurrentYearInstant" unitRef="USD">1200000</idx-cor:Assets>
      <idx-cor:SalesAndRevenue contextRef="CurrentYearDuration" unitRef="USD">300000</idx-cor:SalesAndRevenue>
    `);
  });

  assert.equal(rows.length, 1);
  assert.equal(rows[0][2], 'USD');
  assert.equal(rows[0][3], '300000');
  assert.equal(rows[0][5], '1200000');
  assert.match(rows[0][10], /instance\.zip$/);
  assert.equal(calls.length, 2);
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

for (const currency of ['', 'Unknown currency']) {
  test(`parseReport leaves figures empty without authoritative currency: ${currency || 'missing'}`, () => {
    const report = parseReport([{ name: 'instance.xbrl', text: `
      <idx-dei:DescriptionOfPresentationCurrency>${currency}</idx-dei:DescriptionOfPresentationCurrency>
      <idx-cor:Assets contextRef="CurrentYearInstant" unitRef="USD">1200000</idx-cor:Assets>
      <idx-cor:SalesAndRevenue contextRef="CurrentYearDuration" unitRef="USD">300000</idx-cor:SalesAndRevenue>
    ` }]);

    assert.equal(report.currency, '');
    for (const key of ['revenue', 'netProfit', 'totalAssets', 'totalLiabilities', 'totalEquity', 'eps']) {
      assert.equal(report[key], '');
    }
  });
}

test('rowsFromList records a missing-currency gap and preserves prior verified figures', async () => {
  const list = { Results: [{ KodeEmiten: 'BBCA', File_Modified: '2026-02-20', Attachments: [
    { File_Name: 'instance.zip', File_Path: '/instance.zip' },
  ] }] };
  const stored = [['2025-12-31', 'FY', 'USD', '100', '50', '500', '200', '300', '10', '2026-01-27', 'https://example.test/old.zip']];
  const warnings = [];
  const previousWarn = console.warn;
  console.warn = (message) => warnings.push(message);

  try {
    const rows = await rowsFromList(list, 2025, 'FY', async () => storedZip('instance.xbrl',
      '<idx-cor:Assets contextRef="CurrentYearInstant" unitRef="USD">1200000</idx-cor:Assets>'),
    { storedByCode: new Map([['BBCA', stored]]) });

    assert.deepEqual(rows, []);
    assert.match(warnings.join(' '), /no verified presentation currency/);
    assert.match(warnings.join(' '), /prior stored figures retained/);
    assert.equal(stored[0][2], 'USD');
    assert.equal(stored[0][5], '500');
  } finally {
    console.warn = previousWarn;
  }
});

const report = (period_end, currency, assets, profit) => [
  period_end, 'Q1', currency, '', profit, assets, '', '', '128', '2026-01-27', 'https://example.test/a.zip',
];
const figures = (rows) => rows.map((row) => [row[2], row[4], row[5]]);
const merge = (stored, fresh) => {
  const warnings = [];
  const rows = mergeReports(stored, fresh, (message) => warnings.push(message));

  // Reading the same filings again changes nothing.
  assert.deepEqual(mergeReports(rows, fresh, () => {}), rows);

  return { rows, warnings };
};

const btpnStored = [
  report('2025-09-30', 'IDR', '234498987000000', '1473596000000'),
  report('2025-12-31', 'IDR', '245848165000000', '505557000000'),
];

test('a filing that says "In Million" but has scale 0 gets the unit of the stored reports', () => {
  const filing = parseReport([{ name: 'a.html', text: `
    <ix:nonNumeric name="idx-dei:DescriptionOfPresentationCurrency">Rupiah / IDR</ix:nonNumeric>
    <ix:nonNumeric name="idx-dei:LevelOfRoundingUsedInFinancialStatements">Jutaan / In Million</ix:nonNumeric>
    <ix:nonFraction name="idx-cor:Assets" contextRef="CurrentYearInstant" unitRef="IDR" scale="0">246,315,831</ix:nonFraction>
  ` }]);
  const { rows } = merge(btpnStored, [report('2026-09-30', 'IDR', filing.totalAssets, '1992666')]);

  assert.deepEqual(figures(rows)[2], ['IDR', '1992666000000', '246315831000000']);
  assert.deepEqual(rows.slice(0, 2), btpnStored);
  assert.equal(rows[2][8], '128');
});

test('a partial revision does not scale a figure that it takes from the stored row again', () => {
  const stored = [...btpnStored, report('2026-09-30', 'IDR', '246315831000000', '1992666000000')];
  const { rows } = merge(stored, [report('2026-09-30', 'IDR', '246315831', '')]);

  assert.deepEqual(rows, stored);
});

test('a filing with three times the stored unit is scaled down and the stored reports stay', () => {
  const stored = [report('2026-06-30', 'IDR', '546198009720', '-11200839610')];
  const { rows } = merge(stored, [report('2026-09-30', 'IDR', '646037080372000', '-3394803321000')]);

  assert.deepEqual(figures(rows), [['IDR', '-11200839610', '546198009720'], ['IDR', '-3394803321', '646037080372']]);
});

test('dollar figures that are tagged as rupiah get the currency of the stored reports', () => {
  const stored = [report('2026-06-30', 'USD', '1074611806', '80251426')];
  const { rows } = merge(stored, [report('2026-09-30', 'IDR', '1171612392', '108936995')]);

  assert.deepEqual(figures(rows), [['USD', '80251426', '1074611806'], ['USD', '108936995', '1171612392']]);
});

test('a first scrape corrects only what three of its reports agree on', () => {
  const two = [report('2026-06-30', 'IDR', '546198009720', '1'), report('2026-09-30', 'IDR', '646037080372000', '2')];
  const arci = [report('2026-06-30', 'USD', '1074611806', '1'), report('2026-09-30', 'IDR', '1171612392', '2')];
  const millions = report('2026-09-30', 'IDR', '246315831', '1992666');

  for (const fresh of [two, arci]) {
    assert.deepEqual(merge([], fresh).rows, fresh);
  }

  assert.match(merge([], two).warnings.join(), /looks wrong; kept as filed/);
  assert.match(merge([], [millions]).warnings.join(), /looks wrong; kept as filed/);

  const { rows } = merge([], [...btpnStored, report('2026-03-31', 'IDR', '240000000000000', '1'), millions]);

  assert.deepEqual(figures(rows)[3], ['IDR', '1992666000000', '246315831000000']);
});

test('large real moves and a real change of currency stay', () => {
  const growth = [report('2025-12-31', 'IDR', '826092463881', '2')];
  const dollars = [report('2025-12-31', 'USD', '316553229', '2')];

  assert.deepEqual(figures(merge(growth, [report('2025-09-30', 'IDR', '2505197586', '1')]).rows)[0], ['IDR', '1', '2505197586']);
  assert.deepEqual(
    figures(merge(dollars, [report('2026-03-31', 'IDR', '6874784264025', '3')]).rows)[1],
    ['IDR', '3', '6874784264025'],
  );
});

test('a stored figure does not fill a gap of a report in another currency', () => {
  const { rows } = merge(
    [report('2026-03-31', 'USD', '316000000', '5000000')],
    [report('2026-03-31', 'IDR', '6874784264025', '')],
  );

  assert.deepEqual(figures(rows), [['IDR', '', '6874784264025']]);
});
