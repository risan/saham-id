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

test('mergeAndAdjustHistory joins real Yahoo and IDX BBCA histories on the same split basis without a cliff', () => {
  const yahooRows = parseCsvRows('data/yahoo/prices/BBCA.csv').map((row) => ({
    date: row.date,
    open: toNum(row.open),
    high: toNum(row.high),
    low: toNum(row.low),
    close: toNum(row.close),
    adj_close: toNum(row.adj_close),
    volume: toNum(row.volume),
  }));
  const idxRows = parseCsvRows('data/idx/prices/BBCA.csv').map((row) => ({
    date: row.date,
    open: toNum(row.open),
    high: toNum(row.high),
    low: toNum(row.low),
    close: toNum(row.close),
    change: toNum(row.change),
    volume: toNum(row.volume),
    value: toNum(row.value),
    listed_shares: toNum(row.listed_shares),
  }));
  const splits = parseCsvRows('data/corporate-actions/splits/BBCA.csv');
  const dividends = parseCsvRows('data/corporate-actions/dividends/BBCA.csv');

  const merged = mergeAndAdjustHistory({ idxRows, yahooRows, splits, dividends });
  const first = merged[0];
  const preJoin = merged.find((row) => row.date === '2019-12-30');
  const atJoin = merged.find((row) => row.date === '2020-01-02');
  const beforeOldSplit = merged.find((row) => row.date === '2008-01-25');
  const onOldSplit = merged.find((row) => row.date === '2008-01-28');
  const afterOldSplit = merged.find((row) => row.date === '2008-01-29');
  const preSplit = merged.find((row) => row.date === '2021-10-12');
  const postSplit = merged.find((row) => row.date === '2021-10-13');

  assert.equal(first.date, '2004-06-08');
  assert.equal(first.source, 'yahoo');
  assert.equal(atJoin.source, 'idx');
  assert.equal(preJoin.source, 'yahoo');
  // Pre-join Yahoo close (6685) scaled by 5:1 post-join split equals 33425 (IDX Previous on 2020-01-02).
  assert.equal(preJoin.close, 33425);
  assert.equal(atJoin.close, 33450);
  assert.ok(atJoin.close >= atJoin.low && atJoin.close <= atJoin.high);
  assert.ok(Math.abs(atJoin.close - preJoin.close) / preJoin.close < 0.01);

  // Yahoo's old raw quotes need each later split applied to return to their historical share basis.
  assert.equal(beforeOldSplit.close, 7200);
  assert.equal(onOldSplit.close, 3600);
  assert.equal(afterOldSplit.close, 3575);
  assert.equal(beforeOldSplit.open, 6900);
  assert.equal(onOldSplit.high, 3625);
  assert.equal(beforeOldSplit.volume, 26583000);
  assert.equal(onOldSplit.volume, 9246500);
  assert.equal(beforeOldSplit.adj_close, onOldSplit.adj_close);

  // Raw close across the 2021-10-13 5:1 split stays as IDX published it.
  assert.equal(preSplit.close, 36600);
  assert.equal(postSplit.close, 7525);
  // Adjusted close stays continuous across the 5:1 split (~+2.8%, not -79%).
  const splitDayReturn = postSplit.adj_close / preSplit.adj_close - 1;

  assert.ok(splitDayReturn > 0 && splitDayReturn < 0.05);

  const ret1y = oneYearReturn(merged);
  const last = merged.at(-1);
  const target = new Date(`${last.date}T00:00:00Z`);

  target.setUTCFullYear(target.getUTCFullYear() - 1);

  const yearAgo = [...merged].reverse().find((row) => row.date <= target.toISOString().slice(0, 10) && row.adj_close > 0);

  assert.equal(ret1y, last.adj_close / yearAgo.adj_close - 1);
});

test('mergeAndAdjustHistory handles a split on the Yahoo-to-IDX join date', () => {
  const merged = mergeAndAdjustHistory({
    idxRows: [
      { date: '2020-01-02', open: 50, high: 50, low: 50, close: 50, volume: 1000 },
    ],
    yahooRows: [
      { date: '2020-01-01', open: 50, high: 50, low: 50, close: 50, adj_close: 50, volume: 2000 },
    ],
    splits: [{ date: '2020-01-02', numerator: 2, denominator: 1, source: 'yahoo' }],
  });
  const preJoin = merged.find((row) => row.date === '2020-01-01');
  const atJoin = merged.find((row) => row.date === '2020-01-02');

  assert.equal(preJoin.close, 100);
  assert.equal(preJoin.volume, 1000);
  assert.equal(preJoin.adj_close, 50);
  assert.equal(atJoin.close, 50);
  assert.equal(atJoin.source, 'idx');
});

