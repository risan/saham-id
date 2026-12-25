import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import test from 'node:test';

const scrapeWorkflow = await fs.readFile(new URL('../.github/workflows/scrape.yml', import.meta.url), 'utf8');
const homeFetchScript = await fs.readFile(new URL('./home-fetch.sh', import.meta.url), 'utf8');
const ciWorkflow = await fs.readFile(new URL('../.github/workflows/check.yml', import.meta.url), 'utf8');
const packageScripts = JSON.parse(await fs.readFile(new URL('../package.json', import.meta.url), 'utf8')).scripts;

const decide = (requested = 'all', date = '2026-12-16') => {
  const output = execFileSync('sh', ['scripts/decide-sources.sh', requested, date], { encoding: 'utf8' });

  return Object.fromEntries(output.trim().split('\n').map((line) => line.split('=')));
};

test('daily and home scrapers require explicit data-fetch enablement', () => {
  assert.match(scrapeWorkflow, /jobs:\n  scrape:\n    if: vars\.DATA_FETCH_ENABLED == 'true'/);
  assert.match(homeFetchScript, /if \[ "\$\{DATA_FETCH_ENABLED:-\}" != "true" \]; then/);
  assert.match(homeFetchScript, /git diff --cached --quiet/);
  assert.match(homeFetchScript, /if ! git add data\/idx data\/indices data\/stock-codes\.csv; then/);
  assert.match(homeFetchScript, /git add \.scrape-state/);
  assert.match(scrapeWorkflow, /git add \.scrape-state/);
});

test('CI packages the prebuilt deploy output without a live IDX probe', () => {
  assert.match(ciWorkflow, /^ +- run: npm run lint$/m);
  assert.match(ciWorkflow, /^ +- run: npm run format:check$/m);
  assert.match(ciWorkflow, /^ +- run: npm run cf:package$/m);
  assert.match(ciWorkflow, /^ +- run: npm run test:e2e$/m);
  assert.doesNotMatch(ciWorkflow, /upload-artifact|secrets\./);
  assert.match(packageScripts['cf:package'], /npm run build\s*&&\s*node scripts\/prepare-cf-output\.js/);
  assert.doesNotMatch(ciWorkflow, /idx-runner-connectivity|GetSecuritiesStock|cf:deploy|cf deploy|CLOUDFLARE_API_TOKEN/);
});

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
