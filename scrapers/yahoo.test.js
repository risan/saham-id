import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { parseYahooDividends, parseYahooPrices, parseYahooSplits, storeChart, toWibDate } from './yahoo.js';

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

test('a Not Found answer throws', () => {
  assert.throws(() => parseYahooPrices({ chart: { result: null, error: { code: 'Not Found', description: 'No data found' } } }), /No data found/);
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
