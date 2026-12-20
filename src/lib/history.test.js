import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { dedupeDividends, mergeAndAdjustHistory, oneYearReturn } from './history.js';

function parseCsvRows(file) {
  const lines = readFileSync(file, 'utf8').trim().split('\n');
  const header = lines[0].split(',');

  return lines.slice(1).map((line) => {
    const cells = line.split(',');

    return Object.fromEntries(header.map((name, index) => [name, cells[index] ?? '']));
  });
}

const toNum = (value) => (value === '' || value === undefined ? null : Number(value));

test('mergeAndAdjustHistory joins Yahoo and IDX on the same split basis without a cliff', () => {
  const yahooRows = parseCsvRows('data/yahoo/prices/BBCA.csv').map((row) => ({
    date: row.date,
    open: toNum(row.open),
    high: toNum(row.high),
    low: toNum(row.low),
    close: toNum(row.close),
    adj_close: toNum(row.adj_close),
    volume: toNum(row.volume),
  }));
  const splits = parseCsvRows('data/corporate-actions/splits/BBCA.csv');
  const dividends = parseCsvRows('data/corporate-actions/dividends/BBCA.csv');

  // Synthetic IDX rows matching the verified IDX values around the 2020-01-02 join and 2021-10-13 5:1 split.
  const idxRows = [
    { date: '2020-01-02', open: 33475, high: 33900, low: 33400, close: 33450, volume: 9889000, value: 0, listed_shares: 24408459900 },
    { date: '2020-01-03', open: 33750, high: 34000, low: 33625, close: 34000, volume: 9551100, value: 0, listed_shares: 24408459900 },
    { date: '2021-10-12', open: 36275, high: 36600, low: 36225, close: 36600, volume: 18213400, value: 0, listed_shares: 24408459900 },
    { date: '2021-10-13', open: 7400, high: 8250, low: 7400, close: 7525, volume: 210893300, value: 0, listed_shares: 122042299500 },
    { date: '2025-12-18', open: 6000, high: 6050, low: 5950, close: 6000, volume: 100000000, value: 0, listed_shares: 123275050000 },
    { date: '2026-12-18', open: 5950, high: 6000, low: 5900, close: 5975, volume: 187284500, value: 0, listed_shares: 123275050000 },
  ];

  const merged = mergeAndAdjustHistory({ idxRows, yahooRows, splits, dividends });
  const first = merged[0];
  const preJoin = merged.find((row) => row.date === '2019-12-30');
  const atJoin = merged.find((row) => row.date === '2020-01-02');
  const preSplit = merged.find((row) => row.date === '2021-10-12');
  const postSplit = merged.find((row) => row.date === '2021-10-13');

  assert.equal(first.date, '2004-06-08');
  assert.equal(first.source, 'yahoo');
  assert.equal(atJoin.source, 'idx');
  assert.equal(preJoin.source, 'yahoo');
  // Pre-join Yahoo close (6685) scaled by 5:1 post-join split equals 33425 (IDX Previous on 2020-01-02).
  assert.equal(preJoin.close, 33425);
  assert.ok(Math.abs(atJoin.close - preJoin.close) / preJoin.close < 0.01);

  // Raw close across the 2021-10-13 5:1 split stays as IDX published it.
  assert.equal(preSplit.close, 36600);
  assert.equal(postSplit.close, 7525);
  // Adjusted close stays continuous across the 5:1 split (~+2.8%, not -79%).
  const splitDayReturn = postSplit.adj_close / preSplit.adj_close - 1;

  assert.ok(splitDayReturn > 0 && splitDayReturn < 0.05);

  const ret1y = oneYearReturn(merged);
  const last = merged.at(-1);
  const yearAgo = merged.find((row) => row.date === '2025-12-18');

  assert.equal(ret1y, last.adj_close / yearAgo.adj_close - 1);
});

test('dedupeDividends prefers IDX over Yahoo on the same ex_date', () => {
  const deduped = dedupeDividends([
    { ex_date: '2026-11-30', amount: '35', currency: 'IDR', source: 'yahoo' },
    { ex_date: '2026-11-30', amount: '35.5', currency: 'IDR', source: 'idx' },
  ]);

  assert.deepEqual(deduped, [{ ex_date: '2026-11-30', amount: 35.5, currency: 'IDR', source: 'idx' }]);
});

test('applyBackwardAdjustments scales Yahoo split-adjusted dividend before split', () => {
  const merged = mergeAndAdjustHistory({
    idxRows: [
      { date: '2021-04-01', open: 30000, high: 30000, low: 30000, close: 30000, volume: 1000 },
      { date: '2021-04-05', open: 29500, high: 29500, low: 29500, close: 29500, volume: 1000 },
      { date: '2021-10-12', open: 36600, high: 36600, low: 36600, close: 36600, volume: 1000 },
      { date: '2021-10-13', open: 7525, high: 7525, low: 7525, close: 7525, volume: 5000 },
    ],
    yahooRows: [],
    splits: [{ date: '2021-10-13', numerator: 5, denominator: 1, source: 'yahoo' }],
    // Yahoo stores 500 IDR pre-split dividend as 100 IDR post-split.
    dividends: [{ ex_date: '2021-04-05', amount: 100, currency: 'IDR', source: 'yahoo' }],
  });

  // Raw 30000 - 500 = 29500, so adj_close on 2021-04-01 and 2021-04-05 should match identically.
  assert.equal(merged[0].adj_close, merged[1].adj_close);
});
