import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { HttpError } from './lib.js';
import {
  BlockedError,
  datesToFetch,
  fetchPrices,
  isCurrentSummaryDate,
  mergeMasterList,
  parsePrices,
  parseProfiles,
  parseSecurities,
  reconcileMasterListFromSummary,
  storePrices,
  updateCodes,
  updateMasterList,
} from './idx.js';

const fixture = (name) => fs.readFile(new URL(`./fixtures/${name}`, import.meta.url), 'utf8');

const makeDir = () => fs.mkdtemp(path.join(os.tmpdir(), 'idx-test-'));

const forbidden = () => new HttpError('https://www.idx.id/x', 403, 'Forbidden');

test('the securities answer gives code, name, listing date, shares and board', async () => {
  const securities = parseSecurities(await fixture('idx-securities.json'));
  const bbca = securities.find((item) => item.code === 'BBCA');

  assert.equal(securities.length, 3);
  assert.equal(bbca.listingDate.length, 10);
  assert.match(bbca.listedShares, /^\d+$/);
  assert.ok(bbca.board);
});

test('the profile answer gives sector, sub-sector, industry and website', async () => {
  const profiles = parseProfiles(await fixture('idx-profiles.json'));
  const bbca = profiles.find((item) => item.code === 'BBCA');

  assert.equal(profiles.length, 3);
  assert.ok(bbca.sector);
  assert.ok(bbca.subSector);
  assert.ok(bbca.industry);
});

test('issuer names in IDX sector fields are omitted and stored sectors survive the import', () => {
  const profiles = parseProfiles(JSON.stringify({ data: [
    {
      KodeEmiten: 'ARCI',
      NamaEmiten: 'PT. ARCHI INDONESIA TBK',
      Sektor: 'PT. ARCHI INDONESIA TBK',
      SubSektor: 'Barang Baku',
      Industri: 'Logam & Mineral',
      SubIndustri: 'Emas',
    },
    {
      KodeEmiten: 'INKP',
      NamaEmiten: 'PT Indah Kiat Pulp & Paper Tbk',
      Sektor: 'PT Indah Kiat Pulp & Paper Tbk',
      SubSektor: 'Barang Baku',
      Industri: 'Perhutanan & Kertas',
      SubIndustri: 'Kertas',
    },
    {
      KodeEmiten: 'NEWX',
      NamaEmiten: 'New IDX Company Tbk.',
      Sektor: 'New IDX Sector',
    },
  ] }));
  const securities = [
    { code: 'ARCI', name: 'Archi Indonesia Tbk.' },
    { code: 'INKP', name: 'Indah Kiat Pulp & Paper Tbk.' },
    { code: 'NEWX', name: 'New IDX Company Tbk.' },
  ];
  const storedRows = [
    ['ARCI', 'Archi Indonesia Tbk.', 'Barang Baku', 'Barang Baku', 'Logam & Mineral', 'Emas'],
    ['INKP', 'Indah Kiat Pulp & Paper Tbk.', 'Barang Baku', 'Barang Baku', 'Perhutanan & Kertas', 'Kertas'],
  ];
  const rows = mergeMasterList(storedRows, securities, profiles);

  assert.deepEqual(profiles.map((profile) => profile.sector), ['', '', 'New IDX Sector']);
  assert.deepEqual(rows.map((row) => [row[0], row[2]]), [
    ['ARCI', 'Barang Baku'],
    ['INKP', 'Barang Baku'],
    ['NEWX', 'New IDX Sector'],
  ]);
});

test('the summary answer gives one row of 18 columns per share, with plain numbers', async () => {
  const [first] = parsePrices(await fixture('idx-summary.json'));

  assert.equal(first.row.length, 18);
  assert.match(first.row[0], /^\d{4}-\d{2}-\d{2}$/);
  assert.ok(first.row.every((value) => !value.includes(',') && !value.includes('.0')));
});

test('an empty answer is a holiday: no rows', async () => {
  assert.deepEqual(parsePrices(await fixture('idx-empty.json')), []);
});

test('HTML instead of JSON is a blocked answer', async () => {
  assert.throws(() => parsePrices('<html>Just a moment</html>'), BlockedError);
});

test('a holiday writes no price file', async () => {
  const dir = await makeDir();
  const empty = await fixture('idx-empty.json');
  const { rowsByCode, failures } = await fetchPrices({ fetchText: async () => empty, dates: ['2026-12-25'] });

  await storePrices(rowsByCode, dir);

  assert.deepEqual(failures, []);
  assert.deepEqual(await fs.readdir(dir), []);
});

test('a 403 or an HTML page leaves stored price files unchanged', async () => {
  const dir = await makeDir();
  const summary = await fixture('idx-summary.json');
  const first = await fetchPrices({ fetchText: async () => summary, dates: ['2026-12-18'] });

  await storePrices(first.rowsByCode, dir);

  const before = await fs.readFile(path.join(dir, 'BBCA.csv'), 'utf8');

  for (const fetchText of [async () => { throw forbidden(); }, async () => '<html>blocked</html>']) {
    const { rowsByCode, failures } = await fetchPrices({ fetchText, dates: ['2026-12-21'] });

    await storePrices(rowsByCode, dir);

    assert.equal(failures.length, 1);
    assert.equal(await fs.readFile(path.join(dir, 'BBCA.csv'), 'utf8'), before);
  }
});

