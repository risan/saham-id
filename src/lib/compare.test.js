import assert from 'node:assert/strict';
import test from 'node:test';
import { rebaseSeries } from './compare.js';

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
