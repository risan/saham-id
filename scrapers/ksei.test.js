import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import test from 'node:test';
import os from 'node:os';
import path from 'node:path';
import { zipSync, strToU8 } from 'fflate';
import { HttpError } from './lib.js';
import { HEADER, listArchives, parseBalanceposText, parseZipLinks, scrapeArchives } from './ksei.js';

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

test('an interrupted monthly import retries all companies before marking the archive complete', async (t) => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'ksei-retry-'));

  t.after(() => fs.rm(root, { recursive: true, force: true }));

  const outDir = path.join(root, 'data');
  const stateDir = path.join(root, 'state');
  const blockedFile = path.join(outDir, 'ZZZZ.csv');
  const equityRow = fixture.split(/\r?\n/).find((line) => line.includes('|BBCA|'));
  const archive = Buffer.from(zipSync({ 'holdings.txt': strToU8(`${fixture}\n${equityRow.replace('|BBCA|', '|ZZZZ|')}\n`) }));
  let requests = 0;
  const options = {
    outDir,
    stateDir,
    loadArchive: async () => {
      requests++;

      return archive;
    },
  };
  const links = ['https://web.ksei.co.id/Download/BalanceposEfek20261130.zip'];

  await fs.mkdir(blockedFile, { recursive: true });
  await assert.rejects(scrapeArchives(links, options));
  assert.match(await fs.readFile(path.join(outDir, 'BBCA.csv'), 'utf8'), /2026-11-30/);
  await assert.rejects(fs.access(path.join(stateDir, '2026-11-30.json')));
  await fs.rm(blockedFile, { recursive: true });
  await scrapeArchives(links, options);
  assert.match(await fs.readFile(blockedFile, 'utf8'), /2026-11-30/);
  await scrapeArchives(links, options);
  assert.equal(requests, 2);
});

test('a refusal by KSEI fails the run only when a month is missing', async (t) => {
  const stateDir = await fs.mkdtemp(path.join(os.tmpdir(), 'ksei-refused-'));

  t.after(() => fs.rm(stateDir, { recursive: true, force: true }));
  await fs.writeFile(path.join(stateDir, '2026-11-30.json'), '{}');

  const list = (status, today) => listArchives({
    stateDir,
    today: new Date(today),
    loadPage: async (url) => {
      throw new HttpError(url, status, 'no');
    },
  });

  assert.deepEqual(await list(403, '2027-01-10'), []);
  await assert.rejects(list(403, '2027-01-20'), /newest stored month is 2026-11-30/);
  await assert.rejects(list(404, '2027-01-10'), HttpError);
});