test('a blocked master list leaves stocks.csv unchanged', async () => {
  const dir = await makeDir();
  const file = path.join(dir, 'stocks.csv');
  const bodies = { securities: await fixture('idx-securities.json'), profiles: await fixture('idx-profiles.json') };

  await updateMasterList({ fetchText: async (url) => (url.includes('Securities') ? bodies.securities : bodies.profiles), stocksFile: file });

  const before = await fs.readFile(file, 'utf8');

  await assert.rejects(updateMasterList({ fetchText: async () => '<html></html>', stocksFile: file }), BlockedError);
  await assert.rejects(updateMasterList({ fetchText: async () => { throw forbidden(); }, stocksFile: file }), HttpError);

  assert.equal(await fs.readFile(file, 'utf8'), before);
});

test('a stored active share omitted from both master endpoints stays active without delisting evidence', async () => {
  const securities = parseSecurities(await fixture('idx-securities.json'));
  const profiles = parseProfiles(await fixture('idx-profiles.json'));
  const gotom = ['GOTOM', 'MVS GoTo Gojek Tokopedia Tbk.', '', '', '', '', '', '', '50571730000', 'active', '', ''];
  const rows = mergeMasterList([gotom], securities, profiles);

  assert.equal(rows.find((row) => row[0] === 'GOTOM')[9], 'active');
});

test('a missing stored share is delisted only after a current trading summary is available', async () => {
  const securities = parseSecurities(await fixture('idx-securities.json'));
  const profiles = parseProfiles(await fixture('idx-profiles.json'));
  const gotom = ['GOTOM', 'MVS GoTo Gojek Tokopedia Tbk.', '', '', '', '', '', '', '50571730000', 'active', '', ''];
  const noSummary = mergeMasterList([gotom], securities, profiles);
  const currentSummary = new Map([['BBCA', { active: true }]]);
  const withSummary = mergeMasterList([gotom], securities, profiles, currentSummary);

  assert.equal(noSummary.find((row) => row[0] === 'GOTOM')[9], 'active');
  assert.equal(withSummary.find((row) => row[0] === 'GOTOM')[9], 'delisted');
});

test('an explicit IDX delisting date marks a stored share delisted', async () => {
  const dir = await makeDir();
  const stocksFile = path.join(dir, 'stocks.csv');
  const header = 'code,name,sector,sub_sector,industry,sub_industry,board,listing_date,listed_shares,status,delisting_date,website';

  await fs.writeFile(stocksFile, `${header}\nOLDX,Old Tbk.,,,,,,2000-01-01,1000,active,,\n`);

  await reconcileMasterListFromSummary({
    metaByCode: new Map([['OLDX', { name: 'Old Tbk.', listedShares: '1000', delistingDate: '2023-05-10', active: false }]]),
    stocksFile,
  });

  const row = (await fs.readFile(stocksFile, 'utf8')).trim().split('\n')[1].split(',');

  assert.equal(row[9], 'delisted');
  assert.equal(row[10], '2023-05-10');
});

test('a share with an IDX delisting date stays in the master list as delisted', async () => {
  const securities = parseSecurities(await fixture('idx-securities.json'));
  const profiles = parseProfiles(await fixture('idx-profiles.json'));
  const old = ['ZZZZ', 'Old Tbk.', 'Energi', 'Coal', 'Coal', 'Coal', 'Utama', '2000-01-01', '1000', 'active', '', ''];
  const delisted = new Map([['ZZZZ', { name: 'Old Tbk.', delistingDate: '2023-05-10', active: false }]]);
  const rows = mergeMasterList([old], securities, profiles, delisted);
  const zzzz = rows.find((row) => row[0] === 'ZZZZ');

  assert.equal(rows.length, 4);
  assert.equal(zzzz[1], 'Old Tbk.');
  assert.equal(zzzz[9], 'delisted');
  assert.equal(zzzz[10], '2023-05-10');
  assert.equal(rows.find((row) => row[0] === 'BBCA')[9], 'active');
});

test('new prices merge into a stored history without losing older days', async () => {
  const dir = await makeDir();
  const summary = await fixture('idx-summary.json');

  await storePrices((await fetchPrices({ fetchText: async () => summary, dates: ['2026-12-18'] })).rowsByCode, dir);
  await storePrices((await fetchPrices({ fetchText: async () => summary, dates: ['2026-12-18'] })).rowsByCode, dir);

  const lines = (await fs.readFile(path.join(dir, 'BBCA.csv'), 'utf8')).trim().split('\n');

  assert.equal(lines.length, 2);
  assert.ok(lines[0].startsWith('date,open,high,low,close'));
});

