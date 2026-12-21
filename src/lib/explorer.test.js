import assert from 'node:assert/strict';
import test from 'node:test';
import { createStockSearch, filterRows, rowsToCsv } from './explorer.js';

const rows = [
  { code: 'AAA', name: 'Alpha', sector: 'Energy', board: 'Main', status: 'active', return_1y: 0.1 },
  { code: 'BBB', name: 'Beta', sector: 'Finance', board: 'Main', status: 'active', return_1y: 0.3 },
  { code: 'CCC', name: 'Gamma', sector: 'Finance', board: 'Dev', status: 'delisted', return_1y: null },
];

test('search matches codes, misspelled names and terms across fields', () => {
  const search = createStockSearch(rows);

  assert.equal(search(' aaa ')[0].code, 'AAA');
  assert.deepEqual(search('Alphx energy'), [rows[0]]);
  assert.deepEqual(search('alpha finance'), []);
  assert.deepEqual(search('  '), rows);
});

test('sector, board and listing status combine independently', () => {
  assert.deepEqual(filterRows(rows, { sector: 'Finance', board: 'all', status: 'all' }), rows.slice(1));
  assert.deepEqual(filterRows(rows, { sector: 'Finance', board: 'Main', status: 'active' }), [rows[1]]);
  assert.deepEqual(filterRows(rows, { sector: 'all', board: 'all', status: 'delisted' }), [rows[2]]);
});

test('csv holds the visible rows and columns', () => {
  assert.equal(rowsToCsv(rows.slice(0, 1), ['code', 'name']), 'code,name\nAAA,Alpha\n');
});