test('mergeAndAdjustHistory ignores non-finite split ratios', () => {
  const merged = mergeAndAdjustHistory({
    idxRows: [
      { date: '2020-01-02', open: 50, high: 50, low: 50, close: 50, volume: 1000 },
    ],
    yahooRows: [
      { date: '2020-01-01', open: 50, high: 50, low: 50, close: 50, adj_close: 50, volume: 2000 },
    ],
    splits: [{ date: '2020-01-02', numerator: Infinity, denominator: 1, source: 'yahoo' }],
  });
  const preJoin = merged.find((row) => row.date === '2020-01-01');

  assert.equal(preJoin.close, 50);
  assert.equal(preJoin.volume, 2000);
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

test('dedupeDividends counts a payment once when the sources date it some days apart', () => {
  const dividend = (ex_date, amount, source) => ({ ex_date, amount, currency: 'IDR', source });
  const deduped = dedupeDividends([
    dividend('2026-07-07', 25.6457, 'yahoo'),
    dividend('2026-07-09', 26, 'idx'),
    dividend('2026-07-12', 12, 'yahoo'),
    dividend('2026-08-07', 26, 'yahoo'),
  ]);

  assert.deepEqual(deduped.map((row) => row.ex_date), ['2026-07-09', '2026-07-12', '2026-08-07']);
});

test('a dividend from before a split counts once, although Yahoo states it per share of today', () => {
  const day = (date, close) => ({ date, open: close, high: close, low: close, close, volume: 1 });
  const splits = [{ date: '2021-10-13', numerator: 5, denominator: 1 }];
  const dividends = [
    { ex_date: '2021-04-05', amount: 100, currency: 'IDR', source: 'yahoo' },
    { ex_date: '2021-04-07', amount: 500, currency: 'IDR', source: 'idx' },
  ];
  const idxRows = [day('2021-04-01', 30000), day('2021-04-07', 29500), day('2021-10-12', 36600), day('2021-10-13', 7525)];

  assert.deepEqual(dedupeDividends(dividends, splits).map((row) => row.source), ['idx']);
  assert.equal(mergeAndAdjustHistory({ idxRows, splits, dividends }).at(0).adj_close, 5900);
});

test('dedupeDividends matches payments seven days apart, and not eight', () => {
  const dividend = (ex_date, source) => ({ ex_date, amount: 10, currency: 'IDR', source });
  const count = (date) => dedupeDividends([dividend('2026-07-01', 'idx'), dividend(date, 'yahoo')]).length;

  assert.equal(count('2026-07-08'), 1);
  assert.equal(count('2026-07-09'), 2);
});

const adjustedCloses = (rows, { splits = [], tradingDays = rows.map(([date]) => date), yahooRows = [] } = {}) => mergeAndAdjustHistory({
  idxRows: rows.map(([date, close, previous]) => ({ date, close, previous })),
  yahooRows,
  splits,
  tradingDays,
}).map((row) => row.adj_close);

test('a rights issue lowers the older prices by the reference price of the exchange', () => {
  // PACK: one new share for a much lower price. The exchange opened the day at 248 instead of 3280.
  assert.deepEqual(
    adjustedCloses([['2026-01-08', 2990, 2720], ['2026-01-09', 3280, 2990], ['2026-01-12', 272, 248]]),
    [226.0732, 248, 272],
  );
});

test('a stored split counts once, with its exact ratio, also when its date is some days off', () => {
  const rows = [['2022-01-28', 1375, 1375], ['2022-01-31', 915, 915], ['2022-02-02', 920, 915]];

  for (const date of ['2022-01-31', '2022-02-02']) {
    assert.deepEqual(adjustedCloses(rows, { splits: [{ date, numerator: 3, denominator: 2 }] }), [916.6667, 915, 920]);
  }
});

test('a higher reference price without a split does not change the older prices', () => {
  assert.deepEqual(adjustedCloses([['2024-12-27', 3350, 3350], ['2024-12-30', 4640, 4640]]), [3350, 4640]);
});

test('a split explains only one of two events that are close together', () => {
  const rows = [['2026-01-05', 2000, 2000], ['2026-01-06', 1000, 1000], ['2026-01-07', 520, 520]];

  assert.deepEqual(adjustedCloses(rows, { splits: [{ date: '2026-01-06', numerator: 2, denominator: 1 }] }), [520, 520, 520]);
});

test('a missing trading day does not count as a rights issue', () => {
  const rows = [['2026-01-07', 8150, 8000], ['2026-01-09', 8125, 8050]];

  assert.deepEqual(adjustedCloses(rows, { tradingDays: ['2026-01-07', '2026-01-08', '2026-01-09'] }), [8150, 8125]);
});

test('older Yahoo prices join at the first reference price when no day is in both sources', () => {
  // Yahoo has the price of today for a share that later lost half of its price to a rights issue.
  const yahooRows = [{ date: '2019-12-27', close: 1400 }, { date: '2019-12-30', close: 1500, adj_close: 1500 }];

  assert.deepEqual(adjustedCloses([['2020-01-02', 3000, 3000], ['2020-01-03', 1600, 1500]], { yahooRows }), [1400, 1500, 1500, 1600]);
});