test('stock-codes adds new codes with today and never removes a row', async () => {
  const dir = await makeDir();
  const file = path.join(dir, 'stock-codes.csv');

  await fs.writeFile(file, 'code,first_published,current_code\nOLD,2020-01-01,NEW\nGONE,2020-01-01,\n');
  await updateCodes(['BBCA', 'OLD'], '2026-12-20', file);

  const text = await fs.readFile(file, 'utf8');

  assert.ok(text.includes('BBCA,2026-12-20,BBCA'));
  assert.ok(text.includes('OLD,2020-01-01,NEW'));
  assert.ok(text.includes('GONE,2020-01-01,'));
});

test('only recent daily-run summary dates can change the current master list', () => {
  assert.equal(isCurrentSummaryDate({ date: '2026-12-18', today: '2026-12-21', backfill: true }), false);
  assert.equal(isCurrentSummaryDate({ date: '2026-12-18', today: '2026-12-21', backfill: false }), true);
  assert.equal(isCurrentSummaryDate({ date: '2026-12-18', today: '2026-12-21', backfill: false, hasFailures: true }), false);
  assert.equal(isCurrentSummaryDate({ date: '2026-11-30', today: '2026-12-21', backfill: false }), false);
});

test('the daily run overlaps recent dates to retry gaps and catches up stale data in 15-day chunks', () => {
  const recent = datesToFetch({ newestStored: '2026-12-17', today: '2026-12-21' });
  const stale = datesToFetch({ newestStored: '2026-01-01', today: '2026-12-21' });

  assert.equal(recent[0], '2026-12-07');
  assert.ok(recent.includes('2026-12-17'));
  assert.equal(stale[0], '2026-01-02');
  assert.equal(stale.at(-1), '2026-01-16');
  assert.equal(stale.length, 11);
  assert.equal(datesToFetch({ newestStored: null, today: '2026-12-21' }).length, 5);
  assert.deepEqual(datesToFetch({ from: '2026-12-17', to: '2026-12-18', today: '2026-12-21' }), ['2026-12-17', '2026-12-18']);
});

test('a share class missing from securities/profiles is added as active, and historical delisted shares stay delisted', async () => {
  const dir = await makeDir();
  const stocksFile = path.join(dir, 'stocks.csv');
  const securities = parseSecurities(await fixture('idx-securities.json'));
  const profiles = parseProfiles(await fixture('idx-profiles.json'));

  const metaByCode = new Map([
    ['GOTOM', { name: 'MVS GoTo Gojek Tokopedia Tbk.', listedShares: '50571730000', delistingDate: '', active: true }],
    ['OLDX', { name: 'Old Delisted Tbk.', listedShares: '1000000', delistingDate: '2023-05-10', active: false }],
  ]);

  const merged = mergeMasterList([], securities, profiles, metaByCode);
  const gotom = merged.find((row) => row[0] === 'GOTOM');
  const oldx = merged.find((row) => row[0] === 'OLDX');

  assert.equal(gotom[1], 'MVS GoTo Gojek Tokopedia Tbk.');
  assert.equal(gotom[8], '50571730000');
  assert.equal(gotom[9], 'active');
  assert.equal(oldx[9], 'delisted');
  assert.equal(oldx[10], '2023-05-10');

  await updateMasterList({
    fetchText: async (url) => (url.includes('Securities') ? fixture('idx-securities.json') : fixture('idx-profiles.json')),
    stocksFile,
  });

  const changed = await reconcileMasterListFromSummary({ metaByCode, isNewestDayCurrent: true, stocksFile });

  assert.equal(changed, 2);

  const saved = await fs.readFile(stocksFile, 'utf8');

  assert.match(saved, /GOTOM,MVS GoTo Gojek Tokopedia Tbk\.,,,,,,.*,50571730000,active,,/);
  assert.match(saved, /OLDX,Old Delisted Tbk\.,,,,,,,1000000,delisted,2023-05-10,/);
});

test('parsePrices ignores placeholder 0001-01-01 delisting date', () => {
  const payload = JSON.stringify({
    data: [{
      Date: '2026-12-18T00:00:00',
      StockCode: 'GOTOM',
      StockName: 'MVS GoTo Gojek Tokopedia Tbk.',
      DelistingDate: '0001-01-01T00:00:00',
      OpenPrice: 0,
      High: 0,
      Low: 0,
      Close: 68,
      Previous: 68,
      Change: 0,
      Volume: 0,
      Value: 0,
      Frequency: 0,
      ForeignBuy: 0,
      ForeignSell: 0,
      ListedShares: 50571730000,
      TradebleShares: 50571730000,
      Bid: 0,
      Offer: 0,
      NonRegularVolume: 0,
      NonRegularValue: 0,
    }],
  });

  const [entry] = parsePrices(payload);

  assert.equal(entry.delistingDate, '');
  assert.equal(entry.name, 'MVS GoTo Gojek Tokopedia Tbk.');
  assert.equal(entry.listedShares, '50571730000');
});
