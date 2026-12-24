import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import test from 'node:test';
import { HOST, startErrorReports } from './errors.js';

test('error reports are off everywhere except on the live site', () => {
  for (const hostname of [undefined, 'localhost', '127.0.0.1', `preview.${HOST}`]) {
    assert.equal(startErrorReports({ hostname }), null);
  }
});

test('the live site sends errors with its release to its own project', async (t) => {
  const requests = [];

  t.mock.method(globalThis, 'fetch', async (url, init) => {
    requests.push({ url, body: JSON.parse(init.body) });

    return new Response('{"accepted":1}', { status: 202 });
  });

  const client = startErrorReports({ hostname: HOST, release: '0123456' });

  t.after(() => client.close());
  client.captureException(new Error('boom'));
  await client.flush();

  assert.equal(requests.length, 1);
  assert.equal(requests[0].url, 'https://errors.risanb.com/api/ingest?key=82b2b1933a3b8fd156432bf8ebf9c000');
  assert.equal(requests[0].body.release, '0123456');
  assert.equal(requests[0].body.environment, 'production');
  assert.equal(requests[0].body.items[0].message, 'boom');
});

test('the Ooops! files are an unchanged export', () => {
  const directory = new URL('../vendor/ooops/', import.meta.url);
  const { files } = JSON.parse(readFileSync(new URL('manifest.json', directory), 'utf8'));

  assert.deepEqual(readdirSync(directory).sort(), [...Object.keys(files), 'manifest.json'].sort());

  for (const [name, hash] of Object.entries(files)) {
    assert.equal(createHash('sha256').update(readFileSync(new URL(name, directory))).digest('hex'), hash, name);
  }
});
