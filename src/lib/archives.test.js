import assert from 'node:assert/strict';
import test from 'node:test';
import { unzipSync } from 'fflate';
import { listArchives, zipArchive } from './archives.js';

const MAX_BYTES = 24 * 1024 * 1024;

test('listArchives builds valid zip archives under 24 MiB', () => {
  const archives = listArchives();

  assert.ok(archives.length >= 4);

  const idx = archives.find((archive) => archive.name === 'idx');

  assert.ok(idx);

  for (const archive of archives) {
    const zip = zipArchive(archive);

    assert.ok(zip.length > 0);
    assert.ok(zip.length <= MAX_BYTES, `${archive.name} is ${zip.length} bytes`);
  }

  const unzipped = unzipSync(zipArchive(idx));

  assert.ok('data/idx/stocks.csv' in unzipped);
  assert.ok('data/stock-codes.csv' in unzipped);
});
