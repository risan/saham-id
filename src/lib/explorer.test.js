import assert from 'node:assert/strict';
import test from 'node:test';
import { cellText, createStockSearch, filterRows, knownFirst, rowsToCsv, summarizeRows } from './explorer.js';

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

test('a summary counts the rows and takes the middle of the known returns', () => {
  const rows = [{ return_1y: 0.3 }, { return_1y: null }, { return_1y: -0.1 }, { return_1y: 0.1 }];

  assert.deepEqual(summarizeRows(rows), { count: 4, returnCount: 3, median: 0.1 });
  assert.equal(summarizeRows([{ return_1y: 0.25 }, { return_1y: 0.75 }]).median, 0.5);
  assert.deepEqual(summarizeRows([]), { count: 0, returnCount: 0, median: null });
});

test('a change has its sign, and a missing value is a dash', () => {
  assert.equal(cellText(0.125, 'return', 'en'), '+12.50%');
  assert.equal(cellText(-0.125, 'return', 'id'), '−12,50%');
  assert.equal(cellText(0, 'change', 'en'), '0');
  assert.equal(cellText(-1250, 'change', 'en'), '−1,250');
  assert.equal(cellText(null, 'change', 'en'), '—');
});

test('a new sector or board of the exchange comes after the known ones', () => {
  assert.deepEqual(knownFirst(['Energi', 'Keuangan'], ['Baru', 'Keuangan', null, 'Alat']), [
    'Energi',
    'Keuangan',
    'Alat',
    'Baru',
  ]);
});

test('EPS in dollars has its currency and enough digits, in rupiah two decimals', () => {
  assert.equal(cellText(0.001185, 'eps', 'en', 'USD'), 'USD 0.001185');
  assert.equal(cellText(-0.0003, 'eps', 'id', 'USD'), 'USD −0,0003');
  assert.equal(cellText(151.128762, 'eps', 'en', 'IDR'), '151.13');
  assert.equal(cellText(-91.877, 'eps', 'id', 'IDR'), '−91,88');
  assert.equal(cellText(null, 'eps', 'en', null), '—');
});
