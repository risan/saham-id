import assert from 'node:assert/strict';
import test from 'node:test';
import { oneYearReturn } from './history.js';
import { buildSparklineSeries, downsampleSeries, subtractCalendarMonths } from './sparkline.js';

test('calendar windows clamp at the end of shorter months', () => {
  assert.equal(subtractCalendarMonths('2026-05-31', 3), '2026-02-28');
  assert.equal(subtractCalendarMonths('2024-02-29', 12), '2023-02-28');
});

test('sparkline windows use adjusted closes relative to the market date and omit delisted trends', () => {
  const trends = buildSparklineSeries(
    [
      {
        code: 'LIVE',
        status: 'active',
        history: [
          { date: '2025-06-14', close: 90, adj_close: 9 },
          { date: '2025-06-15', close: 100, adj_close: 10 },
          { date: '2025-12-31', close: 110, adj_close: 12 },
          { date: '2026-03-14', close: 120, adj_close: 13 },
          { date: '2026-03-15', close: 130, adj_close: 14 },
          { date: '2026-06-15', close: 140, adj_close: 15 },
          { date: '2026-06-16', close: 150, adj_close: 16 },
        ],
      },
      {
        code: 'OLD',
        status: 'delisted',
        history: [{ date: '2026-06-15', close: 20, adj_close: 20 }],
      },
      {
        code: 'STALE',
        status: 'active',
        history: [{ date: '2024-06-15', close: 30, adj_close: 30 }],
      },
    ],
    '2026-06-15',
  );

  assert.deepEqual(Object.keys(trends), ['LIVE']);
  assert.deepEqual(trends.LIVE['3m'], [14, 15]);
  assert.deepEqual(trends.LIVE['1y'], [10, 12, 13, 14, 15]);
});

test('the line of a year starts and ends at the prices of the 1-year return', () => {
  const change = ([first], last) => last / first - 1;
  // The day a year before is a Sunday, and the last price is older than the market date.
  const history = [
    { date: '2025-12-19', close: 334 },
    { date: '2025-12-22', close: 416 },
    { date: '2026-12-21', close: 406 },
    { date: '2026-12-23', close: 0 },
  ];
  const { LIVE } = buildSparklineSeries([{ code: 'LIVE', status: 'active', history }], '2026-12-23');

  assert.deepEqual(LIVE['1y'], [334, 416, 406]);
  assert.equal(change(LIVE['1y'], LIVE['1y'].at(-1)), oneYearReturn(history));
  assert.deepEqual(LIVE['3m'], [416, 406]);
});

test('downsampling preserves endpoints and caps the number of points', () => {
  const values = Array.from({ length: 250 }, (_, index) => index + 1);
  const sampled = downsampleSeries(values, 48);

  assert.equal(sampled.length, 48);
  assert.equal(sampled[0], 1);
  assert.equal(sampled.at(-1), 250);
});
