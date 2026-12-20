import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { mergeSnapshots, parseDividends, parseHolders, scrapeCode } from './shareholders.js';

const fixture = await fs.readFile(new URL('./fixtures/shareholders-bbca.json', import.meta.url), 'utf8');

test('parseHolders maps IDX holders to contract rows', () => {
  assert.deepEqual(parseHolders(fixture, '2026-12-20'), [
    ['2026-12-20', 'Masyarakat Non Warkat', '51859707978', '42.068', 'IDX'],
  ]);
});

test('parseHolders rejects responses without usable holder rows', () => {
  assert.throws(() => parseHolders('{"Profiles":[]}', '2026-12-20'));
  assert.throws(() => parseHolders('{"PemegangSaham":[]}', '2026-12-20'));
});

test('parseDividends extracts official IDX cash dividends', () => {
  const payload = JSON.stringify({
    PemegangSaham: [],
    Dividen: [
      {
        CashDividenPerSahamMU: 'IDR',
        CashDividenPerSaham: 35,
        TanggalExRegulerDanNegosiasi: '2026-11-30T00:00:00',
      },
      {
        CashDividenPerSahamMU: 'IDR',
        CashDividenPerSaham: 0,
        TanggalExRegulerDanNegosiasi: '2026-11-01T00:00:00',
      },
    ],
  });

  assert.deepEqual(parseDividends(payload), [['2026-11-30', '35', 'IDR', 'idx']]);
});

test('mergeSnapshots replaces the same date and adds a new date', () => {
  const stored = [['2026-12-01', 'A', '1', '1', 'IDX'], ['2026-12-20', 'A', '1', '1', 'IDX'], ['2026-12-20', 'B', '2', '2', 'IDX']];
  const merged = mergeSnapshots(stored, [['2026-12-20', 'C', '3', '3', 'IDX'], ['2027-01-05', 'C', '3', '3', 'IDX']]);

  assert.deepEqual(merged.map((row) => `${row[0]} ${row[1]}`), ['2026-12-01 A', '2026-12-20 C', '2027-01-05 C']);
});

test('scrapeCode writes the file and a failed fetch leaves it unchanged', async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'shareholders-'));
  const file = path.join(dir, 'BBCA.csv');

  await scrapeCode({ code: 'BBCA', fetchText: async () => fixture, dir, date: '2026-12-20' });

  const stored = await fs.readFile(file, 'utf8');

  assert.equal(stored, 'date,holder,shares,percentage,source\n2026-12-20,Masyarakat Non Warkat,51859707978,42.068,IDX\n');

  await assert.rejects(scrapeCode({ code: 'BBCA', fetchText: async () => { throw new Error('blocked'); }, dir, date: '2026-12-21' }));
  await assert.rejects(scrapeCode({ code: 'BBCA', fetchText: async () => '{}', dir, date: '2026-12-21' }));
  await assert.rejects(scrapeCode({ code: 'BBCA', fetchText: async () => '{"PemegangSaham":[]}', dir, date: '2026-12-21' }));

  assert.equal(await fs.readFile(file, 'utf8'), stored);
});
