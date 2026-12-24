import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import test from 'node:test';
import { ORIGIN, startErrorReports } from './errors.js';

test('error reports are off everywhere except on the live site', () => {
  for (const origin of [undefined, 'http://localhost:4321', 'https://preview.saham.risanb.com', `${ORIGIN}:8443`]) {
    assert.equal(startErrorReports({ origin }), null);
  }
});

test('the live site sends errors, also of components that cannot start, without private text', async (t) => {
  const requests = [];

  t.mock.method(globalThis, 'fetch', async (url, init) => {
    requests.push({ url, body: JSON.parse(init.body) });

    return new Response('{"accepted":1}', { status: 202 });
  });

  const listeners = {};

  globalThis.addEventListener = (name, listener) => {
    listeners[name] = listener;
  };

  const client = startErrorReports({ origin: ORIGIN, release: '0123456' });

  t.after(() => {
    client.close();
    delete globalThis.addEventListener;
  });
  listeners['astro:hydration-error']({ detail: { error: new Error('Cannot load "Budi"') } });
  await client.flush();

  assert.equal(requests.length, 1);
  assert.equal(requests[0].url, 'https://errors.risanb.com/api/ingest?key=82b2b1933a3b8fd156432bf8ebf9c000');
  assert.equal(requests[0].body.release, '0123456');
  assert.equal(requests[0].body.environment, 'production');
  assert.equal(requests[0].body.items[0].message, 'Cannot load <text>');
  assert.doesNotMatch(JSON.stringify(requests), /Budi/);
});

test('the Ooops! files are an unchanged export', () => {
  const directory = new URL('../vendor/ooops/', import.meta.url);
  const { files } = JSON.parse(readFileSync(new URL('manifest.json', directory), 'utf8'));

  assert.deepEqual(readdirSync(directory).sort(), [...Object.keys(files), 'manifest.json'].sort());

  for (const [name, hash] of Object.entries(files)) {
    assert.equal(createHash('sha256').update(readFileSync(new URL(name, directory))).digest('hex'), hash, name);
  }
});
