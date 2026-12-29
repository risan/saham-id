import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { UnknownCodeError, parseYahooDividends, parseYahooPrices, parseYahooSplits, storeChart, toWibDate } from './yahoo.js';

const fixture = JSON.parse(await fs.readFile(path.join(import.meta.dirname, 'fixtures', 'yahoo-bbca.json'), 'utf8'));

test('toWibDate adds the +7h exchange offset', () => {
  assert.equal(toWibDate(Date.parse('2021-10-13T02:00:00Z') / 1000), '2021-10-13');
  assert.equal(toWibDate(Date.parse('2021-10-13T17:00:00Z') / 1000), '2021-10-14');
});

test('parseYahooPrices reads rows with trading dates', () => {
  const rows = parseYahooPrices(fixture);

  assert.equal(rows.length, 12);
  assert.deepEqual(rows[0].slice(0, 5), ['2021-09-30', '6600', '7000', '6595', '7000']);
  assert.ok(Number(rows[0][5]) < Number(rows[0][4]));
  assert.equal(rows[0][6], '156848000');
});

test('parseYahooSplits and parseYahooDividends read the events', () => {
  assert.deepEqual(parseYahooSplits(fixture), [['2021-10-13', '5', '1', 'yahoo']]);
  assert.deepEqual(parseYahooDividends(fixture), [['2021-11-17', '25', 'IDR', 'yahoo'], ['2022-03-28', '120', 'IDR', 'yahoo']]);
});

test('an unknown Yahoo ticker is marked as a non-retryable skip', () => {
  const error = new UnknownCodeError('XYZ is not on Yahoo Finance');

  assert.equal(error.retryable, false);
});

test('a Not Found answer throws', () => {
  assert.throws(() => parseYahooPrices({ chart: { result: null, error: { code: 'Not Found', description: 'No data found' } } }), /No data found/);
});

test('an empty chart is a failed answer and leaves existing data unchanged', async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'yahoo-test-'));
  const emptyChart = {
    chart: {
      result: [{ timestamp: [], indicators: { quote: [{ close: [] }], adjclose: [{ adjclose: [] }] } }],
      error: null,
    },
  };

  try {
    await storeChart(fixture, 'BBCA', dir);

    const files = [
      path.join(dir, 'yahoo', 'prices', 'BBCA.csv'),
      path.join(dir, 'corporate-actions', 'dividends', 'BBCA.csv'),
      path.join(dir, 'corporate-actions', 'splits', 'BBCA.csv'),
    ];
    const before = await Promise.all(files.map((file) => fs.readFile(file, 'utf8')));

    await assert.rejects(storeChart(emptyChart, 'BBCA', dir), /no daily price rows/);
    assert.deepEqual(await Promise.all(files.map((file) => fs.readFile(file, 'utf8'))), before);
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});

test('Yahoo updates keep an IDX dividend on the same ex-date', async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'yahoo-test-'));
  const dividendsFile = path.join(dir, 'corporate-actions', 'dividends', 'BBCA.csv');

  try {
    await fs.mkdir(path.dirname(dividendsFile), { recursive: true });
    await fs.writeFile(dividendsFile, 'ex_date,amount,currency,source\n2021-11-17,35,IDR,idx\n');

    await storeChart(fixture, 'BBCA', dir);

    assert.match(await fs.readFile(dividendsFile, 'utf8'), /2021-11-17,35,IDR,idx/);
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});

test('storeChart writes the three files and a bad answer leaves them unchanged', async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'yahoo-test-'));

  try {
    await storeChart(fixture, 'BBCA', dir);

    const pricesFile = path.join(dir, 'yahoo', 'prices', 'BBCA.csv');
    const before = await fs.readFile(pricesFile, 'utf8');

    assert.match(before, /^date,open,high,low,close,adj_close,volume\n2021-09-30,/);
    assert.match(await fs.readFile(path.join(dir, 'corporate-actions', 'splits', 'BBCA.csv'), 'utf8'), /2021-10-13,5,1,yahoo/);
    assert.match(await fs.readFile(path.join(dir, 'corporate-actions', 'dividends', 'BBCA.csv'), 'utf8'), /2021-11-17,25,IDR,yahoo/);

    await assert.rejects(storeChart({ chart: { result: null, error: { code: 'Internal', description: 'boom' } } }, 'BBCA', dir));
    await assert.rejects(storeChart({ not: 'chart' }, 'BBCA', dir));

    assert.equal(await fs.readFile(pricesFile, 'utf8'), before);
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});

test('noise in an adjusted close keeps the stored row, a real change replaces it', async (t) => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'yahoo-test-'));

  t.after(() => fs.rm(dir, { recursive: true, force: true }));

  const file = path.join(dir, 'yahoo', 'prices', 'BBCA.csv');
  const chart = (closes, adjusted) => ({
    chart: {
      result: [{
        timestamp: closes.map((_, index) => Date.parse(`2026-01-0${index + 5}T02:00:00Z`) / 1000),
        indicators: { quote: [{ close: closes }], adjclose: [{ adjclose: adjusted }] },
      }],
    },
  });
  const stored = async () => (await fs.readFile(file, 'utf8')).trim().split('\n').slice(1);

  await storeChart(chart([1000, 1000, 1000], [900, 900, 900]), 'BBCA', dir);
  // Noise, a new price, a new adjusted close (as after a dividend or split), and one more day.
  await storeChart(chart([1000, 1001, 1000, 1000], [900.0005, 900.0005, 891, 1000]), 'BBCA', dir);

  assert.deepEqual(await stored(), [
    '2026-01-05,,,,1000,900,',
    '2026-01-06,,,,1001,900.0005,',
    '2026-01-07,,,,1000,891,',
    '2026-01-08,,,,1000,1000,',
  ]);
});
