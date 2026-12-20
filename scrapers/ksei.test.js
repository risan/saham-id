import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import test from 'node:test';
import { HEADER, parseBalanceposText, parseZipLinks } from './ksei.js';

const fixture = await fs.readFile(new URL('./fixtures/ksei-balancepos.txt', import.meta.url), 'utf8');

test('parseZipLinks extracts unique sorted archives from the public holding-composition page', () => {
  const html = `
    <a href="/Download/BalanceposEfek20261130.zip">Nov</a>
    <a href="/Download/BalanceposEfek20261030.zip">Oct</a>
    <a href="/Download/BalanceposEfek20261130.zip">Nov dup</a>
  `;

  assert.deepEqual(parseZipLinks(html), [
    'https://web.ksei.co.id/Download/BalanceposEfek20261030.zip',
    'https://web.ksei.co.id/Download/BalanceposEfek20261130.zip',
  ]);
});

test('parseBalanceposText parses EQUITY rows into ISO-dated investor-type columns and ignores bonds', () => {
  const map = parseBalanceposText(fixture);

  assert.equal(map.size, 1);
  assert.ok(map.has('BBCA'));
  assert.equal(map.has('FR0091'), false);

  const [row] = map.get('BBCA');

  assert.equal(row.length, HEADER.length);
  assert.equal(row[0], '2026-11-30');
  assert.equal(row[10], '16850792564');
  assert.equal(row[20], '35602898556');
  assert.equal(row[21], 'KSEI');
});

test('parseBalanceposText rejects an answer with no equity rows', () => {
  assert.throws(() => parseBalanceposText('date|code|type\n'), /no equity rows/);
});
