import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import test from 'node:test';

const decide = (requested = 'all', date = '2026-12-16') => {
  const output = execFileSync('sh', ['scripts/decide-sources.sh', requested, date], { encoding: 'utf8' });

  return Object.fromEntries(output.trim().split('\n').map((line) => line.split('=')));
};

test('weekday run enables daily sources only', () => {
  // 2026-12-16 is a Wednesday.
  assert.deepEqual(decide('all', '2026-12-16'), {
    idx: 'true',
    indices: 'true',
    yahoo: 'true',
    financials: 'false',
    shareholders: 'false',
    ksei: 'false',
  });
});

test('saturday enables financials', () => {
  // 2026-12-19 is a Saturday.
  assert.equal(decide('all', '2026-12-19').financials, 'true');
  assert.equal(decide('all', '2026-12-19').shareholders, 'false');
});

test('sunday or 1st-10th enables shareholders and ksei', () => {
  // 2026-12-20 is a Sunday.
  assert.equal(decide('all', '2026-12-20').shareholders, 'true');
  assert.equal(decide('all', '2026-12-20').ksei, 'true');
  // 2026-12-03 is a Thursday in the 1st-10th window.
  assert.equal(decide('all', '2026-12-03').ksei, 'true');
});

test('explicit source runs only that source', () => {
  assert.deepEqual(decide('idx', '2026-12-19'), {
    idx: 'true',
    indices: 'false',
    yahoo: 'false',
    financials: 'false',
    shareholders: 'false',
    ksei: 'false',
  });
});
