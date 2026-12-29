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
  const merged = mergeSnapshots(stored, [['2026-12-20', 'C', '3', '3', 'IDX'], ['2027-01-05', 'D', '3', '3', 'IDX']]);

  assert.deepEqual(merged.map((row) => `${row[0]} ${row[1]}`), ['2026-12-01 A', '2026-12-20 C', '2027-01-05 D']);
});

test('mergeSnapshots leaves out a snapshot that changes nothing', () => {
  const row = (date, shares, source = 'IDX') => [date, 'Public', shares, '1', source];
  const stored = [row('2026-12-01', '5'), row('2026-12-07', '5', 'BCA 9M26')];

  assert.deepEqual(mergeSnapshots(stored, [row('2026-12-08', '5')]), stored);
  assert.deepEqual(mergeSnapshots(stored, [row('2026-12-08', '6')]), [...stored, row('2026-12-08', '6')]);
});

test('mergeSnapshots preserves another source on the same snapshot date', () => {
  const bca = ['2026-12-20', 'Issuer holding', '100', '54', 'BCA 9M26'];
  const oldIdx = ['2026-12-20', 'Public float', '50', '27', 'IDX'];
  const newIdx = ['2026-12-20', 'Updated public float', '52', '28', 'IDX'];

  assert.deepEqual(mergeSnapshots([bca, oldIdx], [newIdx]), [bca, newIdx]);
});

test('scrapeCode keeps the issuer snapshot deduplicated and a failed fetch leaves data unchanged', async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'shareholders-'));
  const file = path.join(dir, 'BBCA.csv');
  await fs.writeFile(file, 'date,holder,shares,percentage,source\n2026-09-30,PT Dwimuria Investama Andalan,67729950000,54.94,BCA 9M26\n2026-09-30,Public,55111801300,44.71,BCA 9M26\n2026-09-30,Treasury Stock,433298700,0.35,BCA 9M26\n');

  await scrapeCode({ code: 'BBCA', fetchText: async () => fixture, dir, date: '2026-12-20' });

  const stored = await fs.readFile(file, 'utf8');

  assert.equal(stored, 'date,holder,shares,percentage,source\n2026-09-30,PT Dwimuria Investama Andalan,67729950000,54.94,BCA 9M26\n2026-09-30,Public,55111801300,44.71,BCA 9M26\n2026-09-30,Treasury Stock,433298700,0.35,BCA 9M26\n2026-12-20,Masyarakat Non Warkat,51859707978,42.068,IDX\n');

  await scrapeCode({ code: 'BBCA', fetchText: async () => fixture, dir, date: '2026-12-20' });
  assert.equal(await fs.readFile(file, 'utf8'), stored);

  await assert.rejects(scrapeCode({ code: 'BBCA', fetchText: async () => { throw new Error('blocked'); }, dir, date: '2026-12-21' }));
  await assert.rejects(scrapeCode({ code: 'BBCA', fetchText: async () => '{}', dir, date: '2026-12-21' }));
  await assert.rejects(scrapeCode({ code: 'BBCA', fetchText: async () => '{"PemegangSaham":[]}', dir, date: '2026-12-21' }));

  assert.equal(await fs.readFile(file, 'utf8'), stored);
});
