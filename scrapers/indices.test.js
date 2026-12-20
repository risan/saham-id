import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import test from 'node:test';
import { chooseRange, indexId, listDates, parseIndexSummary } from './indices.js';

const fixture = JSON.parse(await fs.readFile(new URL('./fixtures/indices-summary.json', import.meta.url), 'utf8'));

test('indexId maps the composite to ihsg and kebab-cases other codes', () => {
  assert.equal(indexId('COMPOSITE'), 'ihsg');
  assert.equal(indexId('LQ45'), 'lq45');
  assert.equal(indexId('I-GRADE'), 'i-grade');
  assert.equal(indexId('IDXSMC-LIQ'), 'idxsmc-liq');
});

test('parseIndexSummary returns the close of every index on the date', () => {
  const rows = parseIndexSummary(fixture, '2026-12-18');
  const ihsg = rows.find((row) => row.id === 'ihsg');

  assert.equal(rows.length, 4);
  assert.deepEqual(ihsg, { code: 'COMPOSITE', id: 'ihsg', value: '5191.499' });
});

test('parseIndexSummary returns nothing for a holiday or another date', () => {
  assert.deepEqual(parseIndexSummary({ data: [] }, '2026-12-19'), []);
  assert.deepEqual(parseIndexSummary(fixture, '2026-12-17'), []);
});

test('parseIndexSummary rejects an answer without a data list', () => {
  assert.throws(() => parseIndexSummary({}, '2026-12-18'));
});

test('listDates skips weekends', () => {
  assert.deepEqual(listDates('2026-12-17', '2026-12-21'), ['2026-12-17', '2026-12-18', '2026-12-21']);
});

test('chooseRange retries recent gaps and catches up stale data in 15-day chunks', () => {
  assert.deepEqual(chooseRange({ newestStored: '2026-12-18', today: '2026-12-20' }), { from: '2026-12-06', to: '2026-12-20' });
  assert.deepEqual(chooseRange({ newestStored: '2026-01-01', today: '2026-12-20' }), { from: '2026-01-02', to: '2026-01-16' });
  assert.equal(chooseRange({ today: '2026-12-20' }).from, '2026-12-14');
  assert.equal(chooseRange({ backfillFrom: '2026-11-01', today: '2026-12-20' }).from, '2026-11-01');
  assert.deepEqual(chooseRange({ backfillFrom: '2020-01-02', backfillTo: '2020-12-31', today: '2026-12-20' }), { from: '2020-01-02', to: '2020-12-31' });
  assert.deepEqual(chooseRange({ backfillFrom: '2026-01-01', backfillTo: '2027-01-01', today: '2026-12-20' }), { from: '2026-01-01', to: '2026-12-20' });
});
