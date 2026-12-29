import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, truncateSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { unzipSync } from 'fflate';

const root = mkdtempSync(path.join(os.tmpdir(), 'archives-'));
const write = (file, text) => {
  mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
  writeFileSync(path.join(root, file), text);
};

write('data/idx/stocks.csv', 'code\nBBCA\n');
write('data/stock-codes.csv', 'code\nBBCA\n');
write('data/financials/BBCA.csv', 'period_end\n');
// Two files that are too large together for one part. They are holes, so they cost no disk.
for (const file of ['data/idx/prices/AAAA.csv', 'data/idx/prices/BBCA.csv']) {
  write(file, '');
  truncateSync(path.join(root, file), 26_000_000);
}

// archives.js reads the data folder of the working directory when it loads.
const previous = process.cwd();
process.chdir(root);
const { listArchives, zipArchive } = await import('./archives.js');
process.chdir(previous);

test.after(() => rmSync(root, { recursive: true, force: true }));

test('listArchives names the parts of a large folder and zips the files under data/', () => {
  const archives = listArchives();

  assert.deepEqual(archives.map((archive) => [archive.name, archive.part, archive.total]), [
    ['idx', 1, 1],
    ['idx-prices-1', 1, 2],
    ['idx-prices-2', 2, 2],
    ['financials', 1, 1],
  ]);
  assert.deepEqual(archives.slice(0, 3).map((archive) => Object.keys(unzipSync(zipArchive(archive)))), [
    ['data/idx/stocks.csv', 'data/stock-codes.csv'],
    ['data/idx/prices/AAAA.csv'],
    ['data/idx/prices/BBCA.csv'],
  ]);
});
