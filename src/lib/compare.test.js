import assert from 'node:assert/strict';
import test from 'node:test';
import { rangeStartDate, rebaseSeries } from './compare.js';
import { oneYearReturn } from './history.js';

test('rebaseSeries starts both stock and index at 100 on the same start date', () => {
  const result = rebaseSeries([
    {
      id: 'BBCA',
      kind: 'stock',
      label: 'BBCA',
      points: [
        { date: '2025-12-18', value: 8000 },
        { date: '2026-06-18', value: 8800 },
        { date: '2026-12-18', value: 9600 },
      ],
    },
    {
      id: 'ihsg',
      kind: 'index',
      label: 'IHSG',
      points: [
        { date: '2025-12-18', value: 5000 },
        { date: '2026-06-18', value: 5250 },
        { date: '2026-12-18', value: 5500 },
      ],
    },
  ], '1y');

  assert.deepEqual(result.dates, ['2025-12-18', '2026-06-18', '2026-12-18']);
  assert.equal(result.series[0].values[0], 100);
  assert.equal(result.series[1].values[0], 100);
  assert.equal(result.series[0].values[2], 120);
  assert.equal(result.series[1].values[2], 110);
  assert.equal(result.series[0].return_pct, 0.2);
  assert.equal(result.series[1].return_pct, 0.1);
});

test('a range that ends on a day the earlier month does not have starts on its last day', () => {
  assert.equal(rangeStartDate('2027-03-31', '1m'), '2027-02-28');
  assert.equal(rangeStartDate('2026-12-31', '6m'), '2026-06-30');
  assert.equal(rangeStartDate('2028-02-29', '1y'), '2027-02-28');
  assert.equal(rangeStartDate('2027-03-31', 'ytd'), '2027-01-01');
  assert.equal(rangeStartDate('2027-03-31', 'all'), null);
});

test('the 1-year comparison agrees with return_1y when a year earlier is not a trading day', () => {
  const history = [
    { date: '2025-12-19', adj_close: 80 },
    { date: '2025-12-22', adj_close: 100 },
    { date: '2026-12-21', adj_close: 120 },
  ];
  const points = history.map((point) => ({ date: point.date, value: point.adj_close }));
  const { series } = rebaseSeries([{ id: 'X', kind: 'stock', label: 'X', points }], '1y');

  assert.equal(oneYearReturn(history), 0.5);
  assert.equal(series[0].return_pct, 0.5);
  assert.equal(series[0].start_date, '2025-12-19');
});
