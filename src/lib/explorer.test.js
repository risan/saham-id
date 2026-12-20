import assert from 'node:assert/strict';
import test from 'node:test';
import { filterRows, rowsToCsv, sortRows } from './explorer.js';

const rows = [
  { code: 'AAA', name: 'Alpha', sector: 'Energy', board: 'Main', status: 'active', return_1y: 0.1 },
  { code: 'BBB', name: 'Beta', sector: 'Finance', board: 'Main', status: 'active', return_1y: 0.3 },
  { code: 'CCC', name: 'Gamma', sector: 'Finance', board: 'Dev', status: 'delisted', return_1y: null },
];

test('filters by sector and status and sorts by return, nulls last', () => {
  const filtered = filterRows(rows, { q: '', sector: 'Finance', board: '', status: 'all' });

  assert.deepEqual(sortRows(filtered, 'return_1y', -1).map((row) => row.code), ['BBB', 'CCC']);
  assert.deepEqual(filterRows(rows, { q: '', sector: 'Finance', board: '', status: 'active' }).map((row) => row.code), ['BBB']);
  assert.deepEqual(filterRows(rows, { q: '', sector: '', board: '', status: 'delisted' }).map((row) => row.code), ['CCC']);
});

test('csv holds the visible rows and columns', () => {
  assert.equal(rowsToCsv(rows.slice(0, 1), ['code', 'name']), 'code,name\nAAA,Alpha\n');
});
